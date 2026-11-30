import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Badge } from "../../components/ui";
import { StorageQuota } from "../../components/billing/StorageUsage";

export type BillingInfo = {
  status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "COMPLIMENTARY" | null;
  planName: string | null;
  cycle: "MONTHLY" | "YEARLY" | null;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  hasAccess: boolean;
  monthlyValueCents: number;
};

export type ClinicRow = {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED";
  createdAt: string;
  patients: number;
  staff: number;
  appointments30d: number;
  lastActivityAt: string | null;
  billing: BillingInfo;
};

export type ClinicDetail = {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED";
  legalName: string | null;
  cnpj: string | null;
  phone: string | null;
  email: string | null;
  createdAt: string;
  usage: { patients: number; appointments30d: number; treatmentPlans: number; documents: number };
  storage: StorageQuota & { overrideMb: number | null };
  team: Array<{ id: string; name: string; email: string; roles: string[]; invitePending: boolean }>;
  recentActivity: Array<{ action: string; entity: string; userName: string | null; createdAt: string }>;
  billing: BillingInfo & {
    billingDocument: string | null;
    billingEmail: string | null;
    asaasSubscriptionId: string | null;
    payments: Array<{ id: string; valueCents: number; status: string; dueDate: string; paidAt: string | null; invoiceUrl: string | null }>;
  };
};

/** Situação da assinatura em uma etiqueta. */
export function SubscriptionBadge({ billing }: { billing: BillingInfo }) {
  if (!billing.status) return <Badge>Sem assinatura</Badge>;
  if (!billing.hasAccess) {
    return <Badge tone="danger">{billing.status === "TRIALING" ? "Teste vencido" : "Bloqueada"}</Badge>;
  }
  switch (billing.status) {
    case "TRIALING": {
      const days = billing.trialEndsAt
        ? Math.max(0, Math.ceil((new Date(billing.trialEndsAt).getTime() - Date.now()) / 86_400_000))
        : 0;
      return <Badge tone="primary">Teste · {days}d</Badge>;
    }
    case "ACTIVE":
      return <Badge tone="success">{billing.planName ?? "Assinante"}{billing.cycle === "YEARLY" ? " · anual" : ""}</Badge>;
    case "PAST_DUE":
      return <Badge tone="warning">Em atraso</Badge>;
    case "CANCELED":
      return <Badge tone="warning">Cancelada</Badge>;
    case "COMPLIMENTARY":
      return <Badge>Cortesia</Badge>;
    default:
      return <Badge>{billing.status}</Badge>;
  }
}

export function ClinicStatusBadge({ status }: { status: string }) {
  return status === "ACTIVE" ? <Badge tone="success">Ativa</Badge> : <Badge tone="danger">Suspensa</Badge>;
}

/** Endereço público: nome em minúsculas, sem acento, separado por hífen. */
export function slugify(name: string) {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

const relFmt = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });

export function timeAgo(iso: string | null) {
  if (!iso) return "Sem atividade";
  const days = Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (days === 0) return "Hoje";
  return relFmt.format(days, "day");
}

/**
 * Link de convite exibido só em desenvolvimento (sem SMTP). Em produção o
 * convite vai direto para o e-mail do convidado.
 */
export function InviteLinkBox({ link, email }: { link: string | null; email: string }) {
  const [copied, setCopied] = useState(false);
  if (!link) {
    return (
      <p className="rounded-lg border border-success/30 bg-success-soft px-3 py-2 text-sm text-success">
        Convite enviado para <strong>{email}</strong>. A pessoa cria a senha pelo link do e-mail.
      </p>
    );
  }
  return (
    <div className="rounded-lg border border-warning/40 bg-warning-soft/40 px-3 py-2 text-xs text-ink">
      <p className="mb-1 font-semibold">E-mail não configurado (ambiente de desenvolvimento).</p>
      <p className="mb-2 text-ink-muted">Envie este link de primeiro acesso para {email}:</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded bg-surface px-2 py-1">{link}</code>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 font-medium"
          onClick={() => {
            void navigator.clipboard?.writeText(link);
            setCopied(true);
          }}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
    </div>
  );
}

export const ROLE_TEXT: Record<string, string> = {
  CLINIC_ADMIN: "Administrador",
  DENTIST: "Dentista",
  RECEPTION: "Recepção",
};
