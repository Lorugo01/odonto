import { ClipboardPlus } from "lucide-react";
import { findingRows, OdontogramData, SURFACE_LABELS, statusTotals } from "./model";

type Props = {
  data: OdontogramData;
  selected?: number | null;
  onSelect?: (tooth: number) => void;
  /** Leva o achado do dente para o plano de tratamento. */
  onAddToPlan?: (tooth: number) => void;
};

/** Resumo textual do odontograma: legenda com totais e achados dente a dente. */
export function OdontogramSummary({ data, selected, onSelect, onAddToPlan }: Props) {
  const rows = findingRows(data);
  const totals = statusTotals(data);

  if (rows.length === 0) {
    return <p className="text-xs text-ink-soft">Nenhum achado registrado.</p>;
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {totals.map(({ status, count }) => (
          <span
            key={status.id}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2 py-0.5 text-xs text-ink-muted"
          >
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: status.color }} />
            {status.label}
            <span className="font-semibold text-ink">{count}</span>
          </span>
        ))}
      </div>

      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {rows.map((row) => {
          const active = selected === row.tooth;
          const content = (
            <>
              <span
                className={`grid h-7 w-9 shrink-0 place-items-center rounded-md text-xs font-bold tabular-nums ${
                  active ? "bg-primary text-white" : "bg-canvas text-ink"
                }`}
              >
                {row.tooth}
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs">
                {row.status ? (
                  <span
                    className="rounded px-1.5 py-0.5 font-semibold text-white"
                    style={{ backgroundColor: row.status.color }}
                  >
                    {row.status.label}
                  </span>
                ) : null}
                {row.surfaces.map((g) => (
                  <span
                    key={g.status.id}
                    className="rounded border px-1.5 py-0.5 font-medium"
                    style={{ borderColor: g.status.color, color: g.status.color }}
                    title={g.surfaces.map((s) => SURFACE_LABELS[s]).join(", ")}
                  >
                    {g.status.label} · {g.surfaces.join("")}
                  </span>
                ))}
                {row.note ? <span className="truncate text-ink-muted">“{row.note}”</span> : null}
              </span>
            </>
          );
          return (
            <li key={row.tooth} className="flex items-center gap-2 px-2 py-1.5">
              {onSelect ? (
                <button
                  type="button"
                  onClick={() => onSelect(row.tooth)}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded text-left hover:bg-canvas"
                >
                  {content}
                </button>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-2">{content}</div>
              )}
              {onAddToPlan ? (
                <button
                  type="button"
                  onClick={() => onAddToPlan(row.tooth)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-primary-soft"
                  title="Adicionar ao plano de tratamento"
                >
                  <ClipboardPlus size={14} />
                  <span className="hidden sm:inline">Plano</span>
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
