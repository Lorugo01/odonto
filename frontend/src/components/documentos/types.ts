/** Tipos dos documentos emitidos (espelham a API `/documents`). */

export type DocumentTypeCode =
  | "RECEITA"
  | "ATESTADO"
  | "DECLARACAO"
  | "ENCAMINHAMENTO"
  | "ORIENTACAO"
  | "ANOTACAO";

export type DocumentTypeOption = {
  code: DocumentTypeCode;
  label: string;
  description: string;
  allowed: boolean;
  reason: string | null;
  sharedByDefault: boolean;
};

export type LinkedAppointment = { startsAt: string; serviceName: string } | null;

export type DocumentSummary = {
  id: string;
  title: string;
  type: string;
  typeLabel: string;
  url?: string | null;
  createdAt: string;
  patientProfileId: string;
  patientName: string;
  authorName: string | null;
  authorUserId: string | null;
  printable: boolean;
  shared: boolean;
  controlled: boolean;
  voidedAt: string | null;
  voidReason: string | null;
  replacesId: string | null;
  appointment: LinkedAppointment;
};

export type Letterhead = {
  clinicName: string | null;
  legalName: string | null;
  cnpj: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  website?: string | null;
  logoUrl: string | null;
  documentFooter: string | null;
  timezone: string;
  authorName: string | null;
  authorCro: string | null;
  authorTitle: string | null;
};

/** Folha pronta para imprimir (documento emitido ou prévia). */
export type DocumentSheetData = {
  id: string | null;
  preview: boolean;
  type: string;
  typeLabel: string;
  title: string;
  content: string | null;
  createdAt: string;
  patientName: string;
  copies: number;
  controlled: boolean;
  patientSignature: boolean;
  verifyCode: string | null;
  voided: { at: string; reason: string | null } | null;
  letterhead: Letterhead;
};

export type DocumentDetail = DocumentSummary &
  DocumentSheetData & {
    id: string;
    fields?: Record<string, unknown> | null;
    replacedBy?: { id: string; title: string } | null;
  };

export type MedicationRoute = "INTERNO" | "EXTERNO";
export type Medication = { name: string; quantity: string; instructions: string; route: MedicationRoute };

export type PrescriptionTemplate = {
  id: string;
  name: string;
  medications: Array<{ name: string; quantity: string | null; instructions: string; route?: MedicationRoute }>;
  notes: string | null;
  authorName: string | null;
  mine: boolean;
};
