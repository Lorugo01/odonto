import { AppointmentStatus } from "@prisma/client";
import { Controller, Get, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { can } from "../../common/utils/permissions.util";
import { mergeWeekHours } from "../../common/utils/hours.util";
import { identityAt, identityCharts } from "../patients/patient-identity";

@Controller("dashboard")
@UseGuards(JwtAuthGuard, RolesGuard)
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("summary")
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  async summary(@CurrentUser() user: AuthUser) {
    const now = new Date();
    const start = startOfDay(now);
    const end = endOfDay(now);
    const weekStart = startOfDay(addDays(now, -6));
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const last30 = startOfDay(addDays(now, -29));
    const clinicId = user.clinicId;
    const active = { clinicId, deletedAt: null };

    const [today, week, pendingRequests, newPatientsMonth, attendance30, professionals] =
      await Promise.all([
        this.prisma.appointment.findMany({ where: { ...active, startsAt: { gte: start, lte: end } } }),
        this.prisma.appointment.findMany({
          where: { ...active, startsAt: { gte: weekStart, lte: end } },
          select: { startsAt: true, status: true },
        }),
        this.prisma.appointment.count({
          where: { ...active, status: "REQUESTED", startsAt: { gte: now } },
        }),
        this.prisma.clinicPatient.count({
          where: { clinicId, deletedAt: null, createdAt: { gte: monthStart } },
        }),
        this.prisma.appointment.groupBy({
          by: ["status"],
          where: {
            ...active,
            status: { in: ["COMPLETED", "NO_SHOW"] },
            startsAt: { gte: last30, lte: end },
          },
          _count: { _all: true },
        }),
        this.prisma.professional.findMany({
          where: { clinicId },
          select: { id: true, hours: true },
        }),
      ]);

    const todayCount = today.filter((a) => a.status !== "CANCELLED").length;
    const noShowCount = today.filter((a) => a.status === "NO_SHOW").length;

    // Ocupação real: minutos reservados hoje / minutos de expediente dos dentistas.
    const occupying: AppointmentStatus[] = ["REQUESTED", "SCHEDULED", "CONFIRMED", "COMPLETED"];
    const weekday = now.getDay();
    const capacityMin = professionals.reduce((acc, p) => {
      const day = mergeWeekHours(p.hours)[weekday];
      return acc + (day.enabled ? Math.max(0, day.endMin - day.startMin) : 0);
    }, 0);
    const bookedMin = today
      .filter((a) => occupying.includes(a.status))
      .reduce((acc, a) => acc + (a.endsAt.getTime() - a.startsAt.getTime()) / 60_000, 0);
    // Sem expediente hoje (folga, domingo): devolve null em vez de um 0% enganoso.
    const occupancyPercent =
      capacityMin > 0 ? Math.min(100, Math.round((bookedMin / capacityMin) * 100)) : null;

    const statuses: AppointmentStatus[] = [
      "REQUESTED",
      "SCHEDULED",
      "CONFIRMED",
      "CANCELLED",
      "COMPLETED",
      "NO_SHOW",
    ];
    const byStatus = statuses.map((status) => ({
      status,
      count: today.filter((a) => a.status === status).length,
    }));
    const weekCounts = Array.from({ length: 7 }).map((_, i) => {
      const key = localKey(addDays(weekStart, i));
      return {
        day: key,
        count: week.filter((a) => a.status !== "CANCELLED" && localKey(a.startsAt) === key).length,
      };
    });

    const completed30 = attendance30.find((r) => r.status === "COMPLETED")?._count._all ?? 0;
    const noShow30 = attendance30.find((r) => r.status === "NO_SHOW")?._count._all ?? 0;
    const noShowRate30d =
      completed30 + noShow30 > 0 ? Math.round((noShow30 / (completed30 + noShow30)) * 100) : 0;

    // Tratamentos mais procurados no mês.
    const topRows = await this.prisma.appointment.groupBy({
      by: ["serviceId"],
      where: { ...active, status: { not: "CANCELLED" }, startsAt: { gte: monthStart, lte: end } },
      _count: { _all: true },
      orderBy: { _count: { serviceId: "desc" } },
      take: 5,
    });
    const serviceNames = topRows.length
      ? await this.prisma.service.findMany({
          where: { id: { in: topRows.map((r) => r.serviceId) } },
          select: { id: true, name: true },
        })
      : [];
    const nameOf = new Map(serviceNames.map((s) => [s.id, s.name]));
    const topServicesMonth = topRows.map((r) => ({
      name: nameOf.get(r.serviceId) ?? "—",
      count: r._count._all,
    }));

    // Aniversariantes do dia entre os pacientes ativos.
    const withBirth = await this.prisma.clinicPatient.findMany({
      where: {
        clinicId,
        deletedAt: null,
        status: "ACTIVE",
        OR: [
          { patient: { birthDate: { not: null } } },
          { patient: { charts: { some: { clinicId, birthDate: { not: null } } } } },
        ],
      },
      select: {
        patient: {
          select: { id: true, birthDate: true, phone: true, user: { select: { name: true } }, charts: identityCharts },
        },
      },
    });
    // Nascimento como esta clínica cadastrou (cada clínica tem a sua ficha).
    const birthdaysToday = withBirth
      .map((l) => ({ id: l.patient.id, ...identityAt(l.patient, clinicId) }))
      .filter((p) => {
        const b = p.birthDate;
        // Datas de nascimento são gravadas à meia-noite UTC.
        return b !== null && b.getUTCDate() === now.getDate() && b.getUTCMonth() === now.getMonth();
      })
      .map((p) => ({
        id: p.id,
        name: p.name,
        phone: p.phone,
        age: now.getFullYear() - p.birthDate!.getUTCFullYear(),
      }));

    // Indicadores financeiros ficam restritos ao administrador.
    let finance: {
      revenueMonthCents: number;
      approvedOpenCents: number;
      awaitingApprovalCents: number;
    } | null = null;
    if (can(user, "CLINIC_ADMIN")) {
      const [revenue, approved, planned] = await Promise.all([
        // Procedimentos concluídos no mês (item marcado como feito no período)
        this.prisma.treatmentPlanItem.aggregate({
          where: { plan: { clinicId }, status: "DONE", updatedAt: { gte: monthStart, lte: end } },
          _sum: { totalCents: true },
        }),
        // Aprovado pelo paciente e ainda por executar
        this.prisma.treatmentPlanItem.aggregate({
          where: {
            plan: { clinicId, status: { in: ["APPROVED", "IN_PROGRESS"] } },
            status: { in: ["PENDING", "IN_PROGRESS"] },
          },
          _sum: { totalCents: true },
        }),
        // Orçamentos enviados aguardando a decisão do paciente
        this.prisma.treatmentPlan.aggregate({
          where: { clinicId, status: "SENT" },
          _sum: { totalCents: true },
        }),
      ]);
      finance = {
        revenueMonthCents: revenue._sum.totalCents ?? 0,
        approvedOpenCents: approved._sum.totalCents ?? 0,
        awaitingApprovalCents: planned._sum.totalCents ?? 0,
      };
    }

    return {
      todayCount,
      noShowCount,
      occupancyPercent,
      byStatus,
      weekCounts,
      pendingRequests,
      newPatientsMonth,
      noShowRate30d,
      topServicesMonth,
      birthdaysToday,
      finance,
    };
  }

  @Get("patient-home")
  @Roles("PATIENT")
  async patientHome(@CurrentUser() user: AuthUser) {
    const profile = await this.prisma.patientProfile.findUnique({ where: { userId: user.userId } });
    if (!profile) return { nextAppointment: null, recentDocuments: [], pendingBudgets: [] };
    const next = await this.prisma.appointment.findFirst({
      where: {
        clinicId: user.clinicId,
        patientProfileId: profile.id,
        deletedAt: null,
        // Inclui a solicitação pendente: para o paciente, é o próximo compromisso.
        status: { in: ["REQUESTED", "SCHEDULED", "CONFIRMED"] },
        startsAt: { gte: new Date() },
      },
      include: {
        professional: { include: { user: true } },
        service: true,
      },
      orderBy: { startsAt: "asc" },
    });
    const docs = await this.prisma.document.findMany({
      where: { clinicId: user.clinicId, patientProfileId: profile.id },
      orderBy: { createdAt: "desc" },
      take: 5,
    });
    const pendingBudgets = await this.prisma.treatmentPlan.findMany({
      where: { clinicId: user.clinicId, patientProfileId: profile.id, status: "SENT" },
      include: { professional: { include: { user: { select: { name: true } } } } },
      orderBy: { sentAt: "desc" },
      take: 5,
    });
    return {
      nextAppointment: next
        ? {
            id: next.id,
            startsAt: next.startsAt.toISOString(),
            status: next.status,
            professional: { name: next.professional.user.name },
            service: { name: next.service.name },
          }
        : null,
      recentDocuments: docs.map((d) => ({
        id: d.id,
        title: d.title,
        type: d.type,
        createdAt: d.createdAt.toISOString(),
      })),
      pendingBudgets: pendingBudgets.map((plan) => ({
        id: plan.id,
        totalCents: plan.totalCents,
        professionalName: plan.professional.user.name,
        sentAt: plan.sentAt?.toISOString() ?? plan.createdAt.toISOString(),
      })),
    };
  }
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}
function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Chave AAAA-MM-DD no fuso do servidor (evita deslocar o dia ao usar UTC). */
function localKey(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
