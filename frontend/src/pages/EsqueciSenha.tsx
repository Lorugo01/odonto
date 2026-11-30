import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Loader2, Mail, MailCheck } from "lucide-react";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";
import { btn } from "../utils/buttonStyles";
import { ErrorState, Field, Input } from "../components/ui";
import { ClinicMark } from "../components/brand/ClinicMark";

/** Pede o link de redefinição. A resposta é a mesma exista ou não o e-mail. */
export default function EsqueciSenha() {
  const publicClinic = useAuthStore((s) => s.publicClinic);
  const clinicName = publicClinic?.name || "Recuperar acesso";
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post("/auth/forgot-password", { email });
      setSent(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-2">
          <ClinicMark name={clinicName} logoUrl={publicClinic?.logoUrl} size={48} />
          <h1 className="text-2xl font-bold text-ink">Esqueci minha senha</h1>
          <p className="text-center text-sm text-ink-muted">
            Informe o e-mail do cadastro. Enviaremos um link para criar uma nova senha.
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-6 shadow-card sm:p-8">
          {sent ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <MailCheck size={32} className="text-success" />
              <p className="font-semibold text-ink">Verifique seu e-mail</p>
              <p className="text-sm text-ink-muted">
                Se <strong>{email}</strong> estiver cadastrado, você receberá o link em alguns
                minutos. Ele vale por 1 hora. Confira também a caixa de spam.
              </p>
            </div>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-4">
              <Field label="E-mail">
                <div className="relative">
                  <Mail
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft"
                  />
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9"
                    placeholder="voce@email.com"
                    autoComplete="email"
                    required
                  />
                </div>
              </Field>
              {error ? <ErrorState message={error} /> : null}
              <button type="submit" disabled={loading} className={`${btn.primaryLg} w-full`}>
                {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                Enviar link
              </button>
            </form>
          )}
          <Link
            to="/login"
            className="mt-4 flex items-center justify-center gap-1 text-sm font-medium text-primary hover:text-primary-hover"
          >
            <ArrowLeft size={14} />
            Voltar ao login
          </Link>
        </div>
      </div>
    </div>
  );
}
