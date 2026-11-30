import { useState } from "react";
import { Link } from "react-router-dom";
import { Ban, HandCoins, Undo2 } from "lucide-react";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import { hasRole } from "../../types";
import { btn } from "../../utils/buttonStyles";
import { formatCents } from "../../utils/money";
import { toLocalISODate } from "../../utils/date";
import { formatDay, installmentLabel, METHOD_LABEL, Receivable } from "../../utils/finance";
import { Badge, ConfirmDialog, useToast } from "../ui";
import { PayDialog } from "./PayDialog";

const timeFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function ReceivableStatus({ r }: { r: Receivable }) {
  if (r.status === "PAID") return <Badge tone="success">Pago</Badge>;
  if (r.status === "CANCELLED") return <Badge>Cancelado</Badge>;
  if (r.overdue) return <Badge tone="danger">Vencido</Badge>;
  return <Badge tone="warning">Em aberto</Badge>;
}

/** Lista de parcelas com as ações de baixa, cancelamento e estorno. */
export function ReceivableList({
  items,
  showPatient = false,
  onChanged,
  empty = "Nada por aqui.",
}: {
  items: Receivable[];
  showPatient?: boolean;
  onChanged: () => void;
  empty?: string;
}) {
  const toast = useToast();
  const user = useAuthStore((s) => s.user);
  const isAdmin = hasRole(user, "CLINIC_ADMIN");
  const [paying, setPaying] = useState<Receivable | null>(null);
  const [confirm, setConfirm] = useState<{ r: Receivable; kind: "cancel" | "reopen" } | null>(null);
  const [busy, setBusy] = useState(false);

  async function runConfirm() {
    if (!confirm) return;
    setBusy(true);
    try {
      await api.post(`/finance/receivables/${confirm.r.id}/${confirm.kind}`);
      toast.success(confirm.kind === "cancel" ? "Parcela cancelada." : "Recebimento estornado.");
      setConfirm(null);
      onChanged();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível concluir");
    } finally {
      setBusy(false);
    }
  }

  if (items.length === 0) return <p className="py-6 text-center text-sm text-ink-soft">{empty}</p>;

  return (
    <>
      <ul className="divide-y divide-line">
        {items.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
            <div className="w-24 shrink-0 text-sm tabular-nums">
              <div className={`font-semibold ${r.overdue ? "text-danger" : "text-ink"}`}>{formatDay(r.dueDate)}</div>
              <div className="text-xs text-ink-soft">{installmentLabel(r)}</div>
            </div>
            <div className="min-w-0 flex-1">
              {showPatient ? (
                <Link to={`/pacientes/${r.patient.id}`} className="block truncate text-sm font-medium text-ink hover:text-primary">
                  {r.patient.name}
                </Link>
              ) : null}
              <p className={`truncate text-sm ${showPatient ? "text-ink-muted" : "font-medium text-ink"}`}>{r.description}</p>
              {r.status === "PAID" && r.paidAt ? (
                <p className="text-xs text-ink-soft">
                  {r.method ? METHOD_LABEL[r.method] : "Pago"} · {timeFmt.format(new Date(r.paidAt))}
                  {r.receivedBy ? ` · ${r.receivedBy}` : ""}
                </p>
              ) : null}
            </div>
            <div className="text-right">
              <div className={`text-sm font-bold tabular-nums ${r.status === "CANCELLED" ? "text-ink-soft line-through" : "text-ink"}`}>
                {formatCents(r.amountCents)}
              </div>
              <ReceivableStatus r={r} />
            </div>
            <div className="flex shrink-0 gap-1.5">
              {r.status === "PENDING" ? (
                <>
                  <button type="button" className={btn.successSm} onClick={() => setPaying(r)}>
                    <HandCoins size={13} />
                    Receber
                  </button>
                  <button
                    type="button"
                    className={btn.ghostSm}
                    title="Cancelar parcela"
                    onClick={() => setConfirm({ r, kind: "cancel" })}
                  >
                    <Ban size={13} />
                  </button>
                </>
              ) : null}
              {r.status === "PAID" && isAdmin ? (
                <button
                  type="button"
                  className={btn.ghostSm}
                  title="Estornar (lançado por engano)"
                  onClick={() => setConfirm({ r, kind: "reopen" })}
                >
                  <Undo2 size={13} />
                  Estornar
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <PayDialog receivable={paying} onClose={() => setPaying(null)} onSaved={onChanged} />

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === "cancel" ? "Cancelar parcela?" : "Estornar recebimento?"}
        description={
          confirm
            ? confirm.kind === "cancel"
              ? `${confirm.r.description} (${installmentLabel(confirm.r)}) de ${formatCents(confirm.r.amountCents)} deixa de ser cobrada.`
              : `A parcela volta a ficar em aberto e sai do caixa de ${formatDay(confirm.r.paidAt ? toLocalISODate(new Date(confirm.r.paidAt)) : confirm.r.dueDate)}.`
            : undefined
        }
        confirmLabel={confirm?.kind === "cancel" ? "Cancelar parcela" : "Estornar"}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void runConfirm()}
      />
    </>
  );
}
