import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Loader2, MailCheck } from "lucide-react";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";
import { Usuario, homePath } from "../types";
import { rememberClinicSlug } from "../utils/brand";
import { ErrorState } from "../components/ui";

/** Destino do link de confirmação do autocadastro: ativa a conta e entra. */
export default function ConfirmarEmail() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const setCredentials = useAuthStore((s) => s.setCredentials);
  const [error, setError] = useState<string | null>(token ? null : "Link incompleto. Abra o link do e-mail novamente.");
  const started = useRef(false);

  useEffect(() => {
    // O link é de uso único: evita a segunda chamada do modo estrito do React.
    if (!token || started.current) return;
    started.current = true;
    api
      .post<{ token: string; refreshToken: string; user: Usuario }>("/auth/verify-email", { token })
      .then(({ data }) => {
        setCredentials(data);
        if (data.user.clinic?.slug) rememberClinicSlug(data.user.clinic.slug);
        navigate(homePath(data.user), { replace: true });
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Não foi possível confirmar o e-mail"));
  }, [token, navigate, setCredentials]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-xl border border-line bg-surface p-6 text-center shadow-card sm:p-8">
        <MailCheck size={32} className="text-primary" />
        <h1 className="text-xl font-bold text-ink">Confirmação de e-mail</h1>
        {error ? (
          <>
            <ErrorState message={error} />
            <Link to="/login" className="text-sm font-medium text-primary hover:text-primary-hover">
              Ir para a entrada (lá dá para pedir um novo link)
            </Link>
          </>
        ) : (
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <Loader2 size={16} className="animate-spin" />
            Confirmando…
          </p>
        )}
      </div>
    </div>
  );
}
