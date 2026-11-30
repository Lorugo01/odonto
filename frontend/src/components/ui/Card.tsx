import { ReactNode } from "react";

/** Painel padrão da aplicação. Substitui o antigo `bg-white/5 border border-white/10`. */
export function Card({
  children,
  className = "",
  padded = true,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border border-line/80 bg-surface shadow-card ${padded ? "p-4 sm:p-5" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

/** Cabeçalho do card: título à esquerda, ações à direita. */
export function CardHeader({
  title,
  subtitle,
  icon,
  actions,
  className = "",
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`mb-4 flex flex-wrap items-start justify-between gap-3 ${className}`}>
      <div className="flex min-w-0 items-center gap-3">
        {icon ? (
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-bold text-ink">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-xs text-ink-muted">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** KPI numérico usado no dashboard. */
export function StatCard({
  label,
  value,
  icon,
  hint,
  tone = "primary",
}: {
  label: string;
  value: string;
  icon?: ReactNode;
  hint?: string;
  tone?: "primary" | "warning" | "success";
}) {
  const tones = {
    primary: "bg-gradient-to-br from-primary-soft to-primary-soft/40 text-primary ring-1 ring-primary/10",
    warning: "bg-gradient-to-br from-warning-soft to-warning-soft/40 text-warning ring-1 ring-warning/10",
    success: "bg-gradient-to-br from-success-soft to-success-soft/40 text-success ring-1 ring-success/10",
  };
  return (
    <Card className="relative flex items-center gap-4 overflow-hidden transition-shadow hover:shadow-lift">
      {icon ? (
        <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${tones[tone]}`}>
          {icon}
        </span>
      ) : null}
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">{label}</div>
        <div className="text-2xl font-extrabold leading-tight tracking-tight text-ink tabular-nums">{value}</div>
        {hint ? <div className="truncate text-xs text-ink-soft">{hint}</div> : null}
      </div>
    </Card>
  );
}
