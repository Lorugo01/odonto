import { Check } from "lucide-react";
import { formatCents } from "../../utils/money";
import { Cycle, PlanInfo, dentistsLabel, yearlySavingMonths } from "../../utils/plans";
import { storageLabel } from "./StorageUsage";

/** Alternância mensal/anual usada no site e na tela de assinatura. */
export function CycleToggle({ value, onChange }: { value: Cycle; onChange: (c: Cycle) => void }) {
  return (
    <div className="inline-flex rounded-full border border-line bg-surface p-1 shadow-card">
      {(["MONTHLY", "YEARLY"] as Cycle[]).map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={value === c}
          onClick={() => onChange(c)}
          className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
            value === c ? "bg-primary text-white" : "text-ink-muted hover:text-ink"
          }`}
        >
          {c === "MONTHLY" ? "Mensal" : "Anual"}
        </button>
      ))}
    </div>
  );
}

/** Cartões de preço. `highlight` destaca o plano recomendado. */
export function PlanCards({
  plans,
  cycle,
  highlight = "clinica",
  current,
  disabledReason,
  actionLabel,
  onPick,
}: {
  plans: PlanInfo[];
  cycle: Cycle;
  highlight?: string;
  current?: string | null;
  disabledReason?: (p: PlanInfo) => string | null;
  actionLabel: (p: PlanInfo) => string;
  onPick: (p: PlanInfo) => void;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {plans.map((p) => {
        const featured = p.code === highlight;
        const price = cycle === "YEARLY" ? p.yearlyCents / 12 : p.monthlyCents;
        const saving = yearlySavingMonths(p);
        const blocked = disabledReason?.(p) ?? null;
        return (
          <div
            key={p.code}
            className={`relative flex flex-col rounded-2xl border bg-surface p-6 shadow-card ${
              featured ? "border-primary ring-2 ring-primary/20" : "border-line"
            }`}
          >
            {featured ? (
              <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-0.5 text-xs font-semibold text-white">
                Mais escolhido
              </span>
            ) : null}
            <h3 className="text-lg font-bold text-ink">{p.name}</h3>
            <p className="min-h-[2.5rem] text-sm text-ink-muted">{p.description}</p>
            <div className="mt-3 flex items-baseline gap-1">
              <span className="text-3xl font-extrabold tabular-nums text-ink">{formatCents(Math.round(price))}</span>
              <span className="text-sm text-ink-muted">/mês</span>
            </div>
            <p className="h-5 text-xs text-ink-soft">
              {cycle === "YEARLY"
                ? `${formatCents(p.yearlyCents)} por ano${saving > 0 ? ` · ${saving} meses grátis` : ""}`
                : "Cobrado todo mês, cancele quando quiser"}
            </p>
            <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-ink">
              <Check size={16} className="text-primary" />
              {dentistsLabel(p.maxProfessionals)}
            </p>
            <p className="mt-1 flex items-center gap-2 text-sm text-ink-muted">
              <Check size={16} className="text-primary" />
              {storageLabel(p.storageMb)}
            </p>
            <p className="mt-1 flex items-center gap-2 text-sm text-ink-muted">
              <Check size={16} className="text-primary" />
              Pacientes, recepção e consultas ilimitados
            </p>
            <div className="mt-auto pt-6">
              {current === p.code ? (
                <p className="rounded-lg bg-primary-soft py-2 text-center text-sm font-semibold text-primary">Seu plano atual</p>
              ) : (
                <button
                  type="button"
                  disabled={!!blocked}
                  title={blocked ?? undefined}
                  onClick={() => onPick(p)}
                  className={`w-full rounded-lg py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    featured
                      ? "bg-primary text-white hover:bg-primary-hover"
                      : "border border-line bg-surface text-ink hover:bg-canvas"
                  }`}
                >
                  {actionLabel(p)}
                </button>
              )}
              {blocked ? <p className="mt-1 text-center text-xs text-ink-soft">{blocked}</p> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
