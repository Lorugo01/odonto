import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AppointmentStatus, Prisma } from "@prisma/client";
import { IsISO8601, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { can } from "../../common/utils/permissions.util";
import { identityAt, identityCharts } from "../patients/patient-identity";

const ACTIVE: AppointmentStatus[] = ["REQUESTED", "SCHEDULED", "CONFIRMED"];
const MAX_DAYS = 90;

export class CreateScheduleBlockDto {
  /** Vazio = clínica toda (feriado, recesso). */
  @IsOptional()
  @IsString()
  professionalId?: string;

  @IsISO8601()
  startsAt!: string;

  @IsISO8601()
  endsAt!: string;

  @IsString()
  @MinLength(2, { message: "Informe o motivo" })
  @MaxLength(80)
  reason!: string;
}

/** Bloqueios que alcançam um dentista: os dele e os da clínica toda. */
export function blocksFor(clinicId: string, professionalId: string, startsAt: Date, endsAt: Date) {
  return {
    clinicId,
    OR: [{ professionalId }, { professionalId: null }],
    startsAt: { lt: endsAt },
    endsAt: { gt: startsAt },
  } satisfies Prisma.ScheduleBlockWhereInput;
}

@Injectable()
export class ScheduleBlocksService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, from: string, to: string) {
    const start = new Date(from);
    const end = new Date(to);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new BadRequestException("Período inválido");
    }
    const rows = await this.prisma.scheduleBlock.findMany({
      where: { clinicId: user.clinicId, startsAt: { lt: end }, endsAt: { gt: start } },
      include: { professional: { include: { user: { select: { name: true } } } } },
      orderBy: { startsAt: "asc" },
    });
    return rows.map(map);
  }

  async create(user: AuthUser, dto: CreateScheduleBlockDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (endsAt <= startsAt) throw new BadRequestException("O fim precisa ser depois do início");
    if (endsAt.getTime() - startsAt.getTime() > MAX_DAYS * 86_400_000) {
      throw new BadRequestException(`Bloqueie no máximo ${MAX_DAYS} dias por vez`);
    }

    const own = await this.ownProfessionalId(user);
    const managesAll = can(user, "CLINIC_ADMIN", "RECEPTION");
    if (!managesAll) {
      // Dentista bloqueia só a própria agenda.
      if (!own || (dto.professionalId && dto.professionalId !== own)) {
        throw new ForbiddenException("Você só pode bloquear a sua agenda");
      }
      dto.professionalId = own;
    }
    if (dto.professionalId) {
      const pro = await this.prisma.professional.findFirst({
        where: { id: dto.professionalId, clinicId: user.clinicId },
        select: { id: true },
      });
      if (!pro) throw new BadRequestException("Profissional inválido");
    }

    const created = await this.prisma.scheduleBlock.create({
      data: {
        clinicId: user.clinicId,
        professionalId: dto.professionalId || null,
        startsAt,
        endsAt,
        reason: dto.reason.trim(),
        createdByUserId: user.userId,
      },
      include: { professional: { include: { user: { select: { name: true } } } } },
    });

    // Consultas já marcadas no período continuam valendo: a tela avisa para remarcar.
    const conflicts = await this.prisma.appointment.findMany({
      where: {
        clinicId: user.clinicId,
        deletedAt: null,
        status: { in: ACTIVE },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        ...(created.professionalId ? { professionalId: created.professionalId } : {}),
      },
      include: { patient: { include: { user: { select: { name: true } }, charts: identityCharts } } },
      orderBy: { startsAt: "asc" },
    });
    await this.audit(user, "CREATE", created.id);
    return {
      block: map(created),
      conflicts: conflicts.map((a) => ({
        id: a.id,
        startsAt: a.startsAt.toISOString(),
        patientName: identityAt(a.patient, a.clinicId).name,
      })),
    };
  }

  async remove(user: AuthUser, id: string) {
    const row = await this.prisma.scheduleBlock.findFirst({ where: { id, clinicId: user.clinicId } });
    if (!row) throw new NotFoundException("Bloqueio não encontrado");
    if (!can(user, "CLINIC_ADMIN", "RECEPTION")) {
      const own = await this.ownProfessionalId(user);
      if (!own || row.professionalId !== own) throw new ForbiddenException();
    }
    await this.prisma.scheduleBlock.delete({ where: { id } });
    await this.audit(user, "DELETE", id);
    return { ok: true };
  }

  private async ownProfessionalId(user: AuthUser) {
    const pro = await this.prisma.professional.findUnique({
      where: { clinicId_userId: { clinicId: user.clinicId, userId: user.userId } },
      select: { id: true },
    });
    return pro?.id ?? null;
  }

  private audit(user: AuthUser, action: string, entityId: string) {
    return this.prisma.auditLog.create({
      data: { clinicId: user.clinicId, userId: user.userId, action, entity: "ScheduleBlock", entityId },
    });
  }
}

function map(row: {
  id: string;
  professionalId: string | null;
  startsAt: Date;
  endsAt: Date;
  reason: string;
  professional: { user: { name: string } } | null;
}) {
  return {
    id: row.id,
    professionalId: row.professionalId,
    professionalName: row.professional?.user.name ?? null,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    reason: row.reason,
  };
}
