import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Printer } from "lucide-react";
import { api } from "../services/api";
import { btn } from "../utils/buttonStyles";
import { DocumentSheet } from "../components/documentos/DocumentSheet";
import { DocumentDetail } from "../components/documentos/types";
import { ErrorState, Skeleton } from "../components/ui";

/**
 * Folha A4 para impressão (ou "Salvar como PDF" no diálogo do navegador).
 * Renderiza fora do AppLayout, então não há menu nem cabeçalho na impressão.
 */
export default function DocumentoImpressao() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<DocumentDetail>(`/documents/${id}`)
      .then((r) => setDoc(r.data))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar"))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[210mm] p-6">
        <Skeleton className="h-[240px] w-full" />
      </div>
    );
  }

  if (error || !doc) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <ErrorState message={error || "Documento não encontrado"} />
        <button type="button" className={`${btn.secondary} mt-3`} onClick={() => navigate(-1)}>
          <ArrowLeft size={16} />
          Voltar
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas py-6 print:bg-white print:py-0">
      {/* Barra de ações: escondida na impressão */}
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <button type="button" className={btn.secondary} onClick={() => navigate(-1)}>
          <ArrowLeft size={16} />
          Voltar
        </button>
        <div className="flex items-center gap-3">
          {doc.copies > 1 ? (
            <span className="text-xs text-ink-muted">Imprime em {doc.copies} vias (uma por folha)</span>
          ) : null}
          <button type="button" className={btn.primary} onClick={() => window.print()}>
            <Printer size={16} />
            Imprimir / Salvar PDF
          </button>
        </div>
      </div>

      {doc.voided ? (
        <div className="mx-auto mb-4 max-w-[210mm] px-4 print:hidden">
          <div className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
            Este documento foi anulado{doc.voided.reason ? `: ${doc.voided.reason}` : "."}
            {doc.replacedBy ? (
              <>
                {" "}
                Versão válida:{" "}
                <Link to={`/documentos/${doc.replacedBy.id}/imprimir`} className="font-semibold underline">
                  {doc.replacedBy.title}
                </Link>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      <DocumentSheet doc={doc} />
    </div>
  );
}
