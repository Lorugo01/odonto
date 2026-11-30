import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { BadgeCheck, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { api } from "../services/api";
import { btn } from "../utils/buttonStyles";
import { Card, Input } from "../components/ui";

type Verification = {
  code: string;
  valid: boolean;
  typeLabel: string;
  title: string;
  issuedAt: string;
  clinicName: string | null;
  authorName: string | null;
  authorTitle: string | null;
  patientInitials: string;
  voidedAt: string | null;
  voidReason: string | null;
};

const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short" });

/**
 * Página pública: farmácia, escola ou empresa confere se o documento impresso
 * foi mesmo emitido pela clínica. Mostra só o mínimo (sem o conteúdo).
 */
export default function VerificarDocumento() {
  const { code: codeParam } = useParams();
  const navigate = useNavigate();
  const [code, setCode] = useState(codeParam ?? "");
  const [result, setResult] = useState<Verification | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!codeParam) return;
    setLoading(true);
    setError("");
    setResult(null);
    api
      .get<Verification>(`/public/documents/verify/${encodeURIComponent(codeParam)}`)
      .then((r) => setResult(r.data))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Não foi possível verificar"))
      .finally(() => setLoading(false));
  }, [codeParam]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (clean) navigate(`/verificar/${encodeURIComponent(clean)}`);
  }

  return (
    <div className="min-h-screen bg-canvas px-4 py-10">
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <div className="text-center">
          <ShieldCheck size={32} className="mx-auto text-primary" />
          <h1 className="mt-2 text-xl font-bold text-ink">Verificar documento</h1>
          <p className="text-sm text-ink-muted">
            Digite o código impresso no rodapé da receita, atestado ou declaração.
          </p>
        </div>

        <Card>
          <form onSubmit={submit} className="flex gap-2">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="XXXX-XXXX"
              className="font-mono uppercase tracking-wider"
              aria-label="Código de verificação"
              maxLength={12}
            />
            <button className={btn.primary} disabled={loading}>
              {loading ? <Loader2 size={16} className="animate-spin" /> : null}
              Verificar
            </button>
          </form>
        </Card>

        {error ? (
          <Card className="flex items-start gap-3 border-danger/30">
            <ShieldAlert size={22} className="shrink-0 text-danger" />
            <div>
              <p className="font-semibold text-ink">Documento não encontrado</p>
              <p className="text-sm text-ink-muted">
                Confira o código. Se estiver certo, o documento não foi emitido por este sistema.
              </p>
            </div>
          </Card>
        ) : null}

        {result ? (
          <Card className={result.valid ? "border-success/40" : "border-danger/40"}>
            <div className="mb-3 flex items-center gap-2">
              {result.valid ? (
                <BadgeCheck size={22} className="text-success" />
              ) : (
                <ShieldAlert size={22} className="text-danger" />
              )}
              <p className={`font-bold ${result.valid ? "text-success" : "text-danger"}`}>
                {result.valid ? "Documento válido" : "Documento anulado — sem validade"}
              </p>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-ink-muted">Tipo</dt>
              <dd className="text-ink">{result.typeLabel}</dd>
              <dt className="text-ink-muted">Emitido em</dt>
              <dd className="text-ink">{fmt.format(new Date(result.issuedAt))}</dd>
              <dt className="text-ink-muted">Clínica</dt>
              <dd className="text-ink">{result.clinicName ?? "—"}</dd>
              <dt className="text-ink-muted">Profissional</dt>
              <dd className="text-ink">
                {result.authorName ?? "—"}
                {result.authorTitle ? ` · ${result.authorTitle}` : ""}
              </dd>
              <dt className="text-ink-muted">Paciente</dt>
              <dd className="text-ink">{result.patientInitials}</dd>
              {result.voidedAt ? (
                <>
                  <dt className="text-ink-muted">Anulado em</dt>
                  <dd className="text-danger">
                    {fmt.format(new Date(result.voidedAt))}
                    {result.voidReason ? ` — ${result.voidReason}` : ""}
                  </dd>
                </>
              ) : null}
            </dl>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
