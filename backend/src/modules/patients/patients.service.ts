import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AppointmentStatus, ClinicPatientStatus, PatientChart, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { can, isPatientOnly } from "../../common/utils/permissions.util";
import { normalizeCpf } from "../../common/utils/cpf.util";
import { CreatePatientDto, InvitePatientDto, UpdatePatientChartDto } from "./dto/patients.dto";
import { AuthService, unusablePasswordHash } from "../auth/auth.service";
import { linkPatientToClinic, patientIdentity } from "./patient-identity";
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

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
        access: accessStatus(l.patient.user),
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
    const withChart = { ...profile, charts: [chart] };
    return {
      patient: {
        ...mapPatient(withChart),
        status: link?.status ?? "ACTIVE",
        access: isPatientOnly(user) ? undefined : accessStatus(profile.user),
      },
      chart: mapChart(chart, withChart),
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

    // Nome, nascimento e celular ficam na ficha desta clínica: editar aqui não
    // muda o cadastro que outra clínica tem do mesmo paciente.
    const chart = await this.getOrCreateChart(user.clinicId, id);
    const name = dto.name?.trim();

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
        name: name && name.length >= 2 ? name : chart.name ?? profile.user.name,
        birthDate:
          dto.birthDate === undefined
            ? chart.name
              ? undefined
              : profile.birthDate
            : dto.birthDate
              ? new Date(dto.birthDate)
              : null,
        chartNumber: keep(dto.chartNumber),
        cpf,
        gender: keep(dto.gender),
        occupation: keep(dto.occupation),
        guardianName: keep(dto.guardianName),
        guardianPhone: keep(dto.guardianPhone),
        maritalStatus: keep(dto.maritalStatus),
        phoneHome: keep(dto.phoneHome),
        phoneWork: keep(dto.phoneWork),
        phoneMobile: dto.phoneMobile === undefined ? (chart.name ? undefined : profile.phone) : dto.phoneMobile,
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

    return mapChart(updated, { ...profile, charts: [updated] });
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

  /**
   * Cadastro feito pela equipe. Não há senha: com e-mail, o paciente recebe o
   * convite para criar a própria senha; sem e-mail, fica só com a ficha (o
   * atendimento segue normal, sem acesso ao app).
   *
   * Se o e-mail já tem conta (paciente de outra clínica), só cria o vínculo e a
   * ficha com o que esta clínica digitou: nada da outra clínica é devolvido.
   */
  async create(user: AuthUser, dto: CreatePatientDto) {
    if (isPatientOnly(user)) throw new ForbiddenException();
    const email = dto.email?.trim().toLowerCase() || null;
    const cpf = normalizeCpf(dto.cpf) ?? null;
    if (cpf) await this.assertCpfFree(user.clinicId, cpf);
    const name = dto.name.trim();
    const birthDate = dto.birthDate ? new Date(dto.birthDate) : null;
    const phone = dto.phone?.trim() || null;
    const existing = email
      ? await this.prisma.user.findUnique({ where: { email }, include: { patientProfile: true } })
      : null;
    if (existing?.patientProfile) {
      const link = await this.prisma.clinicPatient.findUnique({
        where: {
          clinicId_patientProfileId: { clinicId: user.clinicId, patientProfileId: existing.patientProfile.id },
        },
      });
      if (link && !link.deletedAt) throw new ConflictException("Este paciente já está cadastrado nesta clínica");
    }

    const passwordHash = existing ? null : await unusablePasswordHash();
    const profile = await this.prisma.$transaction(async (tx) => {
      const u =
        existing ??
        (await tx.user.create({ data: { email, name, passwordHash: passwordHash! } }));
      return linkPatientToClinic(tx, u.id, user.clinicId, {
        name,
        phone,
        birthDate,
        cpf,
        guardianName: dto.guardianName?.trim() || null,
        guardianPhone: dto.guardianPhone?.trim() || null,
      });
    });
    await this.audit(user, "CREATE", profile.id);

    let inviteLink: string | null = null;
    if (email) {
      try {
        // Conta já ativa: só avisa o dono. Conta que nunca foi acessada: convite.
        if (existing?.emailVerifiedAt) await this.auth.notifyNewClinicLink(existing.id, user.clinicName);
        else inviteLink = await this.auth.sendInvite(profile.userId, user.clinicName);
      } catch {
        /* Falha no e-mail não desfaz o cadastro; o convite pode ser reenviado da ficha. */
      }
    }
    const fresh = await this.prisma.user.findUniqueOrThrow({ where: { id: profile.userId } });
    return {
      id: profile.id,
      name,
      email,
      phone,
      birthDate: birthDate?.toISOString().slice(0, 10) ?? null,
      access: accessStatus(fresh),
      linkedExisting: Boolean(existing),
      inviteLink,
    };
  }

  /**
   * Envia (ou reenvia) o convite de acesso ao app. Para quem foi cadastrado sem
   * e-mail, grava o e-mail informado antes de enviar.
   */
  async invite(user: AuthUser, id: string, dto: InvitePatientDto) {
    if (isPatientOnly(user)) throw new ForbiddenException();
    const profile = await this.assertPatientAccess(user, id);
    const account = profile.user;
    if (account.emailVerifiedAt) throw new BadRequestException("Este paciente já tem acesso ao app");
    const email = dto.email?.trim().toLowerCase();
    if (email && email !== account.email) {
      const taken = await this.prisma.user.findUnique({ where: { email } });
      if (taken) {
        throw new ConflictException(
          "Este e-mail já pertence a outra conta. Confira com o paciente ou cadastre outro e-mail.",
        );
      }
      await this.prisma.user.update({ where: { id: account.id }, data: { email } });
    } else if (!account.email) {
      throw new BadRequestException("Informe o e-mail do paciente");
    }
    const inviteLink = await this.auth.sendInvite(account.id, user.clinicName);
    await this.audit(user, "INVITE", id);
    return { access: "INVITED" as const, email: email ?? account.email, inviteLink };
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
    const identity = patientIdentity(profile);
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
        nome: identity.name,
        email: profile.user.email,
        telefone: identity.phone,
        nascimento: identity.birthDate?.toISOString().slice(0, 10) ?? null,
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
      include: {
        user: true,
        charts: { where: { clinicId: user.clinicId }, select: { name: true, birthDate: true, phoneMobile: true } },
      },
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

type PatientSource = Parameters<typeof patientIdentity>[0] & { id: string; user: { name: string; email: string | null } };

function mapPatient(p: PatientSource) {
  const identity = patientIdentity(p);
  return {
    id: p.id,
    name: identity.name,
    email: p.user.email,
    phone: identity.phone,
    birthDate: identity.birthDate?.toISOString().slice(0, 10) ?? null,
  };
}

/**
 * Acesso ao app: sem e-mail (só ficha), convidado (ainda não criou a senha ou
 * não confirmou o e-mail) ou ativo.
 */
export type PatientAccess = "NO_EMAIL" | "INVITED" | "ACTIVE";

function accessStatus(u: { email: string | null; emailVerifiedAt: Date | null }): PatientAccess {
  if (!u.email) return "NO_EMAIL";
  return u.emailVerifiedAt ? "ACTIVE" : "INVITED";
}

function mapChart(chart: PatientChart, profile: PatientSource) {
  const identity = patientIdentity(profile);
  return {
    id: chart.id,
    name: identity.name,
    email: profile.user.email,
    birthDate: identity.birthDate?.toISOString().slice(0, 10) ?? null,
    chartNumber: chart.chartNumber,
    cpf: chart.cpf,
    gender: chart.gender,
    occupation: chart.occupation,
    guardianName: chart.guardianName,
    guardianPhone: chart.guardianPhone,
    maritalStatus: chart.maritalStatus,
    phoneHome: chart.phoneHome,
    phoneWork: chart.phoneWork,
    phoneMobile: identity.phone,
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
