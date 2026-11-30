import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { PasswordTokenPurpose } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { createHash, randomBytes } from "crypto";
import { MailService } from "../mail/mail.service";
import { PrismaService } from "../../prisma/prisma.service";
import { primaryRole } from "../../common/utils/permissions.util";
import { clinicSettingsDto, loadClinicBranding } from "../clinic/clinic.util";
import { daysLeft, hasAccess } from "../billing/billing.rules";
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterPatientDto,
  ResetPasswordDto,
} from "./dto/auth.dto";

const REFRESH_DAYS = 30;
const RESET_TTL_MIN = 60;
const INVITE_TTL_DAYS = 7;

/** O banco guarda só o hash: um vazamento da tabela não entrega tokens válidos. */
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
      include: { roles: { include: { clinic: true } } },
    });
    if (!user) throw new UnauthorizedException("Credenciais inválidas");
    const ok = await bcrypt.compare(dto.senha, user.passwordHash);
    if (!ok) throw new UnauthorizedException("Credenciais inválidas");
    if (!user.isPlatformAdmin && !user.roles.some((r) => r.clinic.status === "ACTIVE")) {
      throw new UnauthorizedException("Acesso suspenso. Fale com a sua clínica.");
    }
    return this.issue(user.id);
  }

  /** Troca o refresh token por um novo par (rotação: o antigo deixa de valer). */
  async refresh(dto: RefreshDto) {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(dto.refreshToken) },
    });
    if (!row || row.expiresAt <= new Date()) {
      if (row) await this.prisma.refreshToken.delete({ where: { id: row.id } });
      throw new UnauthorizedException("Sessão expirada");
    }
    await this.prisma.refreshToken.delete({ where: { id: row.id } });
    return this.issue(row.userId);
  }

  async logout(dto: RefreshDto) {
    await this.prisma.refreshToken.deleteMany({
      where: { tokenHash: hashToken(dto.refreshToken) },
    });
    return { ok: true };
  }

  /** Sempre responde igual, exista ou não o e-mail, para não revelar cadastros. */
  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (user) {
      const link = await this.createPasswordLink(user.id, "RESET");
      await this.mail.send({
        to: user.email,
        subject: "Redefinição de senha",
        text:
          `Olá, ${user.name}.\n\nPara criar uma nova senha, acesse o link abaixo ` +
          `(válido por ${RESET_TTL_MIN} minutos):\n${link}\n\n` +
          "Se você não pediu a troca, ignore este e-mail: sua senha continua a mesma.",
      });
    }
    return { ok: true };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const row = await this.prisma.passwordToken.findUnique({
      where: { tokenHash: hashToken(dto.token) },
    });
    if (!row || row.usedAt || row.expiresAt <= new Date()) {
      throw new BadRequestException("Link inválido ou expirado. Peça um novo.");
    }
    const passwordHash = await bcrypt.hash(dto.senha, 10);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: row.userId }, data: { passwordHash } }),
      this.prisma.passwordToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
      // Senha nova derruba as sessões abertas em outros aparelhos.
      this.prisma.refreshToken.deleteMany({ where: { userId: row.userId } }),
    ]);
    return this.issue(row.userId);
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(dto.senhaAtual, user.passwordHash))) {
      throw new BadRequestException("Senha atual incorreta");
    }
    const passwordHash = await bcrypt.hash(dto.novaSenha, 10);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.refreshToken.deleteMany({ where: { userId } }),
    ]);
    return this.issue(userId);
  }

  /** Convite por e-mail para quem foi cadastrado por outra pessoa definir a senha. */
  async sendInvite(userId: string, clinicName: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const link = await this.createPasswordLink(userId, "INVITE");
    await this.mail.send({
      to: user.email,
      subject: `Seu acesso a ${clinicName}`,
      text:
        `Olá, ${user.name}.\n\nVocê recebeu acesso ao sistema de ${clinicName}. ` +
        `Crie sua senha pelo link abaixo (válido por ${INVITE_TTL_DAYS} dias):\n${link}`,
    });
    // O link só volta para a tela quando não há SMTP (desenvolvimento). Com
    // e-mail configurado, ninguém além do convidado vê o link de senha.
    return this.mail.configured ? null : link;
  }

  private async createPasswordLink(userId: string, purpose: PasswordTokenPurpose) {
    const token = randomBytes(32).toString("hex");
    const ttlMs = purpose === "RESET" ? RESET_TTL_MIN * 60_000 : INVITE_TTL_DAYS * 86_400_000;
    // Um link por vez: pedidos novos invalidam os anteriores ainda não usados.
    await this.prisma.passwordToken.deleteMany({ where: { userId, usedAt: null } });
    await this.prisma.passwordToken.create({
      data: { userId, tokenHash: hashToken(token), purpose, expiresAt: new Date(Date.now() + ttlMs) },
    });
    const appUrl = this.config.get<string>("APP_URL") ?? "http://localhost:5173";
    return `${appUrl}/redefinir-senha?token=${token}`;
  }

  async registerPatient(dto: RegisterPatientDto) {
    if (!dto.consent) throw new BadRequestException("É necessário aceitar o termo de uso");
    const email = dto.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException("E-mail já cadastrado");
    }
    const clinic = await this.prisma.clinic.findFirst({
      where: { slug: dto.clinicSlug, status: "ACTIVE" },
    });
    if (!clinic) throw new BadRequestException("Clínica não encontrada");
    const passwordHash = await bcrypt.hash(dto.senha, 10);
    const created = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { email, name: dto.name, passwordHash, consentAt: new Date() },
      });
      const profile = await tx.patientProfile.create({
        data: { userId: u.id, phone: dto.phone },
      });
      await tx.userClinicRole.create({
        data: { userId: u.id, clinicId: clinic.id, role: "PATIENT" },
      });
      await tx.clinicPatient.create({
        data: { clinicId: clinic.id, patientProfileId: profile.id },
      });
      return u;
    });
    return this.issue(created.id);
  }

  async me(userId: string) {
    return this.buildUser(userId);
  }

  /** Sessão nova para quem acabou de se cadastrar (ex.: teste grátis da clínica). */
  sessionFor(userId: string) {
    return this.issue(userId);
  }

  private async issue(userId: string) {
    const user = await this.buildUser(userId);
    const token = await this.jwt.signAsync({ sub: userId, clinicId: user.clinicId });
    const refreshToken = randomBytes(32).toString("hex");
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000),
      },
    });
    // Limpeza oportunista das sessões vencidas deste usuário.
    await this.prisma.refreshToken.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
    return { token, refreshToken, user };
  }

  private async buildUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: { include: { clinic: { include: { subscription: { include: { plan: true } } } } } } },
    });
    if (!user) throw new UnauthorizedException();
    // Clínica ativa: a primeira (não suspensa) em que o usuário tem papel de equipe.
    const usable = user.roles.filter((r) => r.clinic.status === "ACTIVE");
    const staff = usable.find((r) => r.role !== "PATIENT");
    const active = staff ?? usable[0];
    const clinicId = active?.clinicId ?? "";
    const roles = usable.filter((r) => r.clinicId === clinicId).map((r) => r.role);
    const clinic = active?.clinic;
    const branding = clinicId ? await this.loadBranding(clinicId, clinic) : null;
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      isPlatformAdmin: user.isPlatformAdmin,
      clinicId,
      clinicName: branding?.name ?? clinic?.name ?? "",
      /** Identidade visual e dados comerciais da clínica ativa. */
      clinic: branding,
      /** Papéis acumulados na clínica ativa; base das permissões no cliente. */
      roles,
      role: primaryRole(roles),
      /** Situação da assinatura da clínica ativa (teste, pago, bloqueado). */
      billing: clinic
        ? {
            status: clinic.subscription?.status ?? null,
            planName: clinic.subscription?.plan?.name ?? null,
            trialEndsAt: clinic.subscription?.trialEndsAt?.toISOString() ?? null,
            trialDaysLeft:
              clinic.subscription?.status === "TRIALING" ? daysLeft(clinic.subscription.trialEndsAt) : null,
            currentPeriodEnd: clinic.subscription?.currentPeriodEnd?.toISOString() ?? null,
            blocked: !hasAccess(clinic.subscription),
          }
        : null,
      /** Todos os vínculos, para quando houver troca de clínica. */
      memberships: user.roles.map((r) => ({
        clinicId: r.clinicId,
        clinicName: r.clinic.name,
        role: r.role,
      })),
    };
  }

  private async loadBranding(
    clinicId: string,
    clinic?: { id: string; name: string; slug: string; timezone: string } | null,
  ) {
    try {
      const row = await loadClinicBranding(this.prisma, { id: clinicId });
      if (row) return row;
    } catch {
      /* Prisma Client antigo ou migration ainda não aplicada. */
    }
    return clinic ? clinicSettingsDto(clinic) : null;
  }
}
