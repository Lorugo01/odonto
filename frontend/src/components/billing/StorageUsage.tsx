import { HardDrive } from "lucide-react";

/** Espaço de arquivos da clínica, como a API devolve. */
export type StorageQuota = {
  usedBytes: number;
  /** null = sem limite */
  limitBytes: number | null;
  source: "clinic" | "plan" | "trial" | "unlimited";
};

const GB = 1024 ** 3;

export function formatBytes(bytes: number) {
  if (bytes >= GB) return `${(bytes / GB).toFixed(1).replace(".", ",").replace(",0", "")} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.max(0, Math.round(bytes / 1024))} KB`;
}

/** "5 GB para arquivos" a partir do limite do plano em MB. */
export function storageLabel(mb: number | null | undefined) {
  if (mb == null) return "Espaço ilimitado para arquivos";
  return `${formatBytes(mb * 1024 ** 2)} para raio-X, fotos e arquivos`;
}

const SOURCE: Record<StorageQuota["source"], string> = {
  trial: "Teste grátis",
  plan: "Do seu plano",
  clinic: "Definido pela MeuOdonto",
  unlimited: "Sem limite",
};

/** Barra de uso; fica amarela a partir de 80% e vermelha no limite. */
export function StorageUsage({ quota, compact = false }: { quota: StorageQuota; compact?: boolean }) {
  const pct = quota.limitBytes ? Math.min(100, (quota.usedBytes / quota.limitBytes) * 100) : 0;
  const tone = pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warning" : "bg-primary";
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 font-medium text-ink">
          <HardDrive size={15} className="text-ink-muted" />
          {formatBytes(quota.usedBytes)}
          {quota.limitBytes ? ` de ${formatBytes(quota.limitBytes)}` : ""} usados
        </span>
        {!compact ? <span className="text-xs text-ink-muted">{SOURCE[quota.source]}</span> : null}
      </div>
      {quota.limitBytes ? (
        <div className="h-2 overflow-hidden rounded-full bg-canvas" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(pct, 1)}%` }} />
        </div>
      ) : null}
      {pct >= 100 ? (
        <p className="text-xs text-danger">Espaço esgotado: novos arquivos não podem ser enviados.</p>
      ) : pct >= 80 ? (
        <p className="text-xs text-warning">Mais de 80% do espaço em uso.</p>
      ) : null}
    </div>
  );
}
