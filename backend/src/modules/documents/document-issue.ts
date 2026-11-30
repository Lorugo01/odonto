import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";
import { randomInt } from "crypto";
import { clinicSettingsDto, loadClinicBranding } from "../clinic/clinic.util";
import { DOCUMENT_TEMPLATES, DocumentTypeCode, IssueContext } from "./documents.templates";
import { patientIdentity } from "../patients/patient-identity";

type Db = Pick<
  PrismaClient,
  "$queryRaw" | "clinic" | "patientProfile" | "patientChart" | "professional" | "user" | "userClinicRole" | "document"
>;

export type IssueInput = {
  clinicId: string;
  patientProfileId: string;
  type: DocumentTypeCode;
  fields: Record<string, unknown>;
  /** Quem emitiu (fica registrado como autor do documento). */
  authorUserId: string;
  /**
   * Profissional que assina. Sem ele, assina o próprio autor (se for dentista
   * da clínica). O orçamento usa o dentista responsável pelo plano.
   */
  professionalId?: string | null;
  appointmentId?: string | null;
  /** Dados extras guardados junto (ex.: id do plano de tratamento). */
  extraData?: Record<string, unknown>;
};

export type Letterhead = {
  clinicName: string;
  legalName: string | null;
  cnpj: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  website: string | null;
  logoUrl: string | null;
  primaryColor: string | null;
  documentFooter: string | null;
  timezone: string;
  authorName: string;
  authorCro: string | null;
  /** Linha sob a assinatura: CRO ou o cargo de quem emitiu (ex.: Recepção). */
  authorTitle: string;
  patientName: string;
};

export type PreparedDocument = {
  title: string;
  content: string;
  copies: number;
  controlled: boolean;
  patientSignature: boolean;
  letterhead: Letterhead;
  data: Record<string, unknown>;
};

function formatCro(cro: string) {
  const value = cro.trim();
  return /^cro/i.test(value) ? value : `CRO ${value}`;
}

async function loadBranding(db: Db, clinicId: string) {
  try {
    const row = await loadClinicBranding(db, { id: clinicId });
    if (row) return row;
  } catch {
    /* Prisma Client antigo ou migration pendente: cai no cadastro básico. */
  }
  const clinic = await db.clinic.findUniqueOrThrow({ where: { id: clinicId } });
  return clinicSettingsDto(clinic);
}

/**
 * Renderiza o documento e o timbre no estado atual, sem gravar. Usado pela
 * prévia e pela emissão, para que a folha conferida seja a mesma que sai.
 */
export async function prepareDocument(db: Db, input: IssueInput): Promise<PreparedDocument> {
  const template = DOCUMENT_TEMPLATES[input.type];
  if (!template) throw new NotFoundException("Modelo de documento não encontrado");

  const [branding, profile, chart, author, roles] = await Promise.all([
    loadBranding(db, input.clinicId),
    db.patientProfile.findFirst({
      where: { id: input.patientProfileId, deletedAt: null },
      include: { user: { select: { name: true } } },
    }),
    db.patientChart.findUnique({
      where: {
        clinicId_patientProfileId: { clinicId: input.clinicId, patientProfileId: input.patientProfileId },
      },
      select: { cpf: true, gender: true, address: true, name: true, birthDate: true, phoneMobile: true },
    }),
    db.user.findUniqueOrThrow({ where: { id: input.authorUserId }, select: { name: true } }),
    db.userClinicRole.findMany({
      where: { userId: input.authorUserId, clinicId: input.clinicId },
      select: { role: true },
    }),
  ]);
  if (!profile) throw new NotFoundException("Paciente não encontrado");

  const professional = input.professionalId
    ? await db.professional.findFirst({
        where: { id: input.professionalId, clinicId: input.clinicId },
        include: { user: { select: { name: true } } },
      })
    : await db.professional.findUnique({
        where: { clinicId_userId: { clinicId: input.clinicId, userId: input.authorUserId } },
        include: { user: { select: { name: true } } },
      });

  const cro = professional?.cro?.trim() || null;
  if (template.clinical && !cro) {
    throw new ForbiddenException(
      `${template.label} é ato clínico: só pode ser emitido por dentista com CRO cadastrado. Cadastre o CRO em Equipe.`,
    );
  }

  const roleSet = new Set(roles.map((r) => r.role));
  const authorName = professional?.user.name ?? author.name;
  const authorTitle = cro
    ? formatCro(cro)
    : roleSet.has("DENTIST")
      ? "Cirurgião(ã)-Dentista"
      : roleSet.has("RECEPTION")
        ? `Recepção — ${branding.name}`
        : `Administração — ${branding.name}`;

  // Nome e nascimento como esta clínica cadastrou.
  const identity = patientIdentity({ ...profile, charts: chart ? [chart] : [] });
  const ctx: IssueContext = {
    patientName: identity.name,
    patientBirthDate: identity.birthDate,
    patientCpf: chart?.cpf ?? null,
    patientGender: chart?.gender ?? null,
    patientAddress: chart?.address ?? null,
    clinicName: branding.name,
    clinicAddress: branding.address,
    authorName,
    authorCro: cro,
    timezone: branding.timezone,
  };

  const title = template.title(input.fields, ctx);
  const content = template.render(input.fields, ctx);
  const copies = template.copies?.(input.fields) ?? 1;

  const letterhead: Letterhead = {
    clinicName: branding.name,
    legalName: branding.legalName,
    cnpj: branding.cnpj,
    phone: branding.phone,
    email: branding.email,
    address: branding.address,
    city: branding.city,
    website: branding.website,
    logoUrl: branding.logoUrl,
    primaryColor: branding.primaryColor,
    documentFooter: branding.documentFooter,
    timezone: branding.timezone,
    authorName,
    authorCro: cro,
    authorTitle,
    patientName: identity.name,
  };

  return {
    title,
    content,
    copies,
    controlled: copies > 1,
    patientSignature: template.patientSignature,
    letterhead,
    data: {
      ...input.extraData,
      fields: input.fields,
      appointmentId: input.appointmentId ?? null,
      copies,
      controlled: copies > 1,
      patientSignature: template.patientSignature,
      letterhead,
    },
  };
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Código curto e legível (sem 0/O, 1/I), ex.: K7P2-9XQM. */
export function generateVerifyCode() {
  let raw = "";
  for (let i = 0; i < 8; i++) raw += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

/** Aceita o código digitado com ou sem hífen/espaços. */
export function normalizeVerifyCode(value: string) {
  const raw = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : null;
}

/** Grava o documento emitido, com código de verificação único. */
export async function createIssuedDocument(
  db: Db,
  input: IssueInput & { sharedWithPatient?: boolean; replacesId?: string | null },
) {
  const prepared = await prepareDocument(db, input);
  const shared = input.sharedWithPatient ?? DOCUMENT_TEMPLATES[input.type].sharedByDefault;
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.document.create({
        data: {
          clinicId: input.clinicId,
          patientProfileId: input.patientProfileId,
          authorUserId: input.authorUserId,
          title: prepared.title,
          type: input.type,
          content: prepared.content,
          data: prepared.data as Prisma.InputJsonValue,
          sharedWithPatient: shared,
          replacesId: input.replacesId ?? null,
          verifyCode: generateVerifyCode(),
        },
      });
    } catch (e) {
      // Colisão do código (raríssima): tenta outro.
      const unique = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
      if (!unique || attempt >= 4) throw e;
    }
  }
}
