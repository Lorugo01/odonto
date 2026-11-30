import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { AuthService } from "../auth/auth.service";
import { AddAdminDto, BillingActionDto, CreateClinicDto, UpdatePlanDto, UpdateClinicDto } from "./dto/platform.dto";
import { TRIAL_DAYS, hasAccess } from "../billing/billing.rules";
import { localDateKey } from "../../common/utils/date.util";
import { storageQuota } from "../billing/billing.rules";

type SubRow = {
  status: string;
  cycle: string;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  plan: { name: string; monthlyCents: number; yearlyCents: number } | null;
} | null;

/** Resumo da assinatura para as telas da plataforma. */
function billingOf(sub: SubRow) {
  if (!sub) return { status: null, planName: null, cycle: null, trialEndsAt: null, currentPeriodEnd: null, hasAccess: true, monthlyValueCents: 0 };
  const paying = sub.status === "ACTIVE" || sub.status === "PAST_DUE";
  return {
    status: sub.status,
    planName: sub.plan?.name ?? null,
    cycle: sub.cycle,
    trialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
    currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
    hasAccess: hasAccess(sub as Parameters<typeof hasAccess>[0]),
    // Receita mensal recorrente: anual entra dividido por 12.
    monthlyValueCents:
      paying && sub.plan
        ? sub.cycle === "YEARLY"
          ? Math.round(sub.plan.yearlyCents / 12)
          : sub.plan.monthlyCents
        : 0,
  };
}

const DAY = 86_400_000;

/**
 * Administração geral do SaaS: cada clínica é um cliente. Aqui não se vê
 * prontuário de ninguém — só cadastro da clínica, acessos e volume de uso.
 */
@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  async listClinics() {
    const since = new Date(Date.now() - 30 * DAY);
    const clinics = await this.prisma.clinic.findMany({
      orderBy: { createdAt: "desc" },
      include: { subscription: { include: { plan: true } } },
    });
    const ids = clinics.map((c) => c.id);
    const [patients, staff, appts, lastActivity] = await Promise.all([
      this.prisma.clinicPatient.groupBy({
        by: ["clinicId"],
        where: { clinicId: { in: ids }, deletedAt: null, status: "ACTIVE" },
        _count: { _all: true },
      }),
      this.prisma.userClinicRole.findMany({
        where: { clinicId: { in: ids }, role: { not: "PATIENT" } },
        select: { clinicId: true, userId: true },
      }),
      this.prisma.appointment.groupBy({
        by: ["clinicId"],
        where: { clinicId: { in: ids }, deletedAt: null, startsAt: { gte: since } },
        _count: { _all: true },
      }),
      this.prisma.auditLog.groupBy({
        by: ["clinicId"],
        where: { clinicId: { in: ids } },
        _max: { createdAt: true },
      }),
    ]);
    const count = (rows: Array<{ clinicId: string | null; _count: { _all: number } }>, id: string) =>
      rows.find((r) => r.clinicId === id)?._count._all ?? 0;

    return clinics.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      status: c.status,
      createdAt: c.createdAt.toISOString(),
      patients: count(patients, c.id),
      staff: new Set(staff.filter((s) => s.clinicId === c.id).map((s) => s.userId)).size,
      appointments30d: count(appts, c.id),
      lastActivityAt:
        lastActivity.find((r) => r.clinicId === c.id)?._max.createdAt?.toISOString() ?? null,
      billing: billingOf(c.subscription),
    }));
  }

  async getClinic(id: string) {
    const clinic = await this.prisma.clinic.findUnique({
      where: { id },
      include: { subscription: { include: { plan: true } } },
    });
    if (!clinic) throw new NotFoundException("Clínica não encontrada");
    const payments = await this.prisma.billingPayment.findMany({
      where: { clinicId: id },
      orderBy: { dueDate: "desc" },
      take: 12,
    });
    const since = new Date(Date.now() - 30 * DAY);
    const [team, patients, appts30d, plans, documents, recent, storage] = await Promise.all([
      this.prisma.userClinicRole.findMany({
        where: { clinicId: id, role: { not: "PATIENT" } },
        include: { user: { select: { id: true, name: true, email: true, createdAt: true, passwordTokens: { where: { usedAt: null, purpose: "INVITE", expiresAt: { gt: new Date() } }, select: { id: true } } } } },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.clinicPatient.count({ where: { clinicId: id, deletedAt: null, status: "ACTIVE" } }),
      this.prisma.appointment.count({ where: { clinicId: id, deletedAt: null, startsAt: { gte: since } } }),
      this.prisma.treatmentPlan.count({ where: { clinicId: id } }),
      this.prisma.document.count({ where: { clinicId: id } }),
      this.prisma.auditLog.findMany({
        where: { clinicId: id },
        orderBy: { createdAt: "desc" },
        take: 8,
        include: { user: { select: { name: true } } },
      }),
      storageQuota(this.prisma, id),
    ]);

    // Um usuário pode acumular papéis: agrupa por pessoa.
    const people = new Map<string, { id: string; name: string; email: string | null; roles: string[]; invitePending: boolean }>();
    for (const r of team) {
      const p = people.get(r.userId) ?? {
        id: r.user.id,
        name: r.user.name,
        email: r.user.email,
        roles: [],
        invitePending: r.user.passwordTokens.length > 0,
      };
      p.roles.push(r.role);
      people.set(r.userId, p);
    }

    return {
      id: clinic.id,
      name: clinic.name,
      slug: clinic.slug,
      status: clinic.status,
      legalName: clinic.legalName,
      cnpj: clinic.cnpj,
      phone: clinic.phone,
      email: clinic.email,
      createdAt: clinic.createdAt.toISOString(),
      usage: { patients, appointments30d: appts30d, treatmentPlans: plans, documents },
      /** Espaço de arquivos: uso, limite efetivo e ajuste do gestor (MB). */
      storage: { ...storage, overrideMb: clinic.storageLimitMb },
      billing: {
        ...billingOf(clinic.subscription),
        billingDocument: clinic.subscription?.billingDocument ?? null,
        billingEmail: clinic.subscription?.billingEmail ?? null,
        asaasSubscriptionId: clinic.subscription?.asaasSubscriptionId ?? null,
        payments: payments.map((p) => ({
          id: p.id,
          valueCents: p.valueCents,
          status: p.status,
          dueDate: localDateKey(p.dueDate),
          paidAt: p.paidAt?.toISOString() ?? null,
          invoiceUrl: p.invoiceUrl,
        })),
      },
      team: [...people.values()],
      recentActivity: recent.map((a) => ({
        action: a.action,
        entity: a.entity,
        userName: a.user?.name ?? null,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  /** Cria a clínica e o primeiro administrador, que recebe o convite por e-mail. */
  async createClinic(actor: AuthUser, dto: CreateClinicDto) {
    const slug = dto.slug.trim().toLowerCase();
    if (await this.prisma.clinic.findUnique({ where: { slug } })) {
      throw new ConflictException("Já existe uma clínica com este endereço");
    }
    const clinic = await this.prisma.clinic.create({
      data: {
        name: dto.name.trim(),
        slug,
        legalName: dto.legalName?.trim() || null,
        cnpj: dto.cnpj?.trim() || null,
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim().toLowerCase() || null,
        // Cliente cadastrado pela plataforma também começa no teste grátis.
        subscription: { create: { status: "TRIALING", trialEndsAt: new Date(Date.now() + TRIAL_DAYS * DAY) } },
      },
    });
    const invite = await this.attachAdmin(clinic.id, clinic.name, { name: dto.adminName, email: dto.adminEmail });
    await this.audit(actor, clinic.id, "CREATE", "Clinic", clinic.id);
    return { clinic: await this.getClinic(clinic.id), inviteLink: invite };
  }

  async updateClinic(actor: AuthUser, id: string, dto: UpdateClinicDto) {
    const clinic = await this.prisma.clinic.findUnique({ where: { id } });
    if (!clinic) throw new NotFoundException("Clínica não encontrada");
    const slug = dto.slug?.trim().toLowerCase();
    if (slug && slug !== clinic.slug && (await this.prisma.clinic.findUnique({ where: { slug } }))) {
      throw new ConflictException("Já existe uma clínica com este endereço");
    }
    const clean = (v: string | undefined) => (v === undefined ? undefined : v.trim() || null);
    await this.prisma.clinic.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        slug,
        legalName: clean(dto.legalName),
        cnpj: clean(dto.cnpj),
        phone: clean(dto.phone),
        email: clean(dto.email),
        status: dto.status,
        storageLimitMb: dto.storageLimitMb,
      },
    });
    if (dto.status && dto.status !== clinic.status) {
      await this.audit(actor, id, dto.status === "SUSPENDED" ? "SUSPEND" : "REACTIVATE", "Clinic", id);
      // Suspensão derruba as sessões de quem só tem acesso por esta clínica.
      if (dto.status === "SUSPENDED") await this.revokeSessionsOf(id);
    } else {
      await this.audit(actor, id, "UPDATE", "Clinic", id);
    }
    return this.getClinic(id);
  }

  /** Ajustes manuais da assinatura: estender teste, liberar sem cobrança. */
  async billingAction(actor: AuthUser, clinicId: string, dto: BillingActionDto) {
    const clinic = await this.prisma.clinic.findUnique({ where: { id: clinicId }, include: { subscription: true } });
    if (!clinic) throw new NotFoundException("Clínica não encontrada");
    const sub =
      clinic.subscription ??
      (await this.prisma.subscription.create({ data: { clinicId, status: "TRIALING", trialEndsAt: new Date() } }));
    if (dto.action === "extend_trial") {
      if (sub.asaasSubscriptionId && sub.status !== "TRIALING") {
        throw new BadRequestException("Clínica já é assinante: o teste não se aplica");
      }
      const base = sub.trialEndsAt && sub.trialEndsAt > new Date() ? sub.trialEndsAt : new Date();
      await this.prisma.subscription.update({
        where: { id: sub.id },
        data: { status: "TRIALING", trialEndsAt: new Date(base.getTime() + (dto.days ?? 7) * DAY) },
      });
    } else if (dto.action === "complimentary") {
      await this.prisma.subscription.update({ where: { id: sub.id }, data: { status: "COMPLIMENTARY" } });
    } else {
      // Fim da cortesia: volta a valer o que já foi pago, ou um teste curto para assinar.
      await this.prisma.subscription.update({
        where: { id: sub.id },
        data: sub.currentPeriodEnd
          ? { status: "ACTIVE" }
          : { status: "TRIALING", trialEndsAt: new Date(Date.now() + 3 * DAY) },
      });
    }
    await this.audit(actor, clinicId, `BILLING_${dto.action.toUpperCase()}`, "Subscription", sub.id);
    return this.getClinic(clinicId);
  }

  async listPlans() {
    const rows = await this.prisma.plan.findMany({
      orderBy: { sortOrder: "asc" },
      include: { _count: { select: { subscriptions: { where: { status: { in: ["ACTIVE", "PAST_DUE"] } } } } } },
    });
    return rows.map((p) => ({
      code: p.code,
      name: p.name,
      description: p.description,
      maxProfessionals: p.maxProfessionals,
      storageMb: p.storageMb,
      monthlyCents: p.monthlyCents,
      yearlyCents: p.yearlyCents,
      active: p.active,
      subscribers: p._count.subscriptions,
    }));
  }

  /** Preço novo vale para quem assinar a partir de agora. */
  async updatePlan(actor: AuthUser, code: string, dto: UpdatePlanDto) {
    const plan = await this.prisma.plan.findUnique({ where: { code } });
    if (!plan) throw new NotFoundException("Plano não encontrado");
    await this.prisma.plan.update({
      where: { code },
      data: {
        name: dto.name?.trim() || undefined,
        description: dto.description === undefined ? undefined : dto.description.trim() || null,
        maxProfessionals: dto.maxProfessionals === undefined ? undefined : dto.maxProfessionals,
        storageMb: dto.storageMb === undefined ? undefined : dto.storageMb,
        monthlyCents: dto.monthlyCents,
        yearlyCents: dto.yearlyCents,
        active: dto.active,
      },
    });
    await this.audit(actor, null, "UPDATE", "Plan", plan.id);
    return this.listPlans();
  }

  async addAdmin(actor: AuthUser, clinicId: string, dto: AddAdminDto) {
    const clinic = await this.prisma.clinic.findUnique({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException("Clínica não encontrada");
    const inviteLink = await this.attachAdmin(clinicId, clinic.name, dto);
    await this.audit(actor, clinicId, "ADD_ADMIN", "TeamMember", null);
    return { clinic: await this.getClinic(clinicId), inviteLink };
  }

  /** Reenvia o link para criar a senha (convite ou acesso perdido). */
  async resendInvite(actor: AuthUser, clinicId: string, userId: string) {
    const [clinic, role] = await Promise.all([
      this.prisma.clinic.findUnique({ where: { id: clinicId } }),
      this.prisma.userClinicRole.findFirst({ where: { clinicId, userId, role: { not: "PATIENT" } } }),
    ]);
    if (!clinic || !role) throw new NotFoundException("Usuário não pertence a esta clínica");
    const inviteLink = await this.auth.sendInvite(userId, clinic.name);
    await this.audit(actor, clinicId, "RESEND_INVITE", "TeamMember", userId);
    return { inviteLink };
  }

  async removeAdmin(actor: AuthUser, clinicId: string, userId: string) {
    const admins = await this.prisma.userClinicRole.findMany({
      where: { clinicId, role: "CLINIC_ADMIN" },
      select: { userId: true },
    });
    if (!admins.some((a) => a.userId === userId)) throw new NotFoundException("Administrador não encontrado");
    if (admins.length === 1) {
      throw new BadRequestException("A clínica precisa de pelo menos um administrador");
    }
    await this.prisma.userClinicRole.deleteMany({ where: { clinicId, userId, role: "CLINIC_ADMIN" } });
    await this.audit(actor, clinicId, "REMOVE_ADMIN", "TeamMember", userId);
    return this.getClinic(clinicId);
  }

  /**
   * Dá o papel de administrador. Pessoa nova ganha conta com senha aleatória
   * inutilizável até abrir o convite; quem já tem conta só ganha o vínculo.
   */
  private async attachAdmin(clinicId: string, clinicName: string, who: { name: string; email: string }) {
    const email = who.email.trim().toLowerCase();
    let user = await this.prisma.user.findUnique({ where: { email } });
    const isNew = !user;
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          email,
          name: who.name.trim(),
          passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 10),
        },
      });
    }
    await this.prisma.userClinicRole.upsert({
      where: { userId_clinicId_role: { userId: user.id, clinicId, role: "CLINIC_ADMIN" } },
      update: {},
      create: { userId: user.id, clinicId, role: "CLINIC_ADMIN" },
    });
    return isNew ? this.auth.sendInvite(user.id, clinicName) : null;
  }

  private async revokeSessionsOf(clinicId: string) {
    const members = await this.prisma.userClinicRole.findMany({
      where: { clinicId },
      select: { userId: true, user: { select: { roles: { select: { clinic: { select: { status: true } } } } } } },
    });
    const lockedOut = members
      .filter((m) => !m.user.roles.some((r) => r.clinic.status === "ACTIVE"))
      .map((m) => m.userId);
    if (lockedOut.length) {
      await this.prisma.refreshToken.deleteMany({ where: { userId: { in: lockedOut } } });
    }
  }

  private audit(actor: AuthUser, clinicId: string | null, action: string, entity: string, entityId: string | null) {
    return this.prisma.auditLog.create({
      data: { clinicId, userId: actor.userId, action, entity, entityId },
    });
  }
}
