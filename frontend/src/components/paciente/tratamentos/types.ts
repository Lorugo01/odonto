export type PaymentPlan = "PARTICULAR" | "CONVENIO";
export type PlanStatus =
  | "DRAFT"
  | "SENT"
  | "APPROVED"
  | "REJECTED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";
export type ItemStatus = "PENDING" | "IN_PROGRESS" | "DONE" | "CANCELLED";

export type TreatmentPlanItem = {
  id: string;
  serviceId: string | null;
  name: string;
  tooth: string | null;
  region: string | null;
  qty: number;
  unitCents: number;
  totalCents: number;
  status: ItemStatus;
};

export type TreatmentPlan = {
  id: string;
  patientProfileId: string;
  patientName: string;
  professional: { id: string; name: string };
  authorName: string;
  paymentPlan: PaymentPlan;
  insuranceName: string | null;
  notes: string | null;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  status: PlanStatus;
  sentAt: string | null;
  decidedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  items: TreatmentPlanItem[];
  canEdit: boolean;
  canSend: boolean;
  canStart: boolean;
  canComplete: boolean;
  canDecide: boolean;
};

export const paymentPlanLabel: Record<PaymentPlan, string> = {
  PARTICULAR: "Particular",
  CONVENIO: "Convênio",
};

export function itemPlace(item: { tooth?: string | null; region?: string | null }) {
  if (item.tooth) return `Dente ${item.tooth}`;
  return item.region || "—";
}
