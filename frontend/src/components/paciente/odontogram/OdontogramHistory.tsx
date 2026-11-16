import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { api } from "../../../services/api";
import { Dialog, EmptyState, ErrorState, SkeletonRows } from "../../ui";
import { Odontogram } from "./Odontogram";
import { OdontogramInput } from "./model";

type Snapshot = {
  id: string;
  createdAt: string;
  author: string | null;
  findings: number;
  data: OdontogramInput;
};

const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Linha do tempo das versões salvas do odontograma, com visualização somente leitura. */
export function OdontogramHistory({
  patientId,
  open,
  onClose,
}: {
  patientId: string;
  open: boolean;
  onClose: () => void;
}) {
  const [items, setItems] = useState<Snapshot[]>([]);
  const [current, setCurrent] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError("");
    api
      .get<Snapshot[]>(`/patients/${patientId}/odontogram-history`)
      .then(({ data }) => {
        setItems(data);
        setCurrent(data[0] ?? null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar histórico"))
      .finally(() => setLoading(false));
  }, [open, patientId]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      icon={<History size={18} />}
      title="Histórico do odontograma"
      subtitle="Cada vez que a ficha é salva com o odontograma alterado, uma versão é guardada."
    >
      <div className="pb-5">
        {loading ? (
          <SkeletonRows rows={4} />
        ) : error ? (
          <ErrorState message={error} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<History size={26} />}
            title="Sem versões anteriores"
            description="O histórico começa na próxima alteração salva."
          />
        ) : (
          <div className="space-y-3">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {items.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setCurrent(s)}
                  className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                    current?.id === s.id
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-line bg-surface text-ink-muted hover:border-primary/40"
                  }`}
                >
                  <span className="block font-semibold tabular-nums">
                    {fmt.format(new Date(s.createdAt))}
                    {i === 0 ? " · atual" : ""}
                  </span>
                  <span className="block">
                    {s.author ?? "Registro inicial"} · {s.findings} dente(s)
                  </span>
                </button>
              ))}
            </div>
            {current ? <Odontogram key={current.id} value={current.data} readOnly /> : null}
          </div>
        )}
      </div>
    </Dialog>
  );
}
