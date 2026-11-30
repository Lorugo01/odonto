import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomBytes } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { MailService } from "../mail/mail.service";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { hashToken } from "../auth/auth.service";
import { identityAt, identityCharts } from "../patients/patient-identity";

/** O lembrete sai quando faltam até 24 h e pelo menos 1 h para a consulta. */
const WINDOW_MAX_MS = 24 * 3_600_000;
const WINDOW_MIN_MS = 1 * 3_600_000;
const DEFAULT_INTERVAL_MIN = 10;

const appointmentInclude = {
  clinic: true,
  service: { select: { name: true } },
  professional: { include: { user: { select: { name: true } } } },
  patient: { include: { user: { select: { name: true, email: true } }, charts: identityCharts } },
} as const;

type ReminderAppointment = {
  id: string;
  startsAt: Date;
  status: string;
  clinicId: string;
  clinic: { name: string; timezone: string; address: string | null; phone: string | null };
  service: { name: string };
  professional: { user: { name: string } };
  patient: {
    phone: string | null;
    birthDate: Date | null;
    user: { name: string; email: string | null };
    charts: Array<{ clinicId: string; name: string | null; birthDate: Date | null; phoneMobile: string | null }>;
  };
};

/** Nome e celular como a clínica da consulta cadastrou. */
function patientOf(a: ReminderAppointment) {
  return identityAt(a.patient, a.clinicId);
}

/**
 * Lembrete de consulta com link "confirmar / não poderei ir".
 * Uma varredura periódica envia o e-mail um dia antes; a recepção também
 * pode reenviar ou mandar pelo WhatsApp na hora.
 */
@Injectable()
export class RemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("Reminders");
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    if (this.config.get<string>("REMINDERS_DISABLED") === "true") return;
    const minutes = Number(this.config.get<string>("REMINDERS_INTERVAL_MIN")) || DEFAULT_INTERVAL_MIN;
    this.timer = setInterval(() => void this.runOnce(), minutes * 60_000);
    // Primeira varredura logo após subir, sem travar a inicialização.
    setTimeout(() => void this.runOnce(), 15_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Envia os lembretes devidos. Devolve quantos saíram. */
  async runOnce(now = new Date()) {
    if (this.running) return 0;
    this.running = true;
    let sent = 0;
    try {
      const due = await this.prisma.appointment.findMany({
        where: {
          deletedAt: null,
          reminderSentAt: null,
          status: { in: ["SCHEDULED", "CONFIRMED"] },
          startsAt: {
            gt: new Date(now.getTime() + WINDOW_MIN_MS),
            lte: new Date(now.getTime() + WINDOW_MAX_MS),
          },
          clinic: { status: "ACTIVE", remindersEnabled: true },
          // Paciente cadastrado sem e-mail não recebe lembrete automático.
          patient: { user: { email: { not: null } } },
        },
        include: appointmentInclude,
        take: 200,
      });
      for (const a of due) {
        const token = randomBytes(24).toString("hex");
        // Reserva atômica: com mais de uma instância da API, só uma envia.
        const claimed = await this.prisma.appointment.updateMany({
          where: { id: a.id, reminderSentAt: null },
          data: { reminderSentAt: now, confirmTokenHash: hashToken(token) },
        });
        if (claimed.count !== 1) continue;
        try {
          await this.sendEmail(a, token);
          sent++;
        } catch (e) {
          this.logger.error(`Falha ao enviar lembrete ${a.id}: ${(e as Error).message}`);
          // Libera para a próxima varredura tentar de novo.
          await this.prisma.appointment.update({
            where: { id: a.id },
            data: { reminderSentAt: null },
          });
        }
      }
    } catch (e) {
      this.logger.error(`Varredura de lembretes falhou: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
    return sent;
  }

  /**
   * Envio manual pela equipe. Gera um link novo (o anterior deixa de valer).
   * Pelo WhatsApp devolve o endereço wa.me com a mensagem pronta.
   */
  async sendNow(user: AuthUser, appointmentId: string, channel: "email" | "whatsapp") {
    const a = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, clinicId: user.clinicId, deletedAt: null },
      include: appointmentInclude,
    });
    if (!a) throw new NotFoundException("Consulta não encontrada");
    if (!["SCHEDULED", "CONFIRMED", "REQUESTED"].includes(a.status)) {
      throw new BadRequestException("Esta consulta não está mais ativa");
    }
    if (a.startsAt.getTime() <= Date.now()) {
      throw new BadRequestException("A consulta já passou");
    }

    const token = randomBytes(24).toString("hex");
    await this.prisma.appointment.update({
      where: { id: a.id },
      data: { reminderSentAt: new Date(), confirmTokenHash: hashToken(token) },
    });
    await this.prisma.auditLog.create({
      data: {
        clinicId: user.clinicId,
        userId: user.userId,
        action: channel === "email" ? "REMIND_EMAIL" : "REMIND_WHATSAPP",
        entity: "Appointment",
        entityId: a.id,
      },
    });

    if (channel === "email") {
      if (!a.patient.user.email) throw new BadRequestException("Paciente sem e-mail cadastrado. Use o WhatsApp.");
      await this.sendEmail(a, token);
      return { channel, sent: true, mailConfigured: this.mail.configured };
    }

    const phone = whatsappNumber(patientOf(a).phone);
    const text = this.messageText(a, token, true);
    return {
      channel,
      sent: false,
      phone,
      url: phone
        ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
        : `https://wa.me/?text=${encodeURIComponent(text)}`,
    };
  }

  /** Detalhes mostrados na página pública de confirmação. */
  async describe(token: string) {
    const a = await this.findByToken(token);
    return {
      status: a.status,
      startsAt: a.startsAt.toISOString(),
      clinicName: a.clinic.name,
      clinicPhone: a.clinic.phone,
      clinicAddress: a.clinic.address,
      timezone: a.clinic.timezone,
      professionalName: a.professional.user.name,
      serviceName: a.service.name,
      patientFirstName: patientOf(a).name.split(" ")[0],
      canAnswer: this.canAnswer(a),
    };
  }

  async answer(token: string, action: "confirm" | "cancel") {
    const a = await this.findByToken(token);
    if (!this.canAnswer(a)) {
      throw new BadRequestException("Esta consulta não pode mais ser alterada por aqui. Fale com a clínica.");
    }
    const status = action === "confirm" ? "CONFIRMED" : "CANCELLED";
    if (a.status !== status) {
      await this.prisma.appointment.update({ where: { id: a.id }, data: { status } });
      await this.prisma.auditLog.create({
        data: {
          clinicId: a.clinicId,
          userId: a.patient.userId,
          action: action === "confirm" ? "PATIENT_CONFIRM" : "PATIENT_CANCEL",
          entity: "Appointment",
          entityId: a.id,
        },
      });
    }
    return this.describe(token);
  }

  private canAnswer(a: { status: string; startsAt: Date }) {
    return ["SCHEDULED", "CONFIRMED"].includes(a.status) && a.startsAt.getTime() > Date.now();
  }

  private async findByToken(token: string) {
    if (!/^[a-f0-9]{48}$/.test(token ?? "")) throw new NotFoundException("Link inválido");
    const a = await this.prisma.appointment.findUnique({
      where: { confirmTokenHash: hashToken(token) },
      include: appointmentInclude,
    });
    if (!a || a.deletedAt) throw new NotFoundException("Link inválido ou substituído por um mais novo");
    return a;
  }

  private link(token: string) {
    const appUrl = this.config.get<string>("APP_URL") ?? "http://localhost:5173";
    return `${appUrl.replace(/\/$/, "")}/confirmar?token=${token}`;
  }

  private when(a: ReminderAppointment) {
    return new Intl.DateTimeFormat("pt-BR", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: a.clinic.timezone || "America/Sao_Paulo",
    }).format(a.startsAt);
  }

  private messageText(a: ReminderAppointment, token: string, short = false) {
    const first = patientOf(a).name.split(" ")[0];
    const lines = [
      `Olá, ${first}! Lembrete da sua consulta na ${a.clinic.name}:`,
      `${this.when(a)} — ${a.service.name} com ${a.professional.user.name}.`,
    ];
    if (!short && a.clinic.address) lines.push(`Endereço: ${a.clinic.address}`);
    lines.push(`Confirme ou avise se não puder ir: ${this.link(token)}`);
    return lines.join("\n");
  }

  private async sendEmail(a: ReminderAppointment, token: string) {
    const text = [
      this.messageText(a, token),
      "",
      a.clinic.phone ? `Dúvidas: ${a.clinic.phone}` : "",
    ]
      .filter((l, i, arr) => l !== "" || i < arr.length - 1)
      .join("\n");
    if (!a.patient.user.email) return;
    await this.mail.send({
      to: a.patient.user.email,
      subject: `Lembrete: consulta ${this.when(a)}`,
      text,
    });
  }
}

/** Número no formato do wa.me (só dígitos, com DDI 55 quando faltar). */
export function whatsappNumber(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  return digits.length <= 11 ? `55${digits}` : digits;
}
