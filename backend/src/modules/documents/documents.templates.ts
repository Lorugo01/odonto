import { BadRequestException } from "@nestjs/common";
import { isAntimicrobial } from "./antimicrobials";

/**
 * Modelos de documento odontológico.
 *
 * O texto é renderizado aqui (e não no cliente) porque o corpo emitido é o
 * registro legal do documento: um único renderizador evita divergência entre
 * clientes e mantém a validação dos campos no servidor.
 */

export type DocumentTypeCode =
  | "RECEITA"
  | "ATESTADO"
  | "DECLARACAO"
  | "ENCAMINHAMENTO"
  | "ORIENTACAO"
  | "ANOTACAO"
  | "ORCAMENTO";

export type IssueRole = "CLINIC_ADMIN" | "DENTIST" | "RECEPTION";

/** Dados do timbre e do paciente, capturados no momento da emissão. */
export type IssueContext = {
  patientName: string;
  patientBirthDate: Date | null;
  patientCpf?: string | null;
  patientGender?: string | null;
  patientAddress?: string | null;
  clinicName: string;
  /** Endereço do consultório (obrigatório na receita de antimicrobiano) */
  clinicAddress?: string | null;
  authorName: string;
  authorCro: string | null;
  timezone: string;
};

export type DocumentFields = Record<string, unknown>;

type Template = {
  label: string;
  description: string;
  /** Papéis que podem emitir. */
  roles: IssueRole[];
  /** Ato clínico: exige quem emite estar cadastrado como dentista com CRO. */
  clinical: boolean;
  /** Folha com linha de assinatura do paciente (termos e orçamento). */
  patientSignature: boolean;
  /** Aparece no app do paciente sem precisar liberar. */
  sharedByDefault: boolean;
  /** Emitido por outro fluxo (o orçamento sai do plano de tratamento). */
  internal?: boolean;
  title(fields: DocumentFields, ctx: IssueContext): string;
  render(fields: DocumentFields, ctx: IssueContext): string;
  /** Vias impressas (receita de antimicrobiano: 2). */
  copies?(fields: DocumentFields): number;
};

const MAX_TEXT = 2000;
const MAX_MEDICATIONS = 20;

// --- Helpers de validação -------------------------------------------------

function text(fields: DocumentFields, key: string, label: string, max = MAX_TEXT): string {
  const raw = fields[key];
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new BadRequestException(`Informe ${label}`);
  }
  const value = raw.trim();
  if (value.length > max) {
    throw new BadRequestException(`${label} excede o tamanho máximo de ${max} caracteres`);
  }
  return value;
}

function optionalText(fields: DocumentFields, key: string, label: string, max = MAX_TEXT) {
  const raw = fields[key];
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) {
    return null;
  }
  return text(fields, key, label, max);
}

function integer(fields: DocumentFields, key: string, label: string, min: number, max: number) {
  const value = Number(fields[key]);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new BadRequestException(`${label} deve ser um número entre ${min} e ${max}`);
  }
  return value;
}

/** Aceita `YYYY-MM-DD` e devolve a data ao meio-dia (não vira o dia por fuso). */
function isoDate(fields: DocumentFields, key: string, label: string): Date {
  const raw = fields[key];
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new BadRequestException(`Informe ${label} no formato dia/mês/ano`);
  }
  const parsed = new Date(`${raw}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`${label} inválida`);
  }
  return parsed;
}

/** Aceita `HH:MM`. */
function optionalTime(fields: DocumentFields, key: string, label: string) {
  const raw = fields[key];
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) {
    throw new BadRequestException(`Informe ${label} no formato HH:MM`);
  }
  return raw;
}

function requiredTime(fields: DocumentFields, key: string, label: string) {
  const value = optionalTime(fields, key, label);
  if (!value) throw new BadRequestException(`Informe ${label}`);
  return value;
}

export type MedicationRoute = "INTERNO" | "EXTERNO";

type Medication = {
  name: string;
  quantity: string | null;
  instructions: string;
  route: MedicationRoute;
};

export function medications(fields: DocumentFields): Medication[] {
  const raw = fields.medications;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new BadRequestException("Adicione pelo menos um medicamento");
  }
  if (raw.length > MAX_MEDICATIONS) {
    throw new BadRequestException(`Limite de ${MAX_MEDICATIONS} medicamentos por receita`);
  }
  return raw.map((item, index) => {
    const entry = (item ?? {}) as DocumentFields;
    const position = index + 1;
    return {
      name: text(entry, "name", `o medicamento ${position}`, 200),
      quantity: optionalText(entry, "quantity", `a quantidade do medicamento ${position}`, 100),
      instructions: text(entry, "instructions", `a posologia do medicamento ${position}`, 500),
      route: entry.route === "EXTERNO" ? "EXTERNO" : "INTERNO",
    };
  });
}

/** A receita tem antimicrobiano (2 vias, RDC 471/2021)? */
export function isControlledPrescription(fields: DocumentFields): boolean {
  const raw = Array.isArray(fields.medications) ? fields.medications : [];
  return raw.some((m) => typeof (m as DocumentFields)?.name === "string" && isAntimicrobial((m as { name: string }).name));
}

// --- Formatação ----------------------------------------------------------

function formatter(timezone: string, options: Intl.DateTimeFormatOptions) {
  try {
    return new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, ...options });
  } catch {
    // Fuso inválido no cadastro da clínica não deve impedir a emissão.
    return new Intl.DateTimeFormat("pt-BR", options);
  }
}

function formatDate(date: Date, ctx: IssueContext) {
  return formatter(ctx.timezone, { dateStyle: "long" }).format(date);
}

function shortDate(date: Date, ctx: IssueContext) {
  return formatter(ctx.timezone, { dateStyle: "short" }).format(date);
}

/** Datas de nascimento são gravadas à meia-noite UTC: formata em UTC. */
function birthDate(date: Date) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "short" }).format(date);
}

function ageOn(birth: Date, today = new Date()) {
  let age = today.getFullYear() - birth.getUTCFullYear();
  const m = today.getMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getUTCDate())) age -= 1;
  return age;
}

export function formatCpf(cpf: string) {
  const d = cpf.replace(/\D/g, "");
  return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : cpf;
}

function patientLine(ctx: IssueContext) {
  const parts = [`Paciente: ${ctx.patientName}`];
  if (ctx.patientCpf) parts.push(`CPF ${formatCpf(ctx.patientCpf)}`);
  if (ctx.patientBirthDate) parts.push(`Nascimento: ${birthDate(ctx.patientBirthDate)}`);
  return parts.join(" · ");
}

function plural(count: number, singular: string, many: string) {
  return count === 1 ? singular : many;
}

function money(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function truncate(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

type BudgetLine = {
  name: string;
  tooth: string | null;
  region: string | null;
  qty: number;
  unitCents: number;
  totalCents: number;
};

function budgetItems(fields: DocumentFields): BudgetLine[] {
  const raw = fields.items;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new BadRequestException("Inclua pelo menos um procedimento no orçamento");
  }
  return raw.map((item, index) => {
    const entry = (item ?? {}) as DocumentFields;
    const position = index + 1;
    const qty = Number(entry.qty ?? 1);
    const unitCents = Number(entry.unitCents ?? 0);
    const totalCents = Number(entry.totalCents ?? qty * unitCents);
    return {
      name: text(entry, "name", `o procedimento ${position}`, 120),
      tooth: optionalText(entry, "tooth", `o dente do procedimento ${position}`, 8),
      region: optionalText(entry, "region", `a região do procedimento ${position}`, 80),
      qty: Number.isInteger(qty) && qty > 0 ? qty : 1,
      unitCents: Number.isInteger(unitCents) && unitCents >= 0 ? unitCents : 0,
      totalCents: Number.isInteger(totalCents) && totalCents >= 0 ? totalCents : 0,
    };
  });
}

// --- Modelos -------------------------------------------------------------

const CLINICAL_ROLES: IssueRole[] = ["CLINIC_ADMIN", "DENTIST"];
const ADMINISTRATIVE: IssueRole[] = ["CLINIC_ADMIN", "DENTIST", "RECEPTION"];

export const DOCUMENT_TEMPLATES: Record<DocumentTypeCode, Template> = {
  RECEITA: {
    label: "Receita",
    description: "Prescrição com uso interno/externo. Antibiótico sai em 2 vias.",
    roles: CLINICAL_ROLES,
    clinical: true,
    patientSignature: false,
    sharedByDefault: true,
    copies: (fields) => (isControlledPrescription(fields) ? 2 : 1),
    title: (fields) => {
      const items = medications(fields);
      const first = truncate(items[0].name, 60);
      return `Receita — ${first}${items.length > 1 ? ` +${items.length - 1}` : ""}`;
    },
    render: (fields, ctx) => {
      const items = medications(fields);
      const notes = optionalText(fields, "notes", "as observações");
      const controlled = isControlledPrescription(fields);
      if (controlled && !ctx.clinicAddress?.trim()) {
        throw new BadRequestException(
          "Receita de antimicrobiano exige o endereço do consultório. Cadastre em Aparência → Dados da clínica.",
        );
      }
      const lines = [patientLine(ctx)];
      if (controlled) {
        const extra = [
          ctx.patientGender ? `Sexo: ${ctx.patientGender}` : null,
          ctx.patientBirthDate ? `Idade: ${ageOn(ctx.patientBirthDate)} anos` : null,
        ].filter(Boolean);
        if (extra.length) lines.push(extra.join(" · "));
        if (ctx.patientAddress) lines.push(`Endereço: ${ctx.patientAddress}`);
      }
      let n = 0;
      for (const route of ["INTERNO", "EXTERNO"] as const) {
        const group = items.filter((m) => m.route === route);
        if (group.length === 0) continue;
        lines.push("", route === "INTERNO" ? "USO INTERNO" : "USO EXTERNO", "");
        for (const med of group) {
          n += 1;
          lines.push(`${n}) ${med.name}${med.quantity ? ` — ${med.quantity}` : ""}`);
          lines.push(`   ${med.instructions}`);
          lines.push("");
        }
      }
      if (notes) lines.push(`Observações: ${notes}`, "");
      if (controlled) {
        lines.push("Receita de antimicrobiano — válida por 10 dias a partir da emissão.");
      }
      return lines.join("\n").trimEnd();
    },
  },

  ATESTADO: {
    label: "Atestado",
    description: "Afastamento por dias ou comparecimento em um horário.",
    roles: CLINICAL_ROLES,
    clinical: true,
    patientSignature: false,
    sharedByDefault: true,
    title: (fields, ctx) => {
      if (fields.mode === "HORARIO") {
        const date = isoDate(fields, "date", "a data do atendimento");
        return `Atestado — ${shortDate(date, ctx)}, ${requiredTime(fields, "startTime", "o horário de início")}–${requiredTime(fields, "endTime", "o horário de término")}`;
      }
      const days = integer(fields, "days", "O período de afastamento", 1, 365);
      return `Atestado — ${days} ${plural(days, "dia", "dias")}`;
    },
    render: (fields, ctx) => {
      const reason = optionalText(fields, "reason", "o motivo", 500);
      const cid = optionalText(fields, "cid", "o CID", 20);
      // CFO: o CID só vai no atestado com autorização expressa do paciente.
      if (cid && fields.cidConsent !== true) {
        throw new BadRequestException("Para incluir o CID, confirme a autorização do paciente");
      }
      const lines = [patientLine(ctx), ""];
      if (fields.mode === "HORARIO") {
        const date = isoDate(fields, "date", "a data do atendimento");
        const start = requiredTime(fields, "startTime", "o horário de início");
        const end = requiredTime(fields, "endTime", "o horário de término");
        if (end <= start) throw new BadRequestException("O horário de término deve ser depois do início");
        lines.push(
          `Atesto, para os devidos fins, que o(a) paciente acima esteve sob meus cuidados profissionais em ${formatDate(date, ctx)}, das ${start} às ${end}, devendo o período ser justificado.`,
        );
      } else {
        const days = integer(fields, "days", "O período de afastamento", 1, 365);
        const startDate = isoDate(fields, "startDate", "a data de início");
        lines.push(
          `Atesto, para os devidos fins, que o(a) paciente acima esteve sob meus cuidados profissionais e necessita de afastamento de suas atividades por ${days} ${plural(days, "dia", "dias")}, a contar de ${formatDate(startDate, ctx)}.`,
        );
      }
      if (reason) lines.push("", `Motivo: ${reason}`);
      if (cid) lines.push("", `CID: ${cid} (informado com autorização do paciente)`);
      return lines.join("\n");
    },
  },

  DECLARACAO: {
    label: "Declaração",
    description: "Comprovante de comparecimento à clínica.",
    roles: ADMINISTRATIVE,
    clinical: false,
    patientSignature: false,
    sharedByDefault: true,
    title: (fields, ctx) =>
      `Declaração de comparecimento — ${shortDate(isoDate(fields, "date", "a data do atendimento"), ctx)}`,
    render: (fields, ctx) => {
      const date = isoDate(fields, "date", "a data do atendimento");
      const startTime = optionalTime(fields, "startTime", "o horário de início");
      const endTime = optionalTime(fields, "endTime", "o horário de término");
      const period =
        startTime && endTime
          ? `, das ${startTime} às ${endTime}`
          : startTime
            ? `, a partir das ${startTime}`
            : "";
      return [
        patientLine(ctx),
        "",
        `Declaro, para os devidos fins, que o(a) paciente acima compareceu a esta clínica em ${formatDate(date, ctx)}${period}, para atendimento odontológico.`,
      ].join("\n");
    },
  },

  ENCAMINHAMENTO: {
    label: "Encaminhamento",
    description: "Indicação para outra especialidade ou profissional.",
    roles: CLINICAL_ROLES,
    clinical: true,
    patientSignature: false,
    sharedByDefault: true,
    title: (fields) =>
      `Encaminhamento — ${truncate(text(fields, "specialty", "a especialidade", 120), 60)}`,
    render: (fields, ctx) => {
      const specialty = text(fields, "specialty", "a especialidade", 120);
      const reason = text(fields, "reason", "o motivo do encaminhamento");
      const findings = optionalText(fields, "findings", "os achados clínicos");
      const lines = [
        patientLine(ctx),
        "",
        `Encaminho o(a) paciente acima para avaliação em ${specialty}.`,
        "",
        `Motivo: ${reason}`,
      ];
      if (findings) lines.push("", `Achados clínicos: ${findings}`);
      lines.push("", "Fico à disposição para as informações complementares necessárias.");
      return lines.join("\n");
    },
  },

  ORIENTACAO: {
    label: "Pós-operatório",
    description: "Orientações após o procedimento.",
    roles: CLINICAL_ROLES,
    clinical: true,
    patientSignature: false,
    sharedByDefault: true,
    title: (fields) =>
      `Orientações — ${truncate(text(fields, "procedure", "o procedimento realizado", 200), 60)}`,
    render: (fields, ctx) => {
      const procedure = text(fields, "procedure", "o procedimento realizado", 200);
      const instructions = text(fields, "instructions", "as orientações");
      return [
        patientLine(ctx),
        "",
        `Procedimento realizado: ${procedure}`,
        "",
        "Orientações:",
        instructions,
      ].join("\n");
    },
  },

  ANOTACAO: {
    label: "Outro / termo",
    description: "Texto livre (termo, ciência, anotação). Interno por padrão.",
    roles: ADMINISTRATIVE,
    clinical: false,
    patientSignature: true,
    sharedByDefault: false,
    title: (fields) => text(fields, "title", "o título do documento", 150),
    render: (fields, ctx) => [patientLine(ctx), "", text(fields, "body", "o conteúdo")].join("\n"),
  },

  ORCAMENTO: {
    label: "Orçamento",
    description: "Gerado ao enviar o orçamento do plano de tratamento.",
    roles: CLINICAL_ROLES,
    clinical: false,
    patientSignature: true,
    sharedByDefault: true,
    internal: true,
    title: (fields) => {
      const items = budgetItems(fields);
      const discount = Math.max(0, Number(fields.discountCents ?? 0) || 0);
      const total = items.reduce((sum, i) => sum + i.totalCents, 0) - discount;
      return `Orçamento — ${money(Math.max(0, total))}`;
    },
    render: (fields, ctx) => {
      const items = budgetItems(fields);
      const paymentPlan = fields.paymentPlan === "CONVENIO" ? "Convênio" : "Particular";
      const insurance = optionalText(fields, "insuranceName", "o convênio", 120);
      const notes = optionalText(fields, "notes", "as observações");
      const discountCents = Number(fields.discountCents ?? 0);
      const subtotal = items.reduce((sum, item) => sum + item.totalCents, 0);
      const discount = Number.isInteger(discountCents) ? Math.min(Math.max(0, discountCents), subtotal) : 0;
      const lines = [
        patientLine(ctx),
        "",
        `Plano: ${paymentPlan}${insurance ? ` (${insurance})` : ""}`,
        "",
        "Procedimentos:",
      ];
      items.forEach((item, index) => {
        const place = item.tooth ? `dente ${item.tooth}` : item.region;
        const qty = item.qty > 1 ? ` × ${item.qty}` : "";
        lines.push(`${index + 1}) ${item.name}${place ? ` — ${place}` : ""}${qty}: ${money(item.totalCents)}`);
      });
      lines.push("", `Subtotal: ${money(subtotal)}`);
      if (discount > 0) lines.push(`Desconto: ${money(discount)}`);
      lines.push(`Total: ${money(subtotal - discount)}`);
      if (notes) lines.push("", `Observações: ${notes}`);
      lines.push("", "Este orçamento depende da sua aprovação para o tratamento ser iniciado.");
      return lines.join("\n");
    },
  },
};

export const DOCUMENT_TYPE_CODES = Object.keys(DOCUMENT_TEMPLATES) as DocumentTypeCode[];

export function isDocumentTypeCode(value: string): value is DocumentTypeCode {
  return Object.prototype.hasOwnProperty.call(DOCUMENT_TEMPLATES, value);
}
