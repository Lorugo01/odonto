import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { AppointmentStatus, ClinicPatientStatus, PatientChart, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { can, isPatientOnly } from "../../common/utils/permissions.util";
import { normalizeCpf } from "../../common/utils/cpf.util";
import { CreatePatientDto, UpdatePatientChartDto } from "./dto/patients.dto";
import { countOdontogramFindings, sanitizeOdontogram } from "./odontogram.sanitizer";

/** Campos da ficha que só o dentista ou o administrador alteram. */
const CLINICAL_CHART_FIELDS = [
  "allergyAntibiotic",
  "allergyAnesthetic",
  "allergyDetails",
  "medSensitivity",
  "medSensitivityDetails",
  "highBloodPressure",
  "highBloodPressureDetails",
  "takingMedication",
  "takingMedicationDetails",
  "healthProblems",
  "healthProblemsDetails",
  "observations",
  "odontogram",
  "treatmentPlan",
  "planDate",
] as const satisfies ReadonlyArray<keyof UpdatePatientChartDto>;

const UPCOMING: AppointmentStatus[] = ["REQUESTED", "SCHEDULED", "CONFIRMED"];

/** Alertas clínicos exibidos em destaque na lista e no topo da ficha. */
export function clinicalAlerts(
  chart: Pick<
    PatientChart,
    | "allergyAntibiotic"
    | "allergyAnesthetic"
    | "medSensitivity"
    | "highBloodPressure"
    | "takingMedication"
    | "healthProblems"
  > | null,
): string[] {
  if (!chart) return [];
  const alerts: string[] = [];
  if (chart.allergyAntibiotic) alerts.push("Alergia a antibiótico");
  if (chart.allergyAnesthetic) alerts.push("Alergia a anestésico");
  if (chart.medSensitivity) alerts.push("Sensibilidade a medicamento");
  if (chart.highBloodPressure) alerts.push("Hipertensão");
  if (chart.takingMedication) alerts.push("Usa medicação");
  if (chart.healthProblems) alerts.push("Problema de saúde");
  return alerts;
}

@Injectable()
export class PatientsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, status: ClinicPatientStatus = "ACTIVE") {
    if (isPatientOnly(user)) throw new ForbiddenException();
    const links = await this.prisma.clinicPatient.findMany({
      where: { clinicId: user.clinicId, deletedAt: null, status },
      include: {
        patient: {
          include: { user: true, charts: { where: { clinicId: user.clinicId } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    const ids = links.map((l) => l.patientProfileId);

    // Última visita e próxima consulta em duas consultas agregadas, sem N+1.
    const [lastVisits, nextVisits] = ids.length
      ? await Promise.all([
          this.prisma.appointment.groupBy({
            by: ["patientProfileId"],
            where: {
              clinicId: user.clinicId,
              patientProfileId: { in: ids },
              deletedAt: null,
              status: "COMPLETED",
            },
            _max: { startsAt: true },
          }),
          this.prisma.appointment.groupBy({
            by: ["patientProfileId"],
            where: {
              clinicId: user.clinicId,
              patientProfileId: { in: ids },
              deletedAt: null,
              status: { in: UPCOMING },
              startsAt: { gte: new Date() },
            },
            _min: { startsAt: true },
          }),
        ])
      : [[], []];
    const lastBy = new Map(lastVisits.map((r) => [r.patientProfileId, r._max.startsAt]));
    const nextBy = new Map(nextVisits.map((r) => [r.patientProfileId, r._min.startsAt]));

    return links.map((l) => {
      const chart = l.patient.charts[0] ?? null;
      return {
        ...mapPatient(l.patient),
        cpf: chart?.cpf ?? null,
        chartNumber: chart?.chartNumber ?? null,
        insurance: chart?.insurance ?? null,
        status: l.status,
        alerts: clinicalAlerts(chart),
        lastVisitAt: lastBy.get(l.patientProfileId)?.toISOString() ?? null,
        nextAppointmentAt: nextBy.get(l.patientProfileId)?.toISOString() ?? null,
        createdAt: l.createdAt.toISOString(),
      };
    });
  }

  async get(user: AuthUser, id: string) {
    const profile = await this.assertPatientAccess(user, id);
    const appointments = await this.prisma.appointment.findMany({
      where: { clinicId: user.clinicId, patientProfileId: id, deletedAt: null },
      include: {
        professional: { include: { user: true } },
        service: true,
      },
      orderBy: { startsAt: "desc" },
      take: 50,
    });
    const documents = await this.prisma.document.findMany({
      where: { clinicId: user.clinicId, patientProfileId: id },
      orderBy: { createdAt: "desc" },
    });
    const link = await this.prisma.clinicPatient.findUnique({
      where: { clinicId_patientProfileId: { clinicId: user.clinicId, patientProfileId: id } },
    });
    const chart = await this.getOrCreateChart(user.clinicId, id);
    return {
      patient: { ...mapPatient(profile), status: link?.status ?? "ACTIVE" },
      chart: mapChart(chart, profile),
      alerts: clinicalAlerts(chart),
      appointments: appointments.map((a) => ({
        id: a.id,
        startsAt: a.startsAt.toISOString(),
        status: a.status,
        professional: { name: a.professional.user.name },
        service: { name: a.service.name },
      })),
      documents: documents.map((d) => ({
        id: d.id,
        title: d.title,
        type: d.type,
        url: d.url,
        createdAt: d.createdAt.toISOString(),
      })),
    };
  }

  /** Versões salvas do odontograma, da mais recente para a mais antiga. */
  async odontogramHistory(user: AuthUser, id: string) {
    if (isPatientOnly(user)) throw new ForbiddenException();
    await this.assertPatientAccess(user, id);
    const rows = await this.prisma.odontogramSnapshot.findMany({
      where: { clinicId: user.clinicId, patientProfileId: id },
      include: { author: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      author: r.author?.name ?? null,
      findings: countOdontogramFindings(r.data),
      data: r.data,
    }));
  }

  async updateChart(user: AuthUser, id: string, dto: UpdatePatientChartDto) {
    if (isPatientOnly(user)) throw new ForbiddenException();
    const profile = await this.assertPatientAccess(user, id);
    // Anamnese, odontograma e plano são dados clínicos: a recepção só mexe no cadastro.
    if (!can(user, "CLINIC_ADMIN", "DENTIST")) {
      for (const key of CLINICAL_CHART_FIELDS) delete dto[key];
    }
    const cpf = normalizeCpf(dto.cpf);
    if (cpf) await this.assertCpfFree(user.clinicId, cpf, id);

    if (dto.name && dto.name.trim().length >= 2) {
      await this.prisma.user.update({
        where: { id: profile.userId },
        data: { name: dto.name.trim() },
      });
    }
    if (dto.birthDate !== undefined) {
      await this.prisma.patientProfile.update({
        where: { id },
        data: { birthDate: dto.birthDate ? new Date(dto.birthDate) : null },
      });
    }
    if (dto.phoneMobile !== undefined || dto.phoneHome !== undefined) {
      await this.prisma.patientProfile.update({
        where: { id },
        data: {
          phone: dto.phoneMobile ?? dto.phoneHome ?? profile.phone,
        },
      });
    }

    const chart = await this.getOrCreateChart(user.clinicId, id);

    let odontogram: Prisma.InputJsonValue | undefined;
    let odontogramChanged = false;
    if (dto.odontogram !== undefined) {
      const next = sanitizeOdontogram(dto.odontogram);
      const previous = sanitizeOdontogram(chart.odontogram);
      odontogram = next as unknown as Prisma.InputJsonValue;
      odontogramChanged = JSON.stringify(next) !== JSON.stringify(previous);
      if (odontogramChanged) {
        const hasHistory = await this.prisma.odontogramSnapshot.count({
          where: { clinicId: user.clinicId, patientProfileId: id },
        });
        // Fichas anteriores ao histórico: guarda o estado de partida antes da 1ª alteração.
        if (!hasHistory && countOdontogramFindings(previous) > 0) {
          await this.prisma.odontogramSnapshot.create({
            data: {
              clinicId: user.clinicId,
              patientProfileId: id,
              data: previous as unknown as Prisma.InputJsonValue,
              createdAt: chart.updatedAt,
            },
          });
        }
      }
    }

    const keep = <T>(value: T | undefined) => (value === undefined ? undefined : value);

    const updated = await this.prisma.patientChart.update({
      where: { id: chart.id },
      data: {
        chartNumber: keep(dto.chartNumber),
        cpf,
        gender: keep(dto.gender),
        occupation: keep(dto.occupation),
        guardianName: keep(dto.guardianName),
        guardianPhone: keep(dto.guardianPhone),
        maritalStatus: keep(dto.maritalStatus),
        phoneHome: keep(dto.phoneHome),
        phoneWork: keep(dto.phoneWork),
        phoneMobile: keep(dto.phoneMobile),
        address: keep(dto.address),
        insurance: keep(dto.insurance),
        referredBy: keep(dto.referredBy),
        allergyAntibiotic: dto.allergyAntibiotic,
        allergyAnesthetic: dto.allergyAnesthetic,
        allergyDetails: keep(dto.allergyDetails),
        medSensitivity: keep(dto.medSensitivity),
        medSensitivityDetails: keep(dto.medSensitivityDetails),
        highBloodPressure: keep(dto.highBloodPressure),
        highBloodPressureDetails: keep(dto.highBloodPressureDetails),
        takingMedication: keep(dto.takingMedication),
        takingMedicationDetails: keep(dto.takingMedicationDetails),
        healthProblems: keep(dto.healthProblems),
        healthProblemsDetails: keep(dto.healthProblemsDetails),
        observations: keep(dto.observations),
        odontogram,
        treatmentPlan: keep(dto.treatmentPlan),
        planDate:
          dto.planDate === undefined ? undefined : dto.planDate ? new Date(dto.planDate) : null,
      },
    });

    if (odontogramChanged && odontogram !== undefined) {
      await this.prisma.odontogramSnapshot.create({
        data: {
          clinicId: user.clinicId,
          patientProfileId: id,
          authorUserId: user.userId,
          data: odontogram,
        },
      });
    }
    await this.audit(user, odontogramChanged ? "UPDATE_CHART_ODONTOGRAM" : "UPDATE_CHART", id);

    const fresh = await this.prisma.patientProfile.findUniqueOrThrow({
      where: { id },
      include: { user: true },
    });
    return mapChart(updated, fresh);
  }

  async setStatus(user: AuthUser, id: string, status: ClinicPatientStatus) {
    await this.assertPatientAccess(user, id);
    await this.prisma.clinicPatient.update({
      where: { clinicId_patientProfileId: { clinicId: user.clinicId, patientProfileId: id } },
      data: { status },
    });
    await this.audit(user, status === "ARCHIVED" ? "ARCHIVE" : "REACTIVATE", id);
    return { id, status };
  }

  async create(user: AuthUser, dto: CreatePatientDto) {
    if (isPatientOnly(user)) throw new ForbiddenException();
    const email = dto.email.toLowerCase();
    const cpf = normalizeCpf(dto.cpf) ?? null;
    if (cpf) await this.assertCpfFree(user.clinicId, cpf);
    const passwordHash = await bcrypt.hash(dto.senha ?? "senha123", 10);
    const existing = await this.prisma.user.findUnique({ where: { email } });
    const birthDate = dto.birthDate ? new Date(dto.birthDate) : undefined;
    const result = await this.prisma.$transaction(async (tx) => {
      const u =
        existing ??
        (await tx.user.create({
          data: { email, name: dto.name, passwordHash, consentAt: new Date() },
        }));
      const profile =
        (await tx.patientProfile.findUnique({ where: { userId: u.id } })) ??
        (await tx.patientProfile.create({
          data: { userId: u.id, phone: dto.phone, birthDate },
        }));
      await tx.userClinicRole.upsert({
        where: { userId_clinicId_role: { userId: u.id, clinicId: user.clinicId, role: "PATIENT" } },
        create: { userId: u.id, clinicId: user.clinicId, role: "PATIENT" },
        update: {},
      });
      await tx.clinicPatient.upsert({
        where: { clinicId_patientProfileId: { clinicId: user.clinicId, patientProfileId: profile.id } },
        create: { clinicId: user.clinicId, patientProfileId: profile.id },
        update: { deletedAt: null, status: "ACTIVE" },
      });
      await tx.patientChart.upsert({
        where: {
          clinicId_patientProfileId: { clinicId: user.clinicId, patientProfileId: profile.id },
        },
        create: {
          clinicId: user.clinicId,
          patientProfileId: profile.id,
          phoneMobile: dto.phone,
          cpf,
        },
        update: cpf ? { cpf } : {},
      });
      return tx.patientProfile.findUniqueOrThrow({
        where: { id: profile.id },
        include: { user: true },
      });
    });
    await this.audit(user, "CREATE", result.id);
    return mapPatient(result);
  }

  /** CPF é único por clínica, para evitar fichas duplicadas do mesmo paciente. */
  private async assertCpfFree(clinicId: string, cpf: string, exceptPatientId?: string) {
    const other = await this.prisma.patientChart.findFirst({
      where: {
        clinicId,
        cpf,
        ...(exceptPatientId ? { patientProfileId: { not: exceptPatientId } } : {}),
      },
      select: { id: true },
    });
    if (other) throw new ConflictException("Já existe um paciente com este CPF");
  }

  /**
   * Cópia completa dos dados do paciente nesta clínica (art. 18 da LGPD).
   * `id` nulo = o próprio paciente logado.
   */
  async exportData(user: AuthUser, id: string | null) {
    let profileId = id;
    if (!profileId) {
      const own = await this.prisma.patientProfile.findUnique({ where: { userId: user.userId } });
      if (!own) throw new NotFoundException();
      profileId = own.id;
    }
    const profile = await this.assertPatientAccess(user, profileId);
    const clinicId = user.clinicId;
    const where = { clinicId, patientProfileId: profileId };
    const [chart, appointments, notes, documents, plans] = await Promise.all([
      this.prisma.patientChart.findUnique({ where: { clinicId_patientProfileId: where } }),
      this.prisma.appointment.findMany({
        where: { ...where, deletedAt: null },
        include: { service: { select: { name: true } }, professional: { include: { user: { select: { name: true } } } } },
        orderBy: { startsAt: "asc" },
      }),
      this.prisma.clinicalNote.findMany({
        where,
        include: { author: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.document.findMany({ where, include: { author: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
      this.prisma.treatmentPlan.findMany({ where, include: { items: true }, orderBy: { createdAt: "asc" } }),
    ]);
    await this.audit(user, "EXPORT", profileId);
    return {
      geradoEm: new Date().toISOString(),
      clinica: user.clinicName,
      paciente: {
        nome: profile.user.name,
        email: profile.user.email,
        telefone: profile.phone,
        nascimento: profile.birthDate?.toISOString().slice(0, 10) ?? null,
        consentimentoEm: profile.user.consentAt?.toISOString() ?? null,
      },
      ficha: chart,
      consultas: appointments.map((a) => ({
        inicio: a.startsAt.toISOString(),
        fim: a.endsAt.toISOString(),
        situacao: a.status,
        tratamento: a.service.name,
        profissional: a.professional.user.name,
        motivo: a.patientNote,
      })),
      evolucoes: notes.map((n) => ({
        data: n.createdAt.toISOString(),
        profissional: n.author?.name ?? null,
        assinadaEm: n.signedAt?.toISOString() ?? null,
        texto: n.body,
      })),
      documentos: documents.map((d) => ({
        data: d.createdAt.toISOString(),
        titulo: d.title,
        tipo: d.type,
        emitidoPor: d.author?.name ?? null,
        conteudo: d.content,
        arquivo: d.url,
      })),
      orcamentos: plans.map((p) => ({
        data: p.createdAt.toISOString(),
        situacao: p.status,
        totalCentavos: p.totalCents,
        itens: p.items.map((i) => ({ procedimento: i.name, dente: i.tooth, regiao: i.region, valorCentavos: i.totalCents, situacao: i.status })),
      })),
    };
  }

  private async assertPatientAccess(user: AuthUser, id: string) {
    const profile = await this.prisma.patientProfile.findFirst({
      where: { id, deletedAt: null },
      include: { user: true },
    });
    if (!profile) throw new NotFoundException();
    if (isPatientOnly(user) && profile.userId !== user.userId) {
      throw new ForbiddenException();
    }
    const link = await this.prisma.clinicPatient.findUnique({
      where: { clinicId_patientProfileId: { clinicId: user.clinicId, patientProfileId: id } },
    });
    if (!link) throw new NotFoundException();
    return profile;
  }

  private async getOrCreateChart(clinicId: string, patientProfileId: string) {
    return this.prisma.patientChart.upsert({
      where: { clinicId_patientProfileId: { clinicId, patientProfileId } },
      create: { clinicId, patientProfileId },
      update: {},
    });
  }

  private audit(user: AuthUser, action: string, entityId: string) {
    return this.prisma.auditLog.create({
      data: { clinicId: user.clinicId, userId: user.userId, action, entity: "Patient", entityId },
    });
  }
}

function mapPatient(p: {
  id: string;
  phone: string | null;
  birthDate: Date | null;
  user: { name: string; email: string };
}) {
  return {
    id: p.id,
    name: p.user.name,
    email: p.user.email,
    phone: p.phone,
    birthDate: p.birthDate?.toISOString().slice(0, 10) ?? null,
  };
}

function mapChart(
  chart: PatientChart,
  profile: { birthDate: Date | null; phone: string | null; user: { name: string; email: string } },
) {
  return {
    id: chart.id,
    name: profile.user.name,
    email: profile.user.email,
    birthDate: profile.birthDate?.toISOString().slice(0, 10) ?? null,
    chartNumber: chart.chartNumber,
    cpf: chart.cpf,
    gender: chart.gender,
    occupation: chart.occupation,
    guardianName: chart.guardianName,
    guardianPhone: chart.guardianPhone,
    maritalStatus: chart.maritalStatus,
    phoneHome: chart.phoneHome,
    phoneWork: chart.phoneWork,
    phoneMobile: chart.phoneMobile ?? profile.phone,
    address: chart.address,
    insurance: chart.insurance,
    referredBy: chart.referredBy,
    allergyAntibiotic: chart.allergyAntibiotic,
    allergyAnesthetic: chart.allergyAnesthetic,
    allergyDetails: chart.allergyDetails,
    medSensitivity: chart.medSensitivity,
    medSensitivityDetails: chart.medSensitivityDetails,
    highBloodPressure: chart.highBloodPressure,
    highBloodPressureDetails: chart.highBloodPressureDetails,
    takingMedication: chart.takingMedication,
    takingMedicationDetails: chart.takingMedicationDetails,
    healthProblems: chart.healthProblems,
    healthProblemsDetails: chart.healthProblemsDetails,
    observations: chart.observations,
    odontogram: (chart.odontogram as Record<string, unknown>) ?? {},
    treatmentPlan: chart.treatmentPlan,
    planDate: chart.planDate?.toISOString().slice(0, 10) ?? null,
  };
}
