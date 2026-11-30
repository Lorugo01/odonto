import { FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { KeyRound, Loader2 } from "lucide-react";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";
import { Usuario, homePath } from "../types";
import { btn } from "../utils/buttonStyles";
import { ErrorState, Field, Input } from "../components/ui";

/**
 * Destino do link enviado por e-mail: redefinição de senha ou primeiro acesso
 * (convite). Ao salvar, já entra no sistema.
 */
export default function RedefinirSenha() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const setCredentials = useAuthStore((s) => s.setCredentials);
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (senha.length < 8) return setError("A senha precisa ter pelo menos 8 caracteres.");
    if (senha !== confirma) return setError("As senhas não conferem.");
    setLoading(true);
    try {
      const { data } = await api.post<{ token: string; refreshToken: string; user: Usuario }>(
        "/auth/reset-password",
        { token, senha },
      );
      setCredentials(data);
      navigate(homePath(data.user), { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar a senha");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-primary-soft text-primary">
            <KeyRound size={24} />
          </span>
          <h1 className="text-2xl font-bold text-ink">Criar nova senha</h1>
          <p className="text-sm text-ink-muted">Use pelo menos 8 caracteres.</p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-6 shadow-card sm:p-8">
          {!token ? (
            <ErrorState message="Link incompleto. Abra o link do e-mail novamente ou peça um novo." />
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-4">
              <Field label="Nova senha">
                <Input
                  type="password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </Field>
              <Field label="Repita a senha">
                <Input
                  type="password"
                  value={confirma}
                  onChange={(e) => setConfirma(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </Field>
              {error ? <ErrorState message={error} /> : null}
              <button type="submit" disabled={loading} className={`${btn.primaryLg} w-full`}>
                {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                Salvar e entrar
              </button>
            </form>
          )}
          <Link
            to="/esqueci-senha"
            className="mt-4 block text-center text-sm font-medium text-primary hover:text-primary-hover"
          >
            Pedir um novo link
          </Link>
        </div>
      </div>
    </div>
  );
}
