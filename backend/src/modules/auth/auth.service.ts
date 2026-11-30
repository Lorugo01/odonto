import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { PasswordTokenPurpose, UserClinicRoleType } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { createHash, randomBytes } from "crypto";
import { MailService } from "../mail/mail.service";
import { PrismaService } from "../../prisma/prisma.service";
import { PLATFORM_ROLES, primaryRole } from "../../common/utils/permissions.util";
import { clinicSettingsDto, loadClinicBranding } from "../clinic/clinic.util";
import { daysLeft, hasAccess } from "../billing/billing.rules";
import { normalizeCpf } from "../../common/utils/cpf.util";
import { linkPatientToClinic } from "../patients/patient-identity";
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterPatientDto,
  ResetPasswordDto,
  TokenDto,
} from "./dto/auth.dto";

const REFRESH_DAYS = 30;
const RESET_TTL_MIN = 60;
const INVITE_TTL_DAYS = 7;

/** O banco guarda só o hash: um vazamento da tabela não entrega tokens válidos. */
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Senha que ninguém conhece: a conta só ganha acesso pelo convite. */
export function unusablePasswordHash() {
  return bcrypt.hash(randomBytes(32).toString("hex"), 10);
}

const LINK_PATH: Record<PasswordTokenPurpose, string> = {
  RESET: "/redefinir-senha",
  INVITE: "/redefinir-senha",
  VERIFY_EMAIL: "/confirmar-email",
};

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
    if (!user.emailVerifiedAt) {
      throw new ForbiddenException({
        code: "EMAIL_NOT_VERIFIED",
        message: "Confirme seu e-mail pelo link que enviamos antes de entrar.",
      });
    }
    if (!user.isPlatformAdmin && !user.roles.some((r) => r.clinic.status === "ACTIVE")) {
      throw new UnauthorizedException("Acesso suspenso. Fale com a sua clínica.");
    }
    const preferred = dto.clinicSlug
      ? user.roles.find((r) => r.clinic.slug === dto.clinicSlug)?.clinicId
      : undefined;
    return this.issue(user.id, preferred);
  }

  /** Troca a clínica ativa (seletor do cabeçalho). */
  async switchClinic(userId: string, clinicId: string) {
    const role = await this.prisma.userClinicRole.findFirst({
      where: { userId, clinicId, clinic: { status: "ACTIVE" } },
    });
    if (!role) {
      const account = await this.prisma.user.findUnique({ where: { id: userId }, select: { isPlatformAdmin: true } });
      const clinic = account?.isPlatformAdmin
        ? await this.prisma.clinic.findUnique({ where: { id: clinicId }, select: { id: true } })
        : null;
      if (!clinic) throw new ForbiddenException("Você não tem acesso a esta clínica");
      // Acesso do gestor fica no histórico da própria clínica.
      await this.prisma.auditLog.create({
        data: { clinicId, userId, action: "PLATFORM_ACCESS", entity: "Clinic", entityId: clinicId },
      });
    }
    const user = await this.buildUser(userId, clinicId);
    const token = await this.jwt.signAsync({ sub: userId, clinicId: user.clinicId });
    return { token, user };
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
    return this.issue(row.userId, dto.clinicId);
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
    if (user?.email) {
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
    if (!row || row.usedAt || row.expiresAt <= new Date() || row.purpose === "VERIFY_EMAIL") {
      throw new BadRequestException("Link inválido ou expirado. Peça um novo.");
    }
    const passwordHash = await bcrypt.hash(dto.senha, 10);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: row.userId } });
    await this.prisma.$transaction([
      // Quem abriu o link recebido por e-mail provou que o e-mail é dele.
      this.prisma.user.update({
        where: { id: row.userId },
        data: { passwordHash, emailVerifiedAt: user.emailVerifiedAt ?? new Date() },
      }),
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
    if (!user.email) throw new BadRequestException("Cadastre um e-mail para enviar o convite");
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
    return `${appUrl}${LINK_PATH[purpose]}?token=${token}`;
  }

  /** Aviso ao dono da conta de que mais uma clínica passou a atendê-lo. */
  async notifyNewClinicLink(userId: string, clinicName: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.email) return;
    const appUrl = this.config.get<string>("APP_URL") ?? "http://localhost:5173";
    await this.mail.send({
      to: user.email,
      subject: `${clinicName} adicionou você como paciente`,
      text:
        `Olá, ${user.name}.\n\n${clinicName} cadastrou você como paciente e passou a aparecer no seu app ` +
        `(${appUrl}). Entre com o mesmo e-mail e senha de sempre e escolha a clínica no topo da tela.\n\n` +
        "Cada clínica só vê o que ela mesma registrou. Se você não reconhece este cadastro, responda este e-mail.",
    });
  }

  private async sendVerification(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.email) return null;
    const link = await this.createPasswordLink(userId, "VERIFY_EMAIL");
    await this.mail.send({
      to: user.email,
      subject: "Confirme seu e-mail",
      text:
        `Olá, ${user.name}.\n\nPara ativar seu acesso, confirme seu e-mail pelo link abaixo ` +
        `(válido por ${INVITE_TTL_DAYS} dias):\n${link}\n\nSe não foi você, ignore este e-mail.`,
    });
    return this.mail.configured ? null : link;
  }

  /** Link do e-mail de confirmação: ativa a conta e já entra. */
  async verifyEmail(dto: TokenDto) {
    const row = await this.prisma.passwordToken.findUnique({ where: { tokenHash: hashToken(dto.token) } });
    if (!row || row.usedAt || row.expiresAt <= new Date() || row.purpose !== "VERIFY_EMAIL") {
      throw new BadRequestException("Link inválido ou expirado. Peça um novo na tela de entrada.");
    }
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } }),
      this.prisma.passwordToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    ]);
    return this.issue(row.userId);
  }

  /** Reenvia a confirmação (ou o convite). Responde igual exista ou não a conta. */
  async resendVerification(dto: ForgotPasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (user && !user.emailVerifiedAt) {
      // Autocadastro (aceitou o termo) confirma o e-mail; cadastro da equipe recebe o convite.
      if (user.consentAt) await this.sendVerification(user.id);
      else {
        const role = await this.prisma.userClinicRole.findFirst({
          where: { userId: user.id },
          include: { clinic: true },
          orderBy: { createdAt: "asc" },
        });
        await this.sendInvite(user.id, role?.clinic.name ?? "sua clínica");
      }
    }
    return { ok: true };
  }

  /**
   * Autocadastro pelo link da clínica. Quem já tem conta (de outra clínica)
   * entra com a mesma senha e só ganha o vínculo com esta clínica.
   */
  async registerPatient(dto: RegisterPatientDto) {
    if (!dto.consent) throw new BadRequestException("É necessário aceitar o termo de uso");
    const email = dto.email.toLowerCase();
    const clinic = await this.prisma.clinic.findFirst({
      where: { slug: dto.clinicSlug, status: "ACTIVE" },
    });
    if (!clinic) throw new BadRequestException("Clínica não encontrada");
    const cpf = normalizeCpf(dto.cpf) ?? null;
    const birthDate = dto.birthDate ? new Date(dto.birthDate) : null;
    const phone = dto.phone?.trim() || null;

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing && !(await bcrypt.compare(dto.senha, existing.passwordHash))) {
      throw new ConflictException({
        code: "ACCOUNT_EXISTS",
        message: "Este e-mail já tem conta. Entre com a sua senha atual ou use “Esqueci a senha”.",
      });
    }
    const name = dto.name?.trim() || existing?.name;
    if (!name) throw new BadRequestException("Informe seu nome");
    if (cpf) {
      const other = await this.prisma.patientChart.findFirst({
        where: {
          clinicId: clinic.id,
          cpf,
          ...(existing ? { patient: { userId: { not: existing.id } } } : {}),
        },
        select: { id: true },
      });
      // Pode ser a ficha que a recepção abriu: o acesso vem pelo convite da clínica.
      if (other) {
        throw new ConflictException(
          "Já existe um cadastro com este CPF nesta clínica. Peça à recepção o convite de acesso ao app.",
        );
      }
    }

    const passwordHash = existing ? null : await bcrypt.hash(dto.senha, 10);
    const userId = await this.prisma.$transaction(async (tx) => {
      const u =
        existing ??
        (await tx.user.create({
          data: { email, name, passwordHash: passwordHash!, consentAt: new Date() },
        }));
      if (existing && !existing.consentAt) {
        await tx.user.update({ where: { id: existing.id }, data: { consentAt: new Date() } });
      }
      await linkPatientToClinic(tx, u.id, clinic.id, { name, phone, birthDate, cpf });
      return u.id;
    });

    if (!existing?.emailVerifiedAt) {
      const verifyLink = await this.sendVerification(userId);
      return { verificationRequired: true as const, email, verifyLink };
    }
    return this.issue(userId, clinic.id);
  }

  async me(userId: string, clinicId?: string) {
    return this.buildUser(userId, clinicId);
  }

  /** Sessão nova para quem acabou de se cadastrar (ex.: teste grátis da clínica). */
  sessionFor(userId: string, clinicId?: string) {
    return this.issue(userId, clinicId);
  }

  private async issue(userId: string, preferredClinicId?: string) {
    const user = await this.buildUser(userId, preferredClinicId);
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

  private async buildUser(userId: string, preferredClinicId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: {
          include: { clinic: { include: { subscription: { include: { plan: true } } } } },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!user) throw new UnauthorizedException();
    // Clínica ativa: a escolhida (seletor ou link da clínica); senão a mais antiga
    // em que o usuário é da equipe; senão a mais antiga como paciente.
    const usable = user.roles.filter((r) => r.clinic.status === "ACTIVE");
    const chosen = preferredClinicId ? usable.find((r) => r.clinicId === preferredClinicId) : undefined;
    // Gestor da plataforma escolhendo uma clínica em que não tem vínculo.
    const platformClinic =
      user.isPlatformAdmin && preferredClinicId && !chosen
        ? await this.prisma.clinic.findUnique({
            where: { id: preferredClinicId },
            include: { subscription: { include: { plan: true } } },
          })
        : null;
    const staff = usable.find((r) => r.role !== "PATIENT");
    const active = platformClinic ? null : (chosen ?? staff ?? usable[0]);
    const clinicId = platformClinic?.id ?? active?.clinicId ?? "";
    const roles: UserClinicRoleType[] = platformClinic
      ? [...PLATFORM_ROLES]
      : usable.filter((r) => r.clinicId === clinicId).map((r) => r.role);
    const clinic = platformClinic ?? active?.clinic;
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
            // O gestor nunca fica preso na tela de assinatura.
            blocked: user.isPlatformAdmin ? false : !hasAccess(clinic.subscription),
          }
        : null,
      /** Clínicas em que a pessoa tem acesso, para o seletor do cabeçalho. */
      memberships: platformClinic
        ? [
            ...groupMemberships(usable),
            { clinicId: platformClinic.id, clinicName: platformClinic.name, roles, role: primaryRole(roles) },
          ]
        : groupMemberships(usable),
      /** Gestor dentro de uma clínica em que não é da equipe (acesso de suporte). */
      platformAccess: Boolean(platformClinic),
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

function groupMemberships(
  roles: Array<{ clinicId: string; role: UserClinicRoleType; clinic: { name: string } }>,
) {
  const byClinic = new Map<string, { clinicId: string; clinicName: string; roles: UserClinicRoleType[] }>();
  for (const r of roles) {
    const entry = byClinic.get(r.clinicId) ?? { clinicId: r.clinicId, clinicName: r.clinic.name, roles: [] };
    entry.roles.push(r.role);
    byClinic.set(r.clinicId, entry);
  }
  return [...byClinic.values()].map((m) => ({ ...m, role: primaryRole(m.roles) }));
}
