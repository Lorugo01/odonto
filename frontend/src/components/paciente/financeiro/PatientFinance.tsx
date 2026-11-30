import { useEffect, useState } from "react";
import { Plus, Wallet } from "lucide-react";
import { api } from "../../../services/api";
import { btn } from "../../../utils/buttonStyles";
import { formatCents } from "../../../utils/money";
import { BillablePlan, PatientFinance as Finance } from "../../../utils/finance";
import { Card, CardHeader, ErrorState, SkeletonRows } from "../../ui";
import { ChargeDialog } from "../../financeiro/ChargeDialog";
import { ReceivableList } from "../../financeiro/ReceivableList";

/** Aba Financeiro da ficha: saldo, orçamentos a cobrar e parcelas. */
export function PatientFinance({ patientId }: { patientId: string }) {
  const [data, setData] = useState<Finance | null>(null);
  const [error, setError] = useState("");
  const [charging, setCharging] = useState<{ plan: BillablePlan | null } | null>(null);

  async function load() {
    try {
      const { data } = await api.get<Finance>(`/finance/patients/${patientId}`);
      setData(data);
      setError("");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Erro ao carregar o financeiro");
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientId]);

  if (error) return <ErrorState message={error} />;
  if (!data) return <SkeletonRows rows={3} />;

  const { totals } = data;
  const tiles = [
    { label: "Recebido", value: totals.paidCents, tone: "text-success" },
    { label: "Em aberto", value: totals.openCents, tone: "text-ink" },
    { label: "Vencido", value: totals.overdueCents, tone: totals.overdueCents ? "text-danger" : "text-ink" },
    { label: "Orçado sem cobrança", value: totals.toLaunchCents, tone: totals.toLaunchCents ? "text-warning" : "text-ink" },
  ];
  const pendingPlans = data.plans.filter((p) => p.toLaunchCents > 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <Card key={t.label} className="!p-3">
            <div className="text-xs font-medium uppercase tracking-wide text-ink-muted">{t.label}</div>
            <div className={`text-lg font-bold tabular-nums ${t.tone}`}>{formatCents(t.value)}</div>
          </Card>
        ))}
      </div>

      {pendingPlans.length > 0 ? (
        <Card className="border-warning/40 bg-warning-soft/20">
          <CardHeader
            title="Orçamentos aprovados para cobrar"
            subtitle="Lance o pagamento à vista ou em parcelas."
            icon={<Wallet size={18} />}
          />
          <ul className="divide-y divide-line">
            {pendingPlans.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{p.label}</p>
                  <p className="text-xs text-ink-muted">
                    {p.professionalName} · total {formatCents(p.totalCents)} · lançado {formatCents(p.launchedCents)}
                  </p>
                </div>
                <button type="button" className={btn.primarySm} onClick={() => setCharging({ plan: p })}>
                  <Plus size={13} />
                  Cobrar {formatCents(p.toLaunchCents)}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Parcelas e pagamentos"
          icon={<Wallet size={18} />}
          actions={
            <button type="button" className={btn.secondarySm} onClick={() => setCharging({ plan: null })}>
              <Plus size={13} />
              Nova cobrança
            </button>
          }
        />
        <ReceivableList items={data.receivables} onChanged={load} empty="Nenhuma cobrança lançada para este paciente." />
      </Card>

      <ChargeDialog
        open={charging !== null}
        patientId={patientId}
        plans={data.plans}
        plan={charging?.plan ?? null}
        onClose={() => setCharging(null)}
        onSaved={load}
      />
    </div>
  );
}
