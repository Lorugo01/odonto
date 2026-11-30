import { useEffect, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, HandCoins, Plus, Printer, Wallet } from "lucide-react";
import { api } from "../services/api";
import { btn } from "../utils/buttonStyles";
import { formatCents } from "../utils/money";
import { addDays, toLocalISODate } from "../utils/date";
import { formatDay, METHOD_LABEL, PaymentMethod, Receivable } from "../utils/finance";
import { Card, CardHeader, ErrorState, SkeletonRows } from "../components/ui";
import { ChargeDialog } from "../components/financeiro/ChargeDialog";
import { ReceivableList } from "../components/financeiro/ReceivableList";

type Cash = {
  date: string;
  totalCents: number;
  byMethod: Array<{ method: PaymentMethod; count: number; totalCents: number }>;
  received: Receivable[];
  dueToday: Receivable[];
  overdue: { count: number; totalCents: number };
};

type Tab = "caixa" | "receber";

export default function Financeiro() {
  const [tab, setTab] = useState<Tab>("caixa");
  const [charging, setCharging] = useState(false);
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex gap-1 rounded-lg border border-line bg-surface p-1 shadow-card">
          {(
            [
              { id: "caixa", label: "Caixa do dia" },
              { id: "receber", label: "A receber" },
            ] as Array<{ id: Tab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                tab === t.id ? "bg-primary-soft text-primary" : "text-ink-muted hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button type="button" className={btn.primary} onClick={() => setCharging(true)}>
          <Plus size={16} />
          Nova cobrança
        </button>
      </div>

      {tab === "caixa" ? <CashTab version={version} onChanged={refresh} onShowOverdue={() => setTab("receber")} /> : null}
      {tab === "receber" ? <OpenTab version={version} onChanged={refresh} /> : null}

      <ChargeDialog open={charging} onClose={() => setCharging(false)} onSaved={refresh} />
    </div>
  );
}

function CashTab({
  version,
  onChanged,
  onShowOverdue,
}: {
  version: number;
  onChanged: () => void;
  onShowOverdue: () => void;
}) {
  const [date, setDate] = useState(toLocalISODate(new Date()));
  const [data, setData] = useState<Cash | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setData(null);
    api
      .get<Cash>(`/finance/cash?date=${date}`)
      .then((r) => {
        setData(r.data);
        setError("");
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar o caixa"));
  }, [date, version]);

  const shift = (days: number) => setDate(toLocalISODate(addDays(new Date(`${date}T00:00:00`), days)));
  const isToday = date === toLocalISODate(new Date());

  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <button type="button" className={btn.secondary} onClick={() => shift(-1)}>
          <ChevronLeft size={16} />
          Anterior
        </button>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            max={toLocalISODate(new Date())}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="rounded-lg border border-line bg-surface px-2 py-1 text-sm text-ink"
          />
          {!isToday ? (
            <button type="button" className={btn.ghostSm} onClick={() => setDate(toLocalISODate(new Date()))}>
              Hoje
            </button>
          ) : null}
        </div>
        <div className="flex gap-2">
          <button type="button" className={btn.secondary} disabled={isToday} onClick={() => shift(1)}>
            Próximo
            <ChevronRight size={16} />
          </button>
          <button type="button" className={btn.ghost} onClick={() => window.print()} title="Imprimir fechamento">
            <Printer size={16} />
          </button>
        </div>
      </Card>

      {error ? <ErrorState message={error} /> : null}
      {!data && !error ? <SkeletonRows rows={3} /> : null}

      {data ? (
        <>
          <h2 className="hidden text-lg font-bold text-ink print:block">Fechamento de caixa · {formatDay(data.date)}</h2>
          <div className="grid gap-3 md:grid-cols-3">
            <Card className="md:col-span-1">
              <div className="text-xs font-medium uppercase tracking-wide text-ink-muted">Total recebido</div>
              <div className="text-3xl font-bold tabular-nums text-success">{formatCents(data.totalCents)}</div>
              <div className="text-xs text-ink-soft">
                {data.received.length} {data.received.length === 1 ? "pagamento" : "pagamentos"} em {formatDay(data.date)}
              </div>
            </Card>
            <Card className="md:col-span-2">
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-muted">Por forma de pagamento</div>
              {data.byMethod.length === 0 ? (
                <p className="text-sm text-ink-soft">Nenhum recebimento neste dia.</p>
              ) : (
                <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                  {data.byMethod.map((m) => (
                    <li key={m.method} className="flex justify-between text-sm">
                      <span className="text-ink-muted">
                        {METHOD_LABEL[m.method]} <span className="text-ink-soft">({m.count})</span>
                      </span>
                      <span className="font-semibold tabular-nums text-ink">{formatCents(m.totalCents)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {data.overdue.count > 0 ? (
            <button
              type="button"
              onClick={onShowOverdue}
              className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-left text-sm text-danger print:hidden"
            >
              <AlertTriangle size={16} />
              {data.overdue.count} {data.overdue.count === 1 ? "parcela vencida" : "parcelas vencidas"} somando{" "}
              {formatCents(data.overdue.totalCents)}. Ver lista
            </button>
          ) : null}

          {data.dueToday.length > 0 ? (
            <Card className="print:hidden">
              <CardHeader title={isToday ? "Vence hoje" : "Venceu neste dia"} icon={<HandCoins size={18} />} />
              <ReceivableList items={data.dueToday} showPatient onChanged={onChanged} />
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Recebimentos do dia" icon={<Wallet size={18} />} />
            <ReceivableList items={data.received} showPatient onChanged={onChanged} empty="Nenhum recebimento neste dia." />
          </Card>
        </>
      ) : null}
    </>
  );
}

function OpenTab({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [filter, setFilter] = useState<"OVERDUE" | "PENDING">("OVERDUE");
  const [items, setItems] = useState<Receivable[] | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    setItems(null);
    api
      .get<Receivable[]>(`/finance/receivables?status=${filter}`)
      .then((r) => {
        setItems(r.data);
        setError("");
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar"));
  }, [filter, version]);

  const q = search.trim().toLowerCase();
  const shown = (items ?? []).filter((r) => !q || r.patient.name.toLowerCase().includes(q));
  const total = shown.reduce((acc, r) => acc + r.amountCents, 0);

  return (
    <Card>
      <CardHeader
        title={filter === "OVERDUE" ? "Parcelas vencidas" : "Todas em aberto"}
        subtitle={items ? `${shown.length} parcelas · ${formatCents(total)}` : undefined}
        icon={<HandCoins size={18} />}
        actions={
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as "OVERDUE" | "PENDING")}
            className="rounded-lg border border-line bg-surface px-2 py-1 text-sm text-ink"
          >
            <option value="OVERDUE">Vencidas</option>
            <option value="PENDING">Todas em aberto</option>
          </select>
        }
      />
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Filtrar por paciente"
        className="mb-2 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink sm:w-72"
      />
      {error ? <ErrorState message={error} /> : null}
      {!items && !error ? <SkeletonRows rows={3} /> : null}
      {items ? (
        <ReceivableList
          items={shown}
          showPatient
          onChanged={onChanged}
          empty={filter === "OVERDUE" ? "Nenhuma parcela vencida." : "Nenhuma parcela em aberto."}
        />
      ) : null}
    </Card>
  );
}
