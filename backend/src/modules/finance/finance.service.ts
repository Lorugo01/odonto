import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PaymentMethod, Prisma, TreatmentPlanStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { can } from "../../common/utils/permissions.util";
import {
  addMonths,
  endOfDay,
  localDateKey,
  parseLocalDate,
  startOfDay,
} from "../../common/utils/date.util";
import {
  CreateReceivableDto,
  ListReceivablesDto,
  PayReceivableDto,
  UpdateReceivableDto,
} from "./dto/finance.dto";
import { identityAt, identityCharts } from "../patients/patient-identity";

/** Orçamentos que já geram cobrança. */
const BILLABLE: TreatmentPlanStatus[] = ["APPROVED", "IN_PROGRESS", "COMPLETED"];

const include = {
  patient: { include: { user: { select: { name: true } }, charts: identityCharts } },
  receivedBy: { select: { name: true } },
} as const;

type Row = Prisma.ReceivableGetPayload<{ include: typeof include }>;

/** Divide o total em parcelas inteiras; os centavos que sobram vão na primeira. */
export function splitInstallments(totalCents: number, count: number): number[] {
  const base = Math.floor(totalCents / count);
  const rest = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => (i === 0 ? base + rest : base));
}

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, q: ListReceivablesDto) {
    const where: Prisma.ReceivableWhereInput = { clinicId: user.clinicId };
    if (q.patientProfileId) where.patientProfileId = q.patientProfileId;
    const due: Prisma.DateTimeFilter = {};
    if (q.status === "OVERDUE") {
      where.status = "PENDING";
      due.lt = startOfDay(new Date());
    } else if (q.status) {
      where.status = q.status;
    }
    const range: Prisma.DateTimeFilter = {};
    if (q.from) range.gte = parseLocalDate(q.from);
    if (q.to) range.lte = endOfDay(parseLocalDate(q.to));
    // Recebidos filtram pela data do pagamento; o resto, pelo vencimento.
    if (q.status === "PAID") {
      if (q.from || q.to) where.paidAt = range;
    } else {
      Object.assign(due, range);
    }
    if (Object.keys(due).length) where.dueDate = due;

    const rows = await this.prisma.receivable.findMany({
      where,
      include,
      orderBy:
        q.status === "PAID" ? { paidAt: "desc" } : [{ dueDate: "asc" }, { installment: "asc" }],
      take: 500,
    });
    return rows.map(map);
  }

  /** Situação financeira de um paciente: parcelas e orçamentos aprovados. */
  async patientSummary(user: AuthUser, patientProfileId: string) {
    await this.assertPatient(user, patientProfileId);
    const [rows, plans] = await Promise.all([
      this.prisma.receivable.findMany({
        where: { clinicId: user.clinicId, patientProfileId },
        include,
        orderBy: [{ dueDate: "asc" }, { installment: "asc" }],
      }),
      this.prisma.treatmentPlan.findMany({
        where: { clinicId: user.clinicId, patientProfileId, status: { in: BILLABLE } },
        include: {
          professional: { include: { user: { select: { name: true } } } },
          items: { select: { name: true }, orderBy: { sortOrder: "asc" }, take: 3 },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const today = startOfDay(new Date());
    const live = rows.filter((r) => r.status !== "CANCELLED");
    const totals = {
      paidCents: sum(live.filter((r) => r.status === "PAID")),
      openCents: sum(live.filter((r) => r.status === "PENDING")),
      overdueCents: sum(live.filter((r) => r.status === "PENDING" && r.dueDate < today)),
      toLaunchCents: 0,
    };

    const planRows = plans.map((p) => {
      const launched = sum(live.filter((r) => r.treatmentPlanId === p.id));
      const paid = sum(live.filter((r) => r.treatmentPlanId === p.id && r.status === "PAID"));
      const toLaunch = Math.max(0, p.totalCents - launched);
      totals.toLaunchCents += toLaunch;
      return {
        id: p.id,
        status: p.status,
        label: planLabel(p.items.map((i) => i.name)),
        professionalName: p.professional.user.name,
        decidedAt: p.decidedAt?.toISOString() ?? null,
        totalCents: p.totalCents,
        launchedCents: launched,
        paidCents: paid,
        toLaunchCents: toLaunch,
      };
    });

    return { totals, plans: planRows, receivables: rows.map(map) };
  }

  async create(user: AuthUser, dto: CreateReceivableDto) {
    await this.assertPatient(user, dto.patientProfileId);

    if (dto.treatmentPlanId) {
      const plan = await this.prisma.treatmentPlan.findFirst({
        where: { id: dto.treatmentPlanId, clinicId: user.clinicId },
      });
      if (!plan || plan.patientProfileId !== dto.patientProfileId) {
        throw new BadRequestException("Orçamento inválido");
      }
      if (!BILLABLE.includes(plan.status)) {
        throw new BadRequestException("Só é possível cobrar um orçamento aprovado");
      }
      const remaining = plan.totalCents - (await this.launchedFor(plan.id));
      if (dto.totalCents > remaining) {
        throw new BadRequestException(
          `O valor passa do saldo do orçamento (faltam ${brl(Math.max(0, remaining))})`,
        );
      }
    }

    const first = parseLocalDate(dto.firstDueDate, "Vencimento");
    const parts = splitInstallments(dto.totalCents, dto.installments);
    const now = new Date();
    const description = dto.description.trim();

    const created = await this.prisma.$transaction(
      parts.map((amountCents, i) => {
        const paidNow = i === 0 && dto.payFirstWith;
        return this.prisma.receivable.create({
          data: {
            clinicId: user.clinicId,
            patientProfileId: dto.patientProfileId,
            treatmentPlanId: dto.treatmentPlanId ?? null,
            description,
            installment: i + 1,
            installments: dto.installments,
            amountCents,
            dueDate: addMonths(first, i),
            status: paidNow ? "PAID" : "PENDING",
            paidAt: paidNow ? now : null,
            method: paidNow ? dto.payFirstWith : null,
            receivedByUserId: paidNow ? user.userId : null,
            createdByUserId: user.userId,
            notes: dto.notes?.trim() || null,
          },
          include,
        });
      }),
    );
    await this.audit(user, "CREATE", created[0].id);
    if (dto.payFirstWith) await this.audit(user, "PAY", created[0].id);
    return created.map(map);
  }

  async pay(user: AuthUser, id: string, dto: PayReceivableDto) {
    const row = await this.find(user, id);
    if (row.status !== "PENDING") throw new BadRequestException("Esta parcela não está em aberto");
    let paidAt = new Date();
    if (dto.paidOn && dto.paidOn !== localDateKey(paidAt)) {
      paidAt = parseLocalDate(dto.paidOn);
      paidAt.setHours(12);
      if (paidAt.getTime() > Date.now()) {
        throw new BadRequestException("A data do pagamento não pode ser futura");
      }
    }
    const updated = await this.prisma.receivable.update({
      where: { id },
      data: {
        status: "PAID",
        paidAt,
        method: dto.method,
        receivedByUserId: user.userId,
        notes: dto.notes?.trim() || row.notes,
      },
      include,
    });
    await this.audit(user, "PAY", id);
    return map(updated);
  }

  /** Desfaz um recebimento lançado por engano. Só o administrador. */
  async reopen(user: AuthUser, id: string) {
    if (!can(user, "CLINIC_ADMIN")) {
      throw new ForbiddenException("Só o administrador pode estornar um recebimento");
    }
    const row = await this.find(user, id);
    if (row.status !== "PAID") throw new BadRequestException("Esta parcela não foi paga");
    const updated = await this.prisma.receivable.update({
      where: { id },
      data: { status: "PENDING", paidAt: null, method: null, receivedByUserId: null },
      include,
    });
    await this.audit(user, "REOPEN", id);
    return map(updated);
  }

  async update(user: AuthUser, id: string, dto: UpdateReceivableDto) {
    const row = await this.find(user, id);
    if (row.status !== "PENDING") {
      throw new BadRequestException("Só parcelas em aberto podem ser alteradas");
    }
    if (dto.amountCents != null && row.treatmentPlanId && dto.amountCents > row.amountCents) {
      const plan = await this.prisma.treatmentPlan.findUniqueOrThrow({
        where: { id: row.treatmentPlanId },
      });
      const after = (await this.launchedFor(plan.id)) - row.amountCents + dto.amountCents;
      if (after > plan.totalCents) {
        throw new BadRequestException("O valor passa do total do orçamento");
      }
    }
    const updated = await this.prisma.receivable.update({
      where: { id },
      data: {
        amountCents: dto.amountCents ?? undefined,
        dueDate: dto.dueDate ? parseLocalDate(dto.dueDate, "Vencimento") : undefined,
        notes: dto.notes !== undefined ? dto.notes.trim() || null : undefined,
      },
      include,
    });
    await this.audit(user, "UPDATE", id);
    return map(updated);
  }

  async cancel(user: AuthUser, id: string) {
    const row = await this.find(user, id);
    if (row.status !== "PENDING") {
      throw new BadRequestException("Só parcelas em aberto podem ser canceladas");
    }
    const updated = await this.prisma.receivable.update({
      where: { id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
      include,
    });
    await this.audit(user, "CANCEL", id);
    return map(updated);
  }

  /** Caixa do dia: o que entrou, por forma de pagamento, e o que vence no dia. */
  async cash(user: AuthUser, date?: string) {
    const day = date ? parseLocalDate(date) : startOfDay(new Date());
    const [paid, dueToday, overdue] = await Promise.all([
      this.prisma.receivable.findMany({
        where: { clinicId: user.clinicId, status: "PAID", paidAt: { gte: day, lte: endOfDay(day) } },
        include,
        orderBy: { paidAt: "asc" },
      }),
      this.prisma.receivable.findMany({
        where: {
          clinicId: user.clinicId,
          status: "PENDING",
          dueDate: { gte: day, lte: endOfDay(day) },
        },
        include,
        orderBy: { dueDate: "asc" },
      }),
      this.prisma.receivable.aggregate({
        where: {
          clinicId: user.clinicId,
          status: "PENDING",
          dueDate: { lt: startOfDay(new Date()) },
        },
        _sum: { amountCents: true },
        _count: { _all: true },
      }),
    ]);
    const byMethod = Object.values(PaymentMethod)
      .map((method) => {
        const rows = paid.filter((r) => r.method === method);
        return { method, count: rows.length, totalCents: sum(rows) };
      })
      .filter((m) => m.count > 0);
    return {
      date: localDateKey(day),
      totalCents: sum(paid),
      byMethod,
      received: paid.map(map),
      dueToday: dueToday.map(map),
      overdue: { count: overdue._count._all, totalCents: overdue._sum.amountCents ?? 0 },
    };
  }

  private async launchedFor(treatmentPlanId: string) {
    const agg = await this.prisma.receivable.aggregate({
      where: { treatmentPlanId, status: { not: "CANCELLED" } },
      _sum: { amountCents: true },
    });
    return agg._sum.amountCents ?? 0;
  }

  private async find(user: AuthUser, id: string) {
    const row = await this.prisma.receivable.findFirst({ where: { id, clinicId: user.clinicId } });
    if (!row) throw new NotFoundException("Parcela não encontrada");
    return row;
  }

  private async assertPatient(user: AuthUser, patientProfileId: string) {
    const link = await this.prisma.clinicPatient.findUnique({
      where: { clinicId_patientProfileId: { clinicId: user.clinicId, patientProfileId } },
    });
    if (!link || link.deletedAt) throw new NotFoundException("Paciente não encontrado");
  }

  private audit(user: AuthUser, action: string, entityId: string) {
    return this.prisma.auditLog.create({
      data: { clinicId: user.clinicId, userId: user.userId, action, entity: "Receivable", entityId },
    });
  }
}

function sum(rows: Array<{ amountCents: number }>) {
  return rows.reduce((acc, r) => acc + r.amountCents, 0);
}

function brl(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function planLabel(names: string[]) {
  if (!names.length) return "Orçamento";
  return names.length > 2 ? `${names.slice(0, 2).join(", ")} e outros` : names.join(", ");
}

function map(r: Row) {
  const today = startOfDay(new Date());
  return {
    id: r.id,
    patient: { id: r.patientProfileId, name: identityAt(r.patient, r.clinicId).name },
    treatmentPlanId: r.treatmentPlanId,
    description: r.description,
    installment: r.installment,
    installments: r.installments,
    amountCents: r.amountCents,
    dueDate: localDateKey(r.dueDate),
    status: r.status,
    overdue: r.status === "PENDING" && r.dueDate < today,
    paidAt: r.paidAt?.toISOString() ?? null,
    method: r.method,
    receivedBy: r.receivedBy?.name ?? null,
    notes: r.notes,
  };
}
