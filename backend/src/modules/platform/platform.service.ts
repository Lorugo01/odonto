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
import { AddAdminDto, CreateClinicDto, UpdateClinicDto } from "./dto/platform.dto";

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
    const clinics = await this.prisma.clinic.findMany({ orderBy: { createdAt: "desc" } });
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
    }));
  }

  async getClinic(id: string) {
    const clinic = await this.prisma.clinic.findUnique({ where: { id } });
    if (!clinic) throw new NotFoundException("Clínica não encontrada");
    const since = new Date(Date.now() - 30 * DAY);
    const [team, patients, appts30d, plans, documents, recent] = await Promise.all([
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
    ]);

    // Um usuário pode acumular papéis: agrupa por pessoa.
    const people = new Map<string, { id: string; name: string; email: string; roles: string[]; invitePending: boolean }>();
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

  private audit(actor: AuthUser, clinicId: string, action: string, entity: string, entityId: string | null) {
    return this.prisma.auditLog.create({
      data: { clinicId, userId: actor.userId, action, entity, entityId },
    });
  }
}
