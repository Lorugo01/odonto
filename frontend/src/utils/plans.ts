export type PlanInfo = {
  code: string;
  name: string;
  description: string | null;
  maxProfessionals: number | null;
  /** Espaço para arquivos em MB; null = ilimitado */
  storageMb?: number | null;
  monthlyCents: number;
  yearlyCents: number;
};

export type Cycle = "MONTHLY" | "YEARLY";

export const BRAND = "MeuOdonto";

export function dentistsLabel(max: number | null) {
  if (max == null) return "Dentistas ilimitados";
  return max === 1 ? "1 dentista" : `Até ${max} dentistas`;
}

/** Quantos meses o anual "dá de graça" em relação ao mensal. */
export function yearlySavingMonths(p: PlanInfo) {
  if (!p.monthlyCents) return 0;
  return Math.max(0, Math.round(12 - p.yearlyCents / p.monthlyCents));
}

export const PLAN_FEATURES = [
  "Agenda com confirmação por WhatsApp e e-mail",
  "Ficha clínica, anamnese e odontograma",
  "Orçamentos com aprovação do paciente",
  "Receitas, atestados e termos para imprimir",
  "Financeiro: caixa do dia e parcelas",
  "Raio-X, fotos e arquivos do paciente",
  "App do paciente para pedir consulta",
  "Backup diário e LGPD",
];
