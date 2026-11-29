import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, TreatmentPlanItemStatus, TreatmentPlanStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { can, isPatientOnly, isStaff } from "../../common/utils/permissions.util";
import { loadClinicBranding, clinicSettingsDto } from "../clinic/clinic.util";
import { DOCUMENT_TEMPLATES, IssueContext } from "../documents/documents.templates";
import { resolveTreatment } from "../treatments/treatments.util";
import {
  CreateTreatmentPlanDto,
  DecideTreatmentPlanDto,
  MAX_ITEMS,
  PatchTreatmentPlanDto,
  PatchTreatmentPlanItemDto,
  TreatmentPlanItemInputDto,
} from "./dto/treatment-plans.dto";

const EDITABLE: TreatmentPlanStatus[] = ["DRAFT", "REJECTED"];
const VISIBLE_TO_PATIENT: TreatmentPlanStatus[] = [
  "SENT",
  "APPROVED",
  "REJECTED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
];
const EXECUTABLE: TreatmentPlanStatus[] = ["APPROVED", "IN_PROGRESS"];
const FDI = /^(1[1-8]|2[1-8]|3[1-8]|4[1-8]|5[1-5]|6[1-5]|7[1-5]|8[1-5])$/;

const includeRelations = {
  professional: { include: { user: { select: { name: true } } } },
  author: { select: { name: true } },
  patient: { include: { user: { select: { name: true } } } },
  items: { orderBy: { sortOrder: "asc" as const } },
} as const;

type PlanRow = Prisma.TreatmentPlanGetPayload<{ include: typeof includeRelations }>;

@Injectable()
export class TreatmentPlansService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, patientProfileId?: string) {
    const where: Prisma.TreatmentPlanWhereInput = { clinicId: user.clinicId };

    if (isPatientOnly(user)) {
      const profile = await this.ownProfile(user);
      where.patientProfileId = profile.id;
      where.status = { in: VISIBLE_TO_PATIENT };
    } else if (patientProfileId) {
      await this.assertPatientInClinic(user, patientProfileId);
      where.patientProfileId = patientProfileId;
    } else if (can(user, "DENTIST") && !can(user, "CLINIC_ADMIN", "RECEPTION")) {
      const pro = await this.ownProfessional(user);
      where.professionalId = pro.id;
    }

    const rows = await this.prisma.treatmentPlan.findMany({
      where,
      include: includeRelations,
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map((row) => this.map(row, user));
  }

  async get(user: AuthUser, id: string) {
    const row = await this.findInClinic(id);
    this.assertCanRead(user, row);
    return this.map(row, user);
  }

  async create(user: AuthUser, dto: CreateTreatmentPlanDto) {
    this.assertCanWrite(user);
    await this.assertPatientInClinic(user, dto.patientProfileId);
    const professional = await this.resolveProfessional(user, dto.professionalId);
    const items = await this.normalizeItems(user, professional.id, dto.items);

    const created = await this.prisma.treatmentPlan.create({
      data: {
        clinicId: user.clinicId,
        patientProfileId: dto.patientProfileId,
        professionalId: professional.id,
        authorUserId: user.userId,
        paymentPlan: dto.paymentPlan ?? "PARTICULAR",
        insuranceName: dto.insuranceName?.trim() || null,
        notes: dto.notes?.trim() || null,
        ...this.totals(items, dto.discountCents ?? 0),
        items: {
          create: items.map((item, index) => ({ ...item, sortOrder: index })),
        },
      },
      include: includeRelations,
    });
    await this.audit(user, "CREATE", created.id);
    return this.map(created, user);
  }

  async patch(user: AuthUser, id: string, dto: PatchTreatmentPlanDto) {
    this.assertCanWrite(user);
    const existing = await this.findInClinic(id);
    if (!EDITABLE.includes(existing.status)) {
      throw new BadRequestException("Só é possível editar orçamento em rascunho ou recusado");
    }

    const items = dto.items
      ? await this.normalizeItems(user, existing.professionalId, dto.items)
      : existing.items.map((item) => ({
          serviceId: item.serviceId,
          name: item.name,
          tooth: item.tooth,
          region: item.region,
          qty: item.qty,
          unitCents: item.unitCents,
          totalCents: item.totalCents,
        }));

    const discountCents = dto.discountCents ?? existing.discountCents;
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.treatmentPlanItem.deleteMany({ where: { treatmentPlanId: existing.id } });
      return tx.treatmentPlan.update({
        where: { id: existing.id },
        data: {
          paymentPlan: dto.paymentPlan ?? existing.paymentPlan,
          insuranceName:
            dto.insuranceName === undefined
              ? existing.insuranceName
              : dto.insuranceName?.trim() || null,
          notes: dto.notes === undefined ? existing.notes : dto.notes?.trim() || null,
          status: existing.status === "REJECTED" ? "DRAFT" : existing.status,
          decisionNote: existing.status === "REJECTED" ? null : existing.decisionNote,
          ...this.totals(items, discountCents),
          items: {
            create: items.map((item, index) => ({ ...item, sortOrder: index })),
          },
        },
        include: includeRelations,
      });
    });
    await this.audit(user, "UPDATE", updated.id);
    return this.map(updated, user);
  }

  async send(user: AuthUser, id: string) {
    this.assertCanWrite(user);
    const existing = await this.findInClinic(id);
    if (!EDITABLE.includes(existing.status)) {
      throw new BadRequestException("Este orçamento não pode ser enviado");
    }
    if (existing.items.length === 0) {
      throw new BadRequestException("Inclua pelo menos um procedimento antes de enviar");
    }

    const updated = await this.prisma.treatmentPlan.update({
      where: { id: existing.id },
      data: {
        status: "SENT",
        sentAt: new Date(),
        decidedAt: null,
        decisionNote: null,
        ...this.totals(
          existing.items.map((item) => ({
            qty: item.qty,
            unitCents: item.unitCents,
            totalCents: item.totalCents,
          })),
          existing.discountCents,
        ),
      },
      include: includeRelations,
    });
    await this.issueBudgetDocument(user, updated);
    await this.audit(user, "SEND", updated.id);
    return this.map(updated, user);
  }

  async decide(user: AuthUser, id: string, dto: DecideTreatmentPlanDto) {
    if (!isPatientOnly(user)) {
      throw new ForbiddenException("Somente o paciente pode aprovar ou recusar o orçamento");
    }
    const profile = await this.ownProfile(user);
    const existing = await this.findInClinic(id);
    if (existing.patientProfileId !== profile.id) throw new ForbiddenException();
    if (existing.status !== "SENT") {
      throw new BadRequestException("Este orçamento já foi decidido");
    }

    const updated = await this.prisma.treatmentPlan.update({
      where: { id: existing.id },
      data: {
        status: dto.decision,
        decidedAt: new Date(),
        decisionNote: dto.decision === "REJECTED" ? dto.note?.trim() || null : null,
      },
      include: includeRelations,
    });
    await this.audit(user, dto.decision, updated.id);
    return this.map(updated, user);
  }

  async start(user: AuthUser, id: string) {
    this.assertCanWrite(user);
    const existing = await this.findInClinic(id);
    if (existing.status !== "APPROVED") {
      throw new BadRequestException("O tratamento só inicia depois da aprovação do paciente");
    }
    return this.markStarted(user, existing.id);
  }

  async complete(user: AuthUser, id: string) {
    this.assertCanWrite(user);
    const existing = await this.findInClinic(id);
    if (existing.status !== "IN_PROGRESS") {
      throw new BadRequestException("Só é possível concluir um tratamento em andamento");
    }
    const updated = await this.prisma.treatmentPlan.update({
      where: { id: existing.id },
      data: { status: "COMPLETED", completedAt: new Date() },
      include: includeRelations,
    });
    await this.audit(user, "COMPLETE", updated.id);
    return this.map(updated, user);
  }

  async patchItem(user: AuthUser, planId: string, itemId: string, dto: PatchTreatmentPlanItemDto) {
    this.assertCanWrite(user);
    const existing = await this.findInClinic(planId);
    if (!EXECUTABLE.includes(existing.status)) {
      throw new BadRequestException("O item só muda depois que o tratamento inicia");
    }
    const item = existing.items.find((row) => row.id === itemId);
    if (!item) throw new NotFoundException("Item não encontrado");

    await this.prisma.treatmentPlanItem.update({
      where: { id: item.id },
      data: { status: dto.status },
    });
    if (existing.status === "APPROVED") {
      await this.markStarted(user, existing.id);
    }
    await this.audit(user, `ITEM_${dto.status}`, item.id);
    return this.get(user, existing.id);
  }

  /** Usado pela evolução: devolve um plano executável do paciente ou lança. */
  async requireExecutablePlan(
    user: AuthUser,
    patientProfileId: string,
    treatmentPlanId?: string,
    treatmentPlanItemId?: string,
  ) {
    const plan = treatmentPlanId
      ? await this.findInClinic(treatmentPlanId)
      : await this.prisma.treatmentPlan.findFirst({
          where: {
            clinicId: user.clinicId,
            patientProfileId,
            status: { in: EXECUTABLE },
          },
          include: includeRelations,
          orderBy: { updatedAt: "desc" },
        });
    if (!plan || plan.patientProfileId !== patientProfileId) {
      throw new BadRequestException(
        "Registre e obtenha a aprovação de um orçamento antes de lançar evolução",
      );
    }
    if (!EXECUTABLE.includes(plan.status)) {
      throw new BadRequestException("A evolução só é permitida após a aprovação do orçamento");
    }

    let itemId = treatmentPlanItemId ?? null;
    if (itemId) {
      const item = plan.items.find((row) => row.id === itemId);
      if (!item) throw new BadRequestException("Item inválido para este tratamento");
      if (item.status === "CANCELLED") {
        throw new BadRequestException("Este procedimento foi cancelado");
      }
    }

    if (plan.status === "APPROVED") {
      await this.prisma.treatmentPlan.update({
        where: { id: plan.id },
        data: { status: "IN_PROGRESS", startedAt: new Date() },
      });
    }
    return { planId: plan.id, itemId };
  }

  /** Confirma que o item pertence a um plano já aceito do mesmo paciente. */
  async assertLinkableItem(user: AuthUser, patientProfileId: string, itemId: string) {
    const item = await this.prisma.treatmentPlanItem.findFirst({
      where: { id: itemId },
      include: { plan: { select: { clinicId: true, patientProfileId: true, status: true } } },
    });
    if (
      !item ||
      item.plan.clinicId !== user.clinicId ||
      item.plan.patientProfileId !== patientProfileId
    ) {
      throw new BadRequestException("Item de tratamento inválido");
    }
    if (!EXECUTABLE.includes(item.plan.status)) {
      throw new BadRequestException("A consulta só pode ligar a um tratamento já aprovado");
    }
    return item;
  }

  private async markStarted(user: AuthUser, id: string) {
    const updated = await this.prisma.treatmentPlan.update({
      where: { id },
      data: { status: "IN_PROGRESS", startedAt: new Date() },
      include: includeRelations,
    });
    await this.audit(user, "START", updated.id);
    return this.map(updated, user);
  }

  private async normalizeItems(
    user: AuthUser,
    professionalId: string,
    items: TreatmentPlanItemInputDto[],
  ) {
    if (items.length > MAX_ITEMS) {
      throw new BadRequestException(`Limite de ${MAX_ITEMS} procedimentos por orçamento`);
    }

    const resolved = [];
    for (const raw of items) {
      const tooth = raw.tooth?.trim() || null;
      const region = raw.region?.trim() || null;
      if (tooth && !FDI.test(tooth)) {
        throw new BadRequestException(`Dente ${tooth} inválido (use numeração FDI)`);
      }
      if (!tooth && !region) {
        throw new BadRequestException("Informe o dente ou a região de cada procedimento");
      }

      let name = raw.name?.trim() || "";
      let unitCents = raw.unitCents;
      let serviceId = raw.serviceId || null;

      if (serviceId) {
        const service = await this.prisma.service.findFirst({
          where: { id: serviceId, clinicId: user.clinicId },
        });
        if (!service) throw new BadRequestException("Tratamento do catálogo não encontrado");
        const override = await this.prisma.professionalService.findUnique({
          where: { professionalId_serviceId: { professionalId, serviceId: service.id } },
        });
        const offer = resolveTreatment(service, override);
        name = name || offer.name;
        if (unitCents == null) unitCents = offer.priceCents;
      }

      if (!name) throw new BadRequestException("Informe o nome do procedimento");
      if (unitCents == null) throw new BadRequestException("Informe o valor do procedimento");

      const qty = raw.qty ?? 1;
      resolved.push({
        serviceId,
        name,
        tooth,
        region: tooth ? null : region,
        qty,
        unitCents,
        totalCents: qty * unitCents,
      });
    }
    return resolved;
  }

  private totals(items: Array<{ totalCents: number }>, discountCents: number) {
    const subtotalCents = items.reduce((sum, item) => sum + item.totalCents, 0);
    const safeDiscount = Math.min(Math.max(discountCents, 0), subtotalCents);
    return {
      subtotalCents,
      discountCents: safeDiscount,
      totalCents: subtotalCents - safeDiscount,
    };
  }

  private async issueBudgetDocument(user: AuthUser, plan: PlanRow) {
    const template = DOCUMENT_TEMPLATES.ORCAMENTO;
    const [branding, professional] = await Promise.all([
      this.loadLetterhead(user.clinicId),
      this.prisma.professional.findUnique({
        where: { id: plan.professionalId },
        select: { cro: true },
      }),
    ]);
    const ctx: IssueContext = {
      patientName: plan.patient.user.name,
      patientBirthDate: null,
      clinicName: branding.name,
      authorName: plan.author.name,
      authorCro: professional?.cro ?? null,
      timezone: branding.timezone,
    };
    const fields = {
      paymentPlan: plan.paymentPlan,
      insuranceName: plan.insuranceName,
      notes: plan.notes,
      discountCents: plan.discountCents,
      items: plan.items.map((item) => ({
        name: item.name,
        tooth: item.tooth,
        region: item.region,
        qty: item.qty,
        unitCents: item.unitCents,
        totalCents: item.totalCents,
      })),
    };
    const title = template.title(fields, ctx);
    const content = template.render(fields, ctx);
    await this.prisma.document.create({
      data: {
        clinicId: user.clinicId,
        patientProfileId: plan.patientProfileId,
        authorUserId: user.userId,
        title,
        type: "ORCAMENTO",
        content,
        data: {
          fields,
          treatmentPlanId: plan.id,
          letterhead: {
            clinicName: branding.name,
            authorName: ctx.authorName,
            authorCro: ctx.authorCro,
            patientName: ctx.patientName,
          },
        } as Prisma.InputJsonValue,
      },
    });
  }

  private async loadLetterhead(clinicId: string) {
    try {
      const row = await loadClinicBranding(this.prisma, { id: clinicId });
      if (row) return row;
    } catch {
      /* ignore */
    }
    const clinic = await this.prisma.clinic.findUniqueOrThrow({ where: { id: clinicId } });
    return clinicSettingsDto(clinic);
  }

  private async findInClinic(id: string) {
    const row = await this.prisma.treatmentPlan.findFirst({
      where: { id },
      include: includeRelations,
    });
    if (!row) throw new NotFoundException("Orçamento não encontrado");
    return row;
  }

  private assertCanRead(user: AuthUser, row: PlanRow) {
    if (row.clinicId !== user.clinicId) throw new NotFoundException("Orçamento não encontrado");
    if (isPatientOnly(user)) {
      if (!VISIBLE_TO_PATIENT.includes(row.status)) {
        throw new NotFoundException("Orçamento não encontrado");
      }
      return;
    }
    if (!isStaff(user)) throw new ForbiddenException();
  }

  private assertCanWrite(user: AuthUser) {
    if (!can(user, "CLINIC_ADMIN", "DENTIST")) {
      throw new ForbiddenException("Somente o dentista ou o administrador monta o orçamento");
    }
  }

  private async assertPatientInClinic(user: AuthUser, patientProfileId: string) {
    const link = await this.prisma.clinicPatient.findUnique({
      where: {
        clinicId_patientProfileId: { clinicId: user.clinicId, patientProfileId },
      },
      select: { deletedAt: true },
    });
    if (!link || link.deletedAt) throw new NotFoundException("Paciente não encontrado");
  }

  private async ownProfile(user: AuthUser) {
    const profile = await this.prisma.patientProfile.findUnique({
      where: { userId: user.userId },
    });
    if (!profile) throw new ForbiddenException();
    return profile;
  }

  private async ownProfessional(user: AuthUser) {
    const professional = await this.prisma.professional.findUnique({
      where: { clinicId_userId: { clinicId: user.clinicId, userId: user.userId } },
    });
    if (!professional) throw new ForbiddenException("Cadastro profissional não encontrado");
    return professional;
  }

  private async resolveProfessional(user: AuthUser, professionalId?: string) {
    if (professionalId) {
      const target = await this.prisma.professional.findFirst({
        where: { id: professionalId, clinicId: user.clinicId },
      });
      if (!target) throw new NotFoundException("Profissional não encontrado");
      if (!can(user, "CLINIC_ADMIN") && target.userId !== user.userId) {
        throw new ForbiddenException("Você só pode montar orçamento como o seu próprio profissional");
      }
      return target;
    }
    return this.ownProfessional(user);
  }

  private audit(user: AuthUser, action: string, entityId: string) {
    return this.prisma.auditLog.create({
      data: {
        clinicId: user.clinicId,
        userId: user.userId,
        action,
        entity: "TreatmentPlan",
        entityId,
      },
    });
  }

  private map(row: PlanRow, user: AuthUser) {
    const canWrite = can(user, "CLINIC_ADMIN", "DENTIST");
    return {
      id: row.id,
      patientProfileId: row.patientProfileId,
      patientName: row.patient.user.name,
      professional: { id: row.professionalId, name: row.professional.user.name },
      authorName: row.author.name,
      paymentPlan: row.paymentPlan,
      insuranceName: row.insuranceName,
      notes: row.notes,
      subtotalCents: row.subtotalCents,
      discountCents: row.discountCents,
      totalCents: row.totalCents,
      status: row.status,
      sentAt: row.sentAt?.toISOString() ?? null,
      decidedAt: row.decidedAt?.toISOString() ?? null,
      startedAt: row.startedAt?.toISOString() ?? null,
      completedAt: row.completedAt?.toISOString() ?? null,
      decisionNote: row.decisionNote,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      items: row.items.map((item) => ({
        id: item.id,
        serviceId: item.serviceId,
        name: item.name,
        tooth: item.tooth,
        region: item.region,
        qty: item.qty,
        unitCents: item.unitCents,
        totalCents: item.totalCents,
        status: item.status,
      })),
      canEdit: canWrite && EDITABLE.includes(row.status),
      canSend: canWrite && EDITABLE.includes(row.status) && row.items.length > 0,
      canStart: canWrite && row.status === "APPROVED",
      canComplete: canWrite && row.status === "IN_PROGRESS",
      canDecide: isPatientOnly(user) && row.status === "SENT",
    };
  }
}
