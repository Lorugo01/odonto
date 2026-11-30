import { useEffect, useState } from "react";
import { Download, ExternalLink, FileText, Printer } from "lucide-react";
import { downloadJson } from "../utils/download";
import { btn } from "../utils/buttonStyles";
import { api } from "../services/api";
import { safeHttpUrl } from "../utils/url";
import { documentPrintPath } from "../utils/documents";
import { documentTypeLabel } from "../components/paciente/documentos/document-types";
import { Badge, Card, CardHeader, EmptyState, ErrorState, SkeletonRows, useToast } from "../components/ui";
import { openProtectedFile } from "../utils/download";
import {
  CATEGORY_LABEL,
  FileThumb,
  PatientFileItem,
  formatSize,
} from "../components/paciente/arquivos/PatientFiles";

type Doc = {
  id: string;
  title: string;
  type: string;
  url?: string | null;
  createdAt: string;
  authorName?: string | null;
  printable?: boolean;
};

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" });

export default function MeusDocumentos() {
  const [items, setItems] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<Doc[]>("/documents")
      .then((r) => setItems(r.data))
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Erro ao carregar documentos"),
      )
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <SkeletonRows rows={4} />;
  if (error) return <ErrorState message={error} />;

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <ExportMyData />
        <MyFiles />
        <Card>
          <EmptyState
            icon={<FileText size={28} />}
            title="Nenhum documento"
            description="Receitas, atestados e exames enviados pela clínica aparecem aqui."
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ExportMyData />
      <MyFiles />
      {items.map((d) => {
        const href = safeHttpUrl(d.url);
        return (
        <Card key={d.id} className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
            <FileText size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold text-ink">{d.title}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <Badge>{documentTypeLabel(d.type)}</Badge>
              <span className="text-xs text-ink-soft">{dateFmt.format(new Date(d.createdAt))}</span>
              {d.authorName ? (
                <span className="text-xs text-ink-soft">· {d.authorName}</span>
              ) : null}
            </div>
          </div>
          {d.printable ? (
            <a
              href={documentPrintPath(d.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover"
            >
              <Printer size={14} />
              Ver / imprimir
            </a>
          ) : href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover"
            >
              Abrir
              <ExternalLink size={14} />
            </a>
          ) : null}
        </Card>
        );
      })}
    </div>
  );
}

/** LGPD: o paciente baixa a cópia de todos os seus dados nesta clínica. */
function ExportMyData() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-muted">
      <span>Você tem direito a uma cópia dos seus dados (LGPD).</span>
      <button
        type="button"
        className={btn.secondarySm}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void downloadJson("/patients/me/export", "meus-dados.json").finally(() => setBusy(false));
        }}
      >
        <Download size={13} />
        Baixar meus dados
      </button>
    </div>
  );
}

/** Raio-X, fotos e termos que a clínica liberou para o paciente. */
function MyFiles() {
  const toast = useToast();
  const [items, setItems] = useState<PatientFileItem[]>([]);
  useEffect(() => {
    api
      .get<PatientFileItem[]>("/files/mine")
      .then((r) => setItems(r.data))
      .catch(() => setItems([]));
  }, []);
  if (items.length === 0) return null;
  return (
    <Card>
      <CardHeader title="Arquivos da clínica" subtitle="Imagens e documentos que a clínica compartilhou com você." />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              className="block w-full overflow-hidden rounded-lg border border-line text-left"
              onClick={() =>
                void openProtectedFile(`/files/${f.id}/content`).catch((e: unknown) =>
                  toast.error(e instanceof Error ? e.message : "Não foi possível abrir"),
                )
              }
            >
              <div className="aspect-[4/3] bg-canvas">
                <FileThumb file={f} />
              </div>
              <div className="p-2">
                <p className="truncate text-sm font-medium text-ink">{f.title}</p>
                <p className="text-xs text-ink-soft">
                  {CATEGORY_LABEL[f.category]} · {formatSize(f.sizeBytes)}
                </p>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
