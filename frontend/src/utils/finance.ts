export type PaymentMethod =
  | "PIX"
  | "CASH"
  | "CREDIT_CARD"
  | "DEBIT_CARD"
  | "BANK_SLIP"
  | "TRANSFER"
  | "OTHER";

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  PIX: "Pix",
  CASH: "Dinheiro",
  CREDIT_CARD: "Cartão de crédito",
  DEBIT_CARD: "Cartão de débito",
  BANK_SLIP: "Boleto",
  TRANSFER: "Transferência",
  OTHER: "Outro",
};

export const METHODS = Object.keys(METHOD_LABEL) as PaymentMethod[];

export type Receivable = {
  id: string;
  patient: { id: string; name: string };
  treatmentPlanId: string | null;
  description: string;
  installment: number;
  installments: number;
  amountCents: number;
  /** YYYY-MM-DD */
  dueDate: string;
  status: "PENDING" | "PAID" | "CANCELLED";
  overdue: boolean;
  paidAt: string | null;
  method: PaymentMethod | null;
  receivedBy: string | null;
  notes: string | null;
};

export type BillablePlan = {
  id: string;
  status: string;
  label: string;
  professionalName: string;
  decidedAt: string | null;
  totalCents: number;
  launchedCents: number;
  paidCents: number;
  toLaunchCents: number;
};

export type PatientFinance = {
  totals: { paidCents: number; openCents: number; overdueCents: number; toLaunchCents: number };
  plans: BillablePlan[];
  receivables: Receivable[];
};

/** "12/03/2026" a partir de YYYY-MM-DD, sem desvio de fuso. */
export function formatDay(key: string) {
  const [y, m, d] = key.split("-");
  return `${d}/${m}/${y}`;
}

export function installmentLabel(r: Pick<Receivable, "installment" | "installments">) {
  return r.installments > 1 ? `${r.installment}/${r.installments}` : "à vista";
}
