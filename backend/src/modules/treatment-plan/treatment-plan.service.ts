import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, TreatmentPlanItem, TreatmentPlanItemStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { can } from "../../common/utils/permissions.util";
import { resolveTreatment } from "../treatments/treatments.util";
import { isValidTooth, normalizeSurfaces } from "../patients/odontogram.sanitizer";
import { CreatePlanItemDto, UpdatePlanItemDto } from "./dto/treatment-plan.dto";

/** Etapas permitidas. Realizado pode voltar a aprovado para corrigir lançamento. */
const TRANSITIONS: Record<TreatmentPlanItemStatus, TreatmentPlanItemStatus[]> = {
  PLANNED: ["APPROVED", "DONE", "CANCELLED"],
  APPROVED: ["PLANNED", "DONE", "CANCELLED"],
  DONE: ["APPROVED"],
  CANCELLED: ["PLANNED"],
};

const include = {
  service: { select: { name: true } },
  createdBy: { select: { name: true } },
} as const;

type ItemRow = TreatmentPlanItem & {
  service: { name: string } | null;
  createdBy: { name: string } | null;
};

@Injectable()
export class TreatmentPlanService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, patientId: string) {
    await this.assertPatient(user, patientId);
    const rows = await this.prisma.treatmentPlanItem.findMany({
      where: { clinicId: user.clinicId, patientProfileId: patientId },
      include,
      orderBy: [{ createdAt: "asc" }],
    });
    const sum = (status: TreatmentPlanItemStatus[]) =>
      rows.filter((r) => status.includes(r.status)).reduce((acc, r) => acc + r.priceCents, 0);
    return {
      items: rows.map(mapItem),
      totals: {
        /** Tudo que não foi cancelado. */
        budgetCents: sum(["PLANNED", "APPROVED", "DONE"]),
        plannedCents: sum(["PLANNED"]),
        approvedCents: sum(["APPROVED", "DONE"]),
        doneCents: sum(["DONE"]),
      },
    };
  }

  async create(user: AuthUser, patientId: string, dto: CreatePlanItemDto) {
    await this.assertPatient(user, patientId);
    const tooth = this.parseTooth(dto.tooth);

    let description = dto.description?.trim() ?? "";
    let priceCents = dto.priceCents;
    let serviceId: string | null = null;

    if (dto.serviceId) {
      const service = await this.prisma.service.findFirst({
        where: { id: dto.serviceId, clinicId: user.clinicId },
      });
      if (!service) throw new NotFoundException("Tratamento não encontrado no catálogo");
      serviceId = service.id;
      if (!description) description = service.name;
      if (priceCents === undefined) {
        // Dentista com preço próprio para o tratamento: usa o dele.
        const pro = await this.prisma.professional.findUnique({
          where: { clinicId_userId: { clinicId: user.clinicId, userId: user.userId } },
          select: { id: true },
        });
        const override = pro
          ? await this.prisma.professionalService.findUnique({
              where: { professionalId_serviceId: { professionalId: pro.id, serviceId: service.id } },
            })
          : null;
        priceCents = resolveTreatment(service, override).priceCents;
      }
    }
    if (!description) throw new BadRequestException("Informe o tratamento ou uma descrição");

    const created = await this.prisma.treatmentPlanItem.create({
      data: {
        clinicId: user.clinicId,
        patientProfileId: patientId,
        serviceId,
        description,
        tooth,
        surfaces: normalizeSurfaces(tooth, dto.surfaces),
        priceCents: priceCents ?? 0,
        createdById: user.userId,
      },
      include,
    });
    await this.audit(user, "CREATE", created.id);
    return mapItem(created);
  }

  async update(user: AuthUser, patientId: string, itemId: string, dto: UpdatePlanItemDto) {
    const item = await this.findItem(user, patientId, itemId);
    const clinical = can(user, "CLINIC_ADMIN", "DENTIST");

    const editsContent =
      dto.description !== undefined ||
      dto.tooth !== undefined ||
      dto.surfaces !== undefined ||
      dto.priceCents !== undefined;
    if (editsContent && !clinical) {
      throw new ForbiddenException("Só o dentista ou o administrador alteram o plano");
    }
    if (editsContent && item.status === "DONE") {
      throw new BadRequestException("Procedimento realizado não pode ser alterado");
    }

    const data: Prisma.TreatmentPlanItemUpdateInput = {};
    if (dto.description !== undefined) {
      const description = dto.description.trim();
      if (!description) throw new BadRequestException("Descrição obrigatória");
      data.description = description;
    }
    const tooth = dto.tooth !== undefined ? this.parseTooth(dto.tooth) : item.tooth;
    if (dto.tooth !== undefined) data.tooth = tooth;
    if (dto.surfaces !== undefined || dto.tooth !== undefined) {
      data.surfaces = normalizeSurfaces(tooth, dto.surfaces ?? item.surfaces);
    }
    if (dto.priceCents !== undefined) data.priceCents = dto.priceCents;

    if (dto.status && dto.status !== item.status) {
      if (!TRANSITIONS[item.status].includes(dto.status)) {
        throw new BadRequestException("Mudança de etapa não permitida");
      }
      // A recepção registra a aprovação do orçamento; procedimento é ato clínico.
      if (!clinical && dto.status !== "APPROVED" && dto.status !== "CANCELLED") {
        throw new ForbiddenException("Só o dentista ou o administrador registram o procedimento");
      }
      data.status = dto.status;
      if (dto.status === "APPROVED" && !item.approvedAt) data.approvedAt = new Date();
      if (dto.status === "DONE") {
        data.doneAt = new Date();
        if (!item.approvedAt) data.approvedAt = new Date();
      } else {
        data.doneAt = null;
      }
      if (dto.status === "PLANNED") data.approvedAt = null;
    }

    const updated = await this.prisma.treatmentPlanItem.update({
      where: { id: item.id },
      data,
      include,
    });
    await this.audit(user, dto.status ? `STATUS_${dto.status}` : "UPDATE", item.id);
    return mapItem(updated);
  }

  async remove(user: AuthUser, patientId: string, itemId: string) {
    const item = await this.findItem(user, patientId, itemId);
    if (item.status === "DONE") {
      throw new BadRequestException("Procedimento realizado não pode ser excluído");
    }
    await this.prisma.treatmentPlanItem.delete({ where: { id: item.id } });
    await this.audit(user, "DELETE", item.id);
    return { ok: true };
  }

  private parseTooth(value: number | null | undefined): number | null {
    if (value === undefined || value === null) return null;
    if (!isValidTooth(value)) throw new BadRequestException("Dente inválido (use a numeração FDI)");
    return value;
  }

  private async findItem(user: AuthUser, patientId: string, itemId: string) {
    await this.assertPatient(user, patientId);
    const item = await this.prisma.treatmentPlanItem.findFirst({
      where: { id: itemId, clinicId: user.clinicId, patientProfileId: patientId },
    });
    if (!item) throw new NotFoundException("Item do plano não encontrado");
    return item;
  }

  private async assertPatient(user: AuthUser, patientId: string) {
    const link = await this.prisma.clinicPatient.findUnique({
      where: { clinicId_patientProfileId: { clinicId: user.clinicId, patientProfileId: patientId } },
    });
    if (!link || link.deletedAt) throw new NotFoundException("Paciente não encontrado");
  }

  private audit(user: AuthUser, action: string, entityId: string) {
    return this.prisma.auditLog.create({
      data: {
        clinicId: user.clinicId,
        userId: user.userId,
        action,
        entity: "TreatmentPlanItem",
        entityId,
      },
    });
  }
}

function mapItem(row: ItemRow) {
  return {
    id: row.id,
    serviceId: row.serviceId,
    serviceName: row.service?.name ?? null,
    description: row.description,
    tooth: row.tooth,
    surfaces: row.surfaces,
    priceCents: row.priceCents,
    status: row.status,
    createdBy: row.createdBy?.name ?? null,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    doneAt: row.doneAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
