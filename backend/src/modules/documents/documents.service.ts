import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { can, isPatientOnly } from "../../common/utils/permissions.util";
import {
  CreateDocumentDto,
  CreatePrescriptionTemplateDto,
  IssueDocumentDto,
  ListDocumentsQuery,
} from "./dto/documents.dto";
import { DOCUMENT_TEMPLATES, DocumentTypeCode, isDocumentTypeCode } from "./documents.templates";
import {
  Letterhead,
  createIssuedDocument,
  normalizeVerifyCode,
  prepareDocument,
} from "./document-issue";
import { identityAt, identityCharts } from "../patients/patient-identity";

const documentInclude = {
  patient: { include: { user: { select: { name: true } }, charts: identityCharts } },
  author: { select: { name: true } },
} as const;

type DocumentRow = Prisma.DocumentGetPayload<{ include: typeof documentInclude }>;

type StoredData = {
  fields?: Record<string, unknown>;
  appointmentId?: string | null;
  copies?: number;
  controlled?: boolean;
  patientSignature?: boolean;
  letterhead?: Partial<Letterhead>;
};

function stored(row: { data: Prisma.JsonValue }): StoredData {
  return (row.data && typeof row.data === "object" ? row.data : {}) as StoredData;
}

/** Início do dia local de uma data AAAA-MM-DD (fim do dia com `end`). */
function dayBound(value: string | undefined, end = false) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const d = new Date(`${value}T00:00:00`);
  if (end) d.setHours(23, 59, 59, 999);
  return d;
}

@Injectable()
export class DocumentsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Modelos que o usuário pode emitir agora, com o motivo quando não pode. */
  async types(user: AuthUser) {
    const professional = await this.prisma.professional.findUnique({
      where: { clinicId_userId: { clinicId: user.clinicId, userId: user.userId } },
      select: { cro: true },
    });
    const hasCro = Boolean(professional?.cro?.trim());
    return (Object.keys(DOCUMENT_TEMPLATES) as DocumentTypeCode[])
      .filter((code) => !DOCUMENT_TEMPLATES[code].internal)
      .map((code) => {
        const t = DOCUMENT_TEMPLATES[code];
        let reason: string | null = null;
        if (!can(user, ...t.roles)) reason = "Seu perfil não emite este documento";
        else if (t.clinical && !hasCro) reason = "Exige cadastro de dentista com CRO";
        return {
          code,
          label: t.label,
          description: t.description,
          allowed: reason === null,
          reason,
          sharedByDefault: t.sharedByDefault,
        };
      });
  }

  async list(user: AuthUser, q: ListDocumentsQuery = {}) {
    const where: Prisma.DocumentWhereInput = { clinicId: user.clinicId };
    if (isPatientOnly(user)) {
      const profile = await this.prisma.patientProfile.findUnique({
        where: { userId: user.userId },
      });
      if (!profile) return [];
      // O paciente só vê o que foi liberado para ele e ainda vale.
      where.patientProfileId = profile.id;
      where.sharedWithPatient = true;
      where.voidedAt = null;
    } else {
      if (q.patientProfileId) where.patientProfileId = q.patientProfileId;
      if (q.type) where.type = q.type;
      const from = dayBound(q.from);
      const to = dayBound(q.to, true);
      if (from || to) where.createdAt = { gte: from, lte: to };
      if (q.status === "valid") where.voidedAt = null;
      if (q.status === "voided") where.voidedAt = { not: null };
    }
    const rows = await this.prisma.document.findMany({
      where,
      include: documentInclude,
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    const appointments = await this.loadAppointments(rows);
    return rows.map((row) => this.mapSummary(row, appointments));
  }

  /** Documento único, usado pela tela de impressão e para repetir/corrigir. */
  async get(user: AuthUser, id: string) {
    const row = await this.prisma.document.findFirst({
      where: { id, clinicId: user.clinicId },
      include: documentInclude,
    });
    if (!row) throw new NotFoundException("Documento não encontrado");
    const patientView = isPatientOnly(user);
    if (patientView) {
      const profile = await this.prisma.patientProfile.findUnique({
        where: { userId: user.userId },
      });
      if (
        !profile ||
        profile.id !== row.patientProfileId ||
        !row.sharedWithPatient ||
        row.voidedAt
      ) {
        throw new ForbiddenException();
      }
    }
    const [appointments, replacedBy] = await Promise.all([
      this.loadAppointments([row]),
      patientView
        ? null
        : this.prisma.document.findFirst({
            where: { replacesId: row.id, clinicId: user.clinicId },
            select: { id: true, title: true },
          }),
    ]);
    return {
      ...this.mapDetail(row, appointments),
      // Campos da emissão só para a equipe (repetir ou corrigir).
      fields: patientView ? undefined : stored(row).fields ?? null,
      replacedBy: replacedBy ?? null,
    };
  }

  async create(user: AuthUser, dto: CreateDocumentDto) {
    if (isPatientOnly(user)) throw new ForbiddenException();
    await this.assertPatientInClinic(user, dto.patientProfileId);
    const created = await this.prisma.document.create({
      data: {
        clinicId: user.clinicId,
        patientProfileId: dto.patientProfileId,
        authorUserId: user.userId,
        title: dto.title,
        type: dto.type,
        url: dto.url,
        sharedWithPatient: false,
      },
      include: documentInclude,
    });
    await this.audit(user, "CREATE", created.id);
    return this.mapSummary(created, new Map());
  }

  /** Renderiza a folha sem gravar, para conferir antes de emitir. */
  async preview(user: AuthUser, dto: IssueDocumentDto) {
    const template = this.templateFor(user, dto.type);
    const profile = await this.assertPatientInClinic(user, dto.patientProfileId);
    await this.assertAppointment(user, dto);
    const prepared = await prepareDocument(this.prisma, {
      clinicId: user.clinicId,
      patientProfileId: dto.patientProfileId,
      type: dto.type,
      fields: dto.fields,
      authorUserId: user.userId,
      appointmentId: dto.appointmentId,
    });
    return {
      id: null,
      preview: true,
      type: dto.type,
      typeLabel: template.label,
      title: prepared.title,
      content: prepared.content,
      createdAt: new Date().toISOString(),
      patientName: prepared.letterhead.patientName,
      copies: prepared.copies,
      controlled: prepared.controlled,
      patientSignature: prepared.patientSignature,
      letterhead: prepared.letterhead,
      verifyCode: null,
      voided: null,
    };
  }

  /**
   * Emite a partir de um modelo. O corpo e o timbre ficam congelados: o texto
   * impresso é o registro oficial. Correção = novo documento + anulação do antigo.
   */
  async issue(user: AuthUser, dto: IssueDocumentDto) {
    this.templateFor(user, dto.type);
    await this.assertPatientInClinic(user, dto.patientProfileId);
    await this.assertAppointment(user, dto);

    let replaced: { id: string } | null = null;
    if (dto.replacesId) {
      const old = await this.prisma.document.findFirst({
        where: { id: dto.replacesId, clinicId: user.clinicId },
      });
      if (!old || old.patientProfileId !== dto.patientProfileId) {
        throw new NotFoundException("Documento a corrigir não encontrado");
      }
      if (old.voidedAt) throw new BadRequestException("Este documento já foi anulado");
      this.assertCanVoid(user, old);
      replaced = old;
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const doc = await createIssuedDocument(tx, {
        clinicId: user.clinicId,
        patientProfileId: dto.patientProfileId,
        type: dto.type,
        fields: dto.fields,
        authorUserId: user.userId,
        appointmentId: dto.appointmentId,
        sharedWithPatient: dto.shareWithPatient,
        replacesId: replaced?.id,
      });
      if (replaced) {
        await tx.document.update({
          where: { id: replaced.id },
          data: {
            voidedAt: new Date(),
            voidedByUserId: user.userId,
            voidReason: `Corrigido — substituído por “${doc.title}”`,
          },
        });
      }
      return doc;
    });
    await this.audit(user, "ISSUE", created.id);
    if (replaced) await this.audit(user, "VOID", replaced.id);
    return this.get(user, created.id);
  }

  /** Anula sem apagar: o documento fica no histórico marcado como sem validade. */
  async void(user: AuthUser, id: string, reason: string) {
    const row = await this.prisma.document.findFirst({ where: { id, clinicId: user.clinicId } });
    if (!row) throw new NotFoundException("Documento não encontrado");
    if (row.voidedAt) throw new BadRequestException("Este documento já foi anulado");
    this.assertCanVoid(user, row);
    await this.prisma.document.update({
      where: { id },
      data: { voidedAt: new Date(), voidedByUserId: user.userId, voidReason: reason.trim() },
    });
    await this.audit(user, "VOID", id);
    return this.get(user, id);
  }

  async share(user: AuthUser, id: string, shared: boolean) {
    const row = await this.prisma.document.findFirst({ where: { id, clinicId: user.clinicId } });
    if (!row) throw new NotFoundException("Documento não encontrado");
    if (row.authorUserId !== user.userId && !can(user, "CLINIC_ADMIN", "DENTIST")) {
      throw new ForbiddenException("Só quem emitiu, o dentista ou o administrador altera a visibilidade");
    }
    await this.prisma.document.update({ where: { id }, data: { sharedWithPatient: shared } });
    await this.audit(user, shared ? "SHARE" : "UNSHARE", id);
    return { id, shared };
  }

  /** Conferência pública pelo código impresso: só o mínimo, sem o conteúdo. */
  async verify(code: string) {
    const normalized = normalizeVerifyCode(code);
    if (!normalized) throw new NotFoundException("Código inválido");
    const row = await this.prisma.document.findUnique({
      where: { verifyCode: normalized },
      include: documentInclude,
    });
    if (!row) throw new NotFoundException("Nenhum documento com este código");
    const letterhead = stored(row).letterhead ?? {};
    const initials = identityAt(row.patient, row.clinicId)
      .name.split(/\s+/)
      .filter(Boolean)
      .map((part) => `${part[0].toUpperCase()}.`)
      .join(" ");
    return {
      code: normalized,
      valid: !row.voidedAt,
      type: row.type,
      typeLabel: isDocumentTypeCode(row.type) ? DOCUMENT_TEMPLATES[row.type].label : row.type,
      title: row.title,
      issuedAt: row.createdAt.toISOString(),
      clinicName: letterhead.clinicName ?? null,
      authorName: letterhead.authorName ?? row.author?.name ?? null,
      authorTitle: letterhead.authorTitle ?? (letterhead.authorCro ? `CRO ${letterhead.authorCro}` : null),
      patientInitials: initials,
      voidedAt: row.voidedAt?.toISOString() ?? null,
      voidReason: row.voidReason,
    };
  }

  // --- Modelos de receita ------------------------------------------------

  async listPrescriptionTemplates(user: AuthUser) {
    const rows = await this.prisma.prescriptionTemplate.findMany({
      where: { clinicId: user.clinicId },
      include: { author: { select: { name: true } } },
      orderBy: { name: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      medications: r.medications,
      notes: r.notes,
      authorName: r.author?.name ?? null,
      mine: r.authorUserId === user.userId,
    }));
  }

  async createPrescriptionTemplate(user: AuthUser, dto: CreatePrescriptionTemplateDto) {
    const created = await this.prisma.prescriptionTemplate.create({
      data: {
        clinicId: user.clinicId,
        authorUserId: user.userId,
        name: dto.name.trim(),
        medications: dto.medications.map((m) => ({
          name: m.name.trim(),
          quantity: m.quantity?.trim() || null,
          instructions: m.instructions.trim(),
          route: m.route === "EXTERNO" ? "EXTERNO" : "INTERNO",
        })) as Prisma.InputJsonValue,
        notes: dto.notes?.trim() || null,
      },
    });
    return { id: created.id, name: created.name };
  }

  async removePrescriptionTemplate(user: AuthUser, id: string) {
    const row = await this.prisma.prescriptionTemplate.findFirst({
      where: { id, clinicId: user.clinicId },
    });
    if (!row) throw new NotFoundException("Modelo não encontrado");
    if (row.authorUserId !== user.userId && !can(user, "CLINIC_ADMIN")) {
      throw new ForbiddenException("Só quem criou ou o administrador exclui o modelo");
    }
    await this.prisma.prescriptionTemplate.delete({ where: { id } });
    return { ok: true };
  }

  // --- Regras --------------------------------------------------------------

  private templateFor(user: AuthUser, type: DocumentTypeCode) {
    const template = DOCUMENT_TEMPLATES[type];
    if (!template || template.internal) throw new NotFoundException("Modelo de documento não encontrado");
    if (!can(user, ...template.roles)) {
      throw new ForbiddenException(`Seu perfil não pode emitir ${template.label.toLowerCase()}`);
    }
    return template;
  }

  /** Quem emitiu ou o administrador. */
  private assertCanVoid(user: AuthUser, row: { authorUserId: string | null }) {
    if (row.authorUserId !== user.userId && !can(user, "CLINIC_ADMIN")) {
      throw new ForbiddenException("Só quem emitiu ou o administrador pode anular o documento");
    }
  }

  private async assertAppointment(user: AuthUser, dto: IssueDocumentDto) {
    if (!dto.appointmentId) return;
    const appointment = await this.prisma.appointment.findFirst({
      where: {
        id: dto.appointmentId,
        clinicId: user.clinicId,
        patientProfileId: dto.patientProfileId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!appointment) throw new NotFoundException("Consulta inválida para este paciente");
  }

  private async assertPatientInClinic(user: AuthUser, patientProfileId: string) {
    const profile = await this.prisma.patientProfile.findFirst({
      where: { id: patientProfileId, deletedAt: null },
      include: { user: true },
    });
    if (!profile) throw new NotFoundException("Paciente não encontrado");
    const link = await this.prisma.clinicPatient.findUnique({
      where: {
        clinicId_patientProfileId: { clinicId: user.clinicId, patientProfileId },
      },
      select: { deletedAt: true },
    });
    if (!link || link.deletedAt) throw new NotFoundException("Paciente não encontrado");
    return profile;
  }

  /** Consulta vinculada (guardada em `data.appointmentId`), carregada em lote. */
  private async loadAppointments(rows: DocumentRow[]) {
    const ids = Array.from(
      new Set(rows.map((r) => stored(r).appointmentId).filter((v): v is string => Boolean(v))),
    );
    if (ids.length === 0) return new Map<string, { startsAt: string; serviceName: string }>();
    const found = await this.prisma.appointment.findMany({
      where: { id: { in: ids } },
      select: { id: true, startsAt: true, service: { select: { name: true } } },
    });
    return new Map(found.map((a) => [a.id, { startsAt: a.startsAt.toISOString(), serviceName: a.service.name }]));
  }

  private audit(user: AuthUser, action: string, entityId: string) {
    return this.prisma.auditLog.create({
      data: {
        clinicId: user.clinicId,
        userId: user.userId,
        action,
        entity: "Document",
        entityId,
      },
    });
  }

  private mapSummary(
    row: DocumentRow,
    appointments: Map<string, { startsAt: string; serviceName: string }>,
  ) {
    const data = stored(row);
    return {
      id: row.id,
      title: row.title,
      type: row.type,
      typeLabel: isDocumentTypeCode(row.type) ? DOCUMENT_TEMPLATES[row.type].label : row.type,
      url: row.url,
      createdAt: row.createdAt.toISOString(),
      patientProfileId: row.patientProfileId,
      patientName: identityAt(row.patient, row.clinicId).name,
      authorName: row.author?.name ?? null,
      authorUserId: row.authorUserId,
      /** Só documentos emitidos por modelo têm corpo para imprimir. */
      printable: row.content !== null,
      shared: row.sharedWithPatient,
      controlled: data.controlled === true,
      voidedAt: row.voidedAt?.toISOString() ?? null,
      voidReason: row.voidReason,
      replacesId: row.replacesId,
      appointment: data.appointmentId ? appointments.get(data.appointmentId) ?? null : null,
    };
  }

  private mapDetail(
    row: DocumentRow,
    appointments: Map<string, { startsAt: string; serviceName: string }>,
  ) {
    const data = stored(row);
    const lh = data.letterhead ?? {};
    const cro = (lh.authorCro as string | null | undefined) ?? null;
    return {
      ...this.mapSummary(row, appointments),
      preview: false,
      content: row.content,
      copies: data.copies ?? 1,
      patientSignature:
        data.patientSignature ??
        (isDocumentTypeCode(row.type) ? DOCUMENT_TEMPLATES[row.type].patientSignature : false),
      verifyCode: row.verifyCode,
      voided: row.voidedAt
        ? { at: row.voidedAt.toISOString(), reason: row.voidReason }
        : null,
      letterhead: {
        clinicName: lh.clinicName ?? null,
        legalName: lh.legalName ?? null,
        cnpj: lh.cnpj ?? null,
        phone: lh.phone ?? null,
        email: lh.email ?? null,
        address: lh.address ?? null,
        city: lh.city ?? null,
        website: lh.website ?? null,
        logoUrl: lh.logoUrl ?? null,
        primaryColor: lh.primaryColor ?? null,
        documentFooter: lh.documentFooter ?? null,
        timezone: lh.timezone ?? "America/Sao_Paulo",
        authorName: lh.authorName ?? row.author?.name ?? null,
        authorCro: cro,
        // Documentos antigos não guardavam o cargo: deduz pelo CRO.
        authorTitle: lh.authorTitle ?? (cro ? (/^cro/i.test(cro) ? cro : `CRO ${cro}`) : null),
      },
    };
  }
}
