import { useState } from "react";
import { CalendarPlus, CreditCard, Gift, Loader2, Undo2 } from "lucide-react";
import { api } from "../../services/api";
import { btn } from "../../utils/buttonStyles";
import { formatCents } from "../../utils/money";
import { formatDay } from "../../utils/finance";
import { Badge, Card, CardHeader, useToast } from "../../components/ui";
import { ClinicDetail, SubscriptionBadge } from "./shared";

const PAID = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];
const dateFmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");

/** Assinatura da clínica-cliente, com os ajustes manuais da plataforma. */
export function SubscriptionCard({ clinic, onChanged }: { clinic: ClinicDetail; onChanged: (c: ClinicDetail) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const b = clinic.billing;

  async function act(action: "extend_trial" | "complimentary" | "end_complimentary", label: string) {
    setBusy(action);
    try {
      const { data } = await api.post<ClinicDetail>(`/platform/clinics/${clinic.id}/billing`, {
        action,
        days: action === "extend_trial" ? 7 : undefined,
      });
      onChanged(data);
      toast.success(label);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível alterar");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Assinatura"
        subtitle={b.billingEmail ? `Cobrança: ${b.billingEmail}${b.billingDocument ? ` · ${b.billingDocument}` : ""}` : undefined}
        icon={<CreditCard size={18} />}
        actions={<SubscriptionBadge billing={b} />}
      />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-ink-muted">Plano</dt>
          <dd className="font-medium text-ink">
            {b.planName ?? "—"}
            {b.cycle && b.planName ? ` (${b.cycle === "YEARLY" ? "anual" : "mensal"})` : ""}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Teste até</dt>
          <dd className="font-medium text-ink">{dateFmt(b.trialEndsAt)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Pago até</dt>
          <dd className="font-medium text-ink">{dateFmt(b.currentPeriodEnd)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Receita mensal</dt>
          <dd className="font-medium tabular-nums text-ink">{formatCents(b.monthlyValueCents)}</dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap gap-2">
        {b.status !== "COMPLIMENTARY" && (!b.asaasSubscriptionId || b.status === "TRIALING") ? (
          <button type="button" className={btn.secondarySm} disabled={!!busy} onClick={() => void act("extend_trial", "Teste estendido em 7 dias.")}>
            {busy === "extend_trial" ? <Loader2 size={13} className="animate-spin" /> : <CalendarPlus size={13} />}
            Estender teste +7 dias
          </button>
        ) : null}
        {b.status !== "COMPLIMENTARY" ? (
          <button type="button" className={btn.secondarySm} disabled={!!busy} onClick={() => void act("complimentary", "Clínica liberada sem cobrança.")}>
            {busy === "complimentary" ? <Loader2 size={13} className="animate-spin" /> : <Gift size={13} />}
            Liberar sem cobrança
          </button>
        ) : (
          <button type="button" className={btn.secondarySm} disabled={!!busy} onClick={() => void act("end_complimentary", "Cortesia encerrada.")}>
            {busy === "end_complimentary" ? <Loader2 size={13} className="animate-spin" /> : <Undo2 size={13} />}
            Encerrar cortesia
          </button>
        )}
      </div>

      {b.payments.length > 0 ? (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {b.payments.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-24 tabular-nums">{formatDay(p.dueDate)}</span>
              <span className="flex-1 tabular-nums font-medium">{formatCents(p.valueCents)}</span>
              <Badge tone={PAID.includes(p.status) ? "success" : p.status === "OVERDUE" ? "danger" : "warning"}>
                {PAID.includes(p.status) ? "Paga" : p.status === "OVERDUE" ? "Vencida" : "Em aberto"}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
