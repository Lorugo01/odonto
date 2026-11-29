import { FormEvent, useEffect, useState } from "react";
import { Check, Receipt, X } from "lucide-react";
import { api } from "../services/api";
import { btn } from "../utils/buttonStyles";
import { formatCents } from "../utils/money";
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  SkeletonRows,
  StatusBadge,
  Textarea,
  useToast,
} from "../components/ui";
import {
  itemPlace,
  paymentPlanLabel,
  TreatmentPlan,
} from "../components/paciente/tratamentos/types";

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });

/**
 * Lista os orçamentos enviados ao paciente e permite aprovar ou recusar.
 */
export default function MeusOrcamentos() {
  const toast = useToast();
  const [plans, setPlans] = useState<TreatmentPlan[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const selected = plans.find((p) => p.id === selectedId) ?? null;

  async function load() {
    const { data } = await api.get<TreatmentPlan[]>("/treatment-plans");
    setPlans(data);
    setSelectedId((current) => {
      if (current && data.some((p) => p.id === current)) return current;
      return data[0]?.id ?? null;
    });
  }

  useEffect(() => {
    load()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar orçamentos"))
      .finally(() => setLoading(false));
  }, []);

  async function decide(decision: "APPROVED" | "REJECTED", e?: FormEvent) {
    e?.preventDefault();
    if (!selected) return;
    if (decision === "REJECTED" && note.trim().length < 3) {
      toast.error("Informe o motivo da recusa");
      return;
    }
    setBusy(true);
    try {
      await api.post(`/treatment-plans/${selected.id}/decide`, {
        decision,
        note: decision === "REJECTED" ? note.trim() : undefined,
      });
      setNote("");
      await load();
      toast.success(decision === "APPROVED" ? "Orçamento aprovado." : "Orçamento recusado.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível registrar a decisão");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <SkeletonRows rows={4} />;
  if (error && plans.length === 0) return <ErrorState message={error} />;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <Card>
        <CardHeader title="Meus orçamentos" icon={<Receipt size={18} />} />
        {plans.length === 0 ? (
          <EmptyState
            icon={<Receipt size={26} />}
            title="Nenhum orçamento"
            description="Quando o dentista enviar uma proposta, ela aparece aqui para você aprovar."
          />
        ) : (
          <ul className="divide-y divide-line">
            {plans.map((plan) => (
              <li key={plan.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(plan.id)}
                  className={`flex w-full items-center gap-2 px-1 py-2.5 text-left text-sm ${
                    plan.id === selectedId ? "bg-primary-soft/50" : "hover:bg-canvas"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-ink">{plan.professional.name}</p>
                    <p className="text-xs text-ink-soft">{formatCents(plan.totalCents)}</p>
                  </div>
                  <StatusBadge status={plan.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {selected ? (
        <Card>
          <CardHeader
            title={`Orçamento · ${paymentPlanLabel[selected.paymentPlan]}`}
            subtitle={`${selected.professional.name} · ${dateFmt.format(new Date(selected.createdAt))}`}
            actions={<StatusBadge status={selected.status} />}
          />
          <ul className="divide-y divide-line text-sm">
            {selected.items.map((item) => (
              <li key={item.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 text-ink">
                  {item.name}
                  <span className="ml-2 text-ink-muted">{itemPlace(item)}</span>
                </span>
                <span className="tabular-nums">{formatCents(item.totalCents)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 text-right">
            {selected.discountCents > 0 ? (
              <p className="text-sm text-ink-muted">Desconto {formatCents(selected.discountCents)}</p>
            ) : null}
            <p className="text-lg font-bold tabular-nums text-ink">Total {formatCents(selected.totalCents)}</p>
          </div>
          {selected.notes ? (
            <p className="mt-3 whitespace-pre-wrap text-sm text-ink-muted">{selected.notes}</p>
          ) : null}
          {selected.decisionNote ? (
            <p className="mt-3 text-sm text-danger">Motivo da recusa: {selected.decisionNote}</p>
          ) : null}

          {selected.canDecide ? (
            <form onSubmit={(e) => void decide("REJECTED", e)} className="mt-4 space-y-3 border-t border-line pt-4">
              <Field label="Motivo da recusa (se recusar)">
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} className="min-h-[80px]" />
              </Field>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="submit" className={btn.danger} disabled={busy}>
                  <X size={16} />
                  Recusar
                </button>
                <button
                  type="button"
                  className={btn.success}
                  disabled={busy}
                  onClick={() => void decide("APPROVED")}
                >
                  <Check size={16} />
                  Aprovar tratamento
                </button>
              </div>
            </form>
          ) : null}
        </Card>
      ) : (
        <Card>
          <EmptyState icon={<Receipt size={26} />} title="Selecione um orçamento" />
        </Card>
      )}
    </div>
  );
}
