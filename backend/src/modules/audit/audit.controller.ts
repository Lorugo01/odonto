import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { identityAt, identityCharts } from "../patients/patient-identity";

const PAGE_SIZE = 50;

/** Trilha de auditoria da clínica, visível apenas ao administrador. */
@Controller("audit")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("CLINIC_ADMIN")
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query("entity") entity?: string,
    @Query("userId") userId?: string,
    @Query("before") before?: string,
  ) {
    const where: Prisma.AuditLogWhereInput = { clinicId: user.clinicId };
    if (entity) where.entity = entity;
    if (userId) where.userId = userId;
    const beforeDate = before ? new Date(before) : null;
    if (beforeDate && !Number.isNaN(beforeDate.getTime())) where.createdAt = { lt: beforeDate };

    const rows = await this.prisma.auditLog.findMany({
      where,
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE + 1,
    });
    const page = rows.slice(0, PAGE_SIZE);

    // Nome do paciente para entradas ligadas a ficha, consulta e plano.
    const patientIds = page.filter((r) => r.entity === "Patient" && r.entityId).map((r) => r.entityId!);
    const patients = patientIds.length
      ? await this.prisma.patientProfile.findMany({
          where: { id: { in: patientIds } },
          select: {
            id: true,
            phone: true,
            birthDate: true,
            user: { select: { name: true } },
            charts: identityCharts,
          },
        })
      : [];
    const patientName = new Map(patients.map((p) => [p.id, identityAt(p, user.clinicId).name]));

    const entities = await this.prisma.auditLog.findMany({
      where: { clinicId: user.clinicId },
      distinct: ["entity"],
      select: { entity: true },
    });

    return {
      items: page.map((r) => ({
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        subject: r.entity === "Patient" && r.entityId ? patientName.get(r.entityId) ?? null : null,
        user: r.user ? { id: r.user.id, name: r.user.name } : null,
      })),
      hasMore: rows.length > PAGE_SIZE,
      entities: entities.map((e) => e.entity).sort(),
    };
  }
}
