import { BadRequestException, ConflictException, Injectable } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";
import { PrismaService } from "../../prisma/prisma.service";
import { MailService } from "../mail/mail.service";
import { AuthService } from "../auth/auth.service";
import { defaultWeekHours } from "../../common/utils/hours.util";
import { TRIAL_DAYS } from "./billing.rules";

export class SignupDto {
  @IsString()
  @MinLength(2, { message: "Informe o nome da clínica" })
  @MaxLength(80)
  clinicName!: string;

  @IsString()
  @MinLength(2, { message: "Informe seu nome" })
  @MaxLength(80)
  name!: string;

  @IsEmail({}, { message: "E-mail inválido" })
  email!: string;

  @IsString()
  @MinLength(8, { message: "A senha precisa ter pelo menos 8 caracteres" })
  @MaxLength(72)
  senha!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  /** Quem cadastra também atende (vira dentista da agenda). */
  @IsOptional()
  @IsBoolean()
  isDentist?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  cro?: string;

  @Equals(true, { message: "É preciso aceitar os termos de uso e a política de privacidade" })
  acceptTerms!: boolean;
}

/** Catálogo inicial para a clínica já conseguir marcar consulta no primeiro acesso. */
const STARTER_SERVICES = [
  { name: "Consulta de avaliação", durationMin: 30, priceCents: 0 },
  { name: "Limpeza (profilaxia)", durationMin: 40, priceCents: 18000 },
  { name: "Restauração", durationMin: 50, priceCents: 25000 },
  { name: "Extração simples", durationMin: 40, priceCents: 30000 },
  { name: "Clareamento", durationMin: 60, priceCents: 90000 },
];

function slugify(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "clinica";
}

/**
 * Cadastro pelo site: cria a clínica, o administrador e o teste grátis.
 * Ao terminar, a pessoa já entra no sistema.
 */
@Injectable()
export class SignupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly mail: MailService,
  ) {}

  async signup(dto: SignupDto) {
    const email = dto.email.trim().toLowerCase();
    // Quem já tem conta (paciente, dentista de outra clínica) cria a clínica com
    // a mesma conta, confirmando a senha atual.
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing && !(await bcrypt.compare(dto.senha, existing.passwordHash))) {
      throw new ConflictException({
        code: "ACCOUNT_EXISTS",
        message:
          "Este e-mail já tem conta. Use a mesma senha da sua conta para criar a clínica com ela, ou “Esqueci minha senha”.",
      });
    }
    const isDentist = dto.isDentist !== false;
    const cro = dto.cro?.trim() ?? "";
    if (isDentist && cro.length > 0 && cro.length < 3) throw new BadRequestException("CRO inválido");

    let slug = slugify(dto.clinicName);
    if (await this.prisma.clinic.findUnique({ where: { slug } })) {
      slug = `${slug}-${randomBytes(2).toString("hex")}`;
    }
    if (existing && !existing.emailVerifiedAt) {
      throw new ConflictException({
        code: "EMAIL_NOT_VERIFIED",
        message: "Confirme o e-mail da sua conta (link enviado no cadastro) antes de criar a clínica com ela.",
      });
    }
    const passwordHash = existing ? null : await bcrypt.hash(dto.senha, 10);
    const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 86_400_000);

    const user = await this.prisma.$transaction(async (tx) => {
      const clinic = await tx.clinic.create({
        data: {
          name: dto.clinicName.trim(),
          slug,
          phone: dto.phone?.trim() || null,
          email,
          subscription: { create: { status: "TRIALING", trialEndsAt, billingEmail: email } },
        },
      });
      const u =
        existing ??
        (await tx.user.create({
          // Quem cria a clínica entra na hora; o e-mail de boas-vindas vai para este endereço.
          data: { email, name: dto.name.trim(), passwordHash: passwordHash!, consentAt: new Date(), emailVerifiedAt: new Date() },
        }));
      await tx.userClinicRole.create({ data: { userId: u.id, clinicId: clinic.id, role: "CLINIC_ADMIN" } });
      if (isDentist) {
        await tx.userClinicRole.create({ data: { userId: u.id, clinicId: clinic.id, role: "DENTIST" } });
        const pro = await tx.professional.create({ data: { clinicId: clinic.id, userId: u.id, cro } });
        await tx.professionalHours.createMany({
          data: defaultWeekHours().map((d) => ({ professionalId: pro.id, ...d })),
        });
      }
      await tx.service.createMany({
        data: STARTER_SERVICES.map((s) => ({ clinicId: clinic.id, ...s })),
      });
      await tx.auditLog.create({
        data: { clinicId: clinic.id, userId: u.id, action: "SIGNUP", entity: "Clinic", entityId: clinic.id },
      });
      return { ...u, clinicId: clinic.id };
    });
    const clinicId = user.clinicId;

    const appUrl = process.env.APP_URL ?? "http://localhost:5173";
    await this.mail
      .send({
        to: email,
        subject: "Bem-vindo(a) ao MeuOdonto",
        text:
          `Olá, ${dto.name.trim()}!\n\n` +
          `A ${dto.clinicName.trim()} já está no MeuOdonto. Seu teste grátis vai até ` +
          `${trialEndsAt.toLocaleDateString("pt-BR")}.\n\n` +
          `Primeiros passos:\n` +
          `1. Confira os tratamentos e preços em Tratamentos\n` +
          `2. Cadastre a equipe em Equipe\n` +
          `3. Marque a primeira consulta na Agenda\n\n` +
          `Acesse: ${appUrl}/login`,
      })
      .catch(() => undefined);

    return this.auth.sessionFor(user.id, clinicId);
  }
}
