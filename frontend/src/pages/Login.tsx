import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { isAxiosError } from "axios";
import { Loader2, Lock, Mail, MailCheck } from "lucide-react";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";
import { Usuario, homePath } from "../types";
import { btn } from "../utils/buttonStyles";
import { ErrorState, Field, Input } from "../components/ui";
import { ClinicMark } from "../components/brand/ClinicMark";
import { Logo } from "../components/brand/Logo";
import { rememberClinicSlug } from "../utils/brand";

export default function Login() {
  const navigate = useNavigate();
  const setCredentials = useAuthStore((s) => s.setCredentials);
  const publicClinic = useAuthStore((s) => s.publicClinic);
  const clinicName = publicClinic?.name || "Acesse sua clínica";
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  /** Conta criada pelo autocadastro que ainda não confirmou o e-mail. */
  const [unverified, setUnverified] = useState(false);
  const [resent, setResent] = useState(false);

  async function resend() {
    await api.post("/auth/resend-verification", { email }).catch(() => undefined);
    setResent(true);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setUnverified(false);
    setResent(false);
    setLoading(true);
    try {
      const { data } = await api.post<{ token: string; refreshToken: string; user: Usuario }>("/auth/login", {
        email,
        senha,
        // Entrou pelo link de uma clínica: abre nela, mesmo tendo outras.
        clinicSlug: publicClinic?.slug || undefined,
      });
      setCredentials(data);
      if (data.user.clinic?.slug) rememberClinicSlug(data.user.clinic.slug);
      navigate(homePath(data.user), { replace: true });
    } catch (err: unknown) {
      if (isAxiosError(err) && (err.response?.data as { code?: string } | undefined)?.code === "EMAIL_NOT_VERIFIED") {
        setUnverified(true);
      }
      setError(err instanceof Error ? err.message : "Falha no login");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={`grid min-h-screen ${publicClinic ? "" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"}`}>
      {/* Painel da marca (telas grandes) */}
      {/* Com link de uma clínica (?clinica=), a tela fica só com a marca dela. */}
      <aside className={`relative hidden overflow-hidden bg-gradient-to-br from-primary via-primary-hover to-slate-900 p-12 text-white lg:flex-col lg:justify-between ${publicClinic ? "" : "lg:flex"}`}>
        <div className="dot-grid absolute inset-0 opacity-20" />
        <Link to="/" className="relative">
          <Logo dark size={34} />
        </Link>
        <div className="relative">
          <h2 className="max-w-md text-4xl font-extrabold leading-tight tracking-tight">
            Agenda, ficha e financeiro da clínica em um só lugar.
          </h2>
          <p className="mt-4 max-w-md text-white/75">
            Confirme consultas pelo WhatsApp, monte orçamentos a partir do odontograma e feche o caixa do dia sem planilha.
          </p>
          <img
            src="/landing/agenda-dia.webp"
            alt=""
            className="mt-10 w-[115%] max-w-none rounded-2xl border border-white/15 shadow-pop"
          />
        </div>
        <p className="relative text-xs text-white/60">© {new Date().getFullYear()} MeuOdonto</p>
      </aside>

      <div className="app-canvas flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <ClinicMark name={clinicName} logoUrl={publicClinic?.logoUrl} size={52} />
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">{clinicName}</h1>
          <p className="text-sm text-ink-muted">Acesse com suas credenciais</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-4 rounded-2xl border border-line/80 bg-surface p-6 shadow-lift sm:p-8"
        >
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
                placeholder="voce@clinica.com"
                autoComplete="email"
                required
              />
            </div>
          </Field>

          <Field label="Senha">
            <div className="relative">
              <Lock
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft"
              />
              <Input
                type="password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className="pl-9"
                placeholder="••••••••"
                autoComplete="current-password"
                required
              />
            </div>
          </Field>

          <Link
            to="/esqueci-senha"
            className="-mt-2 self-end text-xs font-medium text-primary hover:text-primary-hover"
          >
            Esqueci minha senha
          </Link>

          {error ? <ErrorState message={error} /> : null}
          {unverified ? (
            resent ? (
              <p className="-mt-2 flex items-center gap-1.5 text-xs text-success">
                <MailCheck size={14} />
                Se o e-mail estiver cadastrado, um novo link foi enviado.
              </p>
            ) : (
              <button
                type="button"
                onClick={() => void resend()}
                className="-mt-2 self-start text-xs font-medium text-primary hover:text-primary-hover"
              >
                Reenviar e-mail de confirmação
              </button>
            )
          ) : null}

          <button type="submit" disabled={loading} className={`${btn.primaryLg} w-full`}>
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Entrando...
              </>
            ) : (
              "Entrar"
            )}
          </button>

          <Link
            to="/cadastro"
            className="text-center text-sm font-medium text-primary hover:text-primary-hover"
          >
            Sou paciente — criar conta
          </Link>
          <Link to="/comecar" className="text-center text-sm text-ink-muted hover:text-ink">
            Tem uma clínica? <span className="font-medium text-primary">Teste o MeuOdonto grátis</span>
          </Link>
          <Link to="/privacidade" className="text-center text-xs text-ink-soft hover:text-ink-muted">
            Política de privacidade
          </Link>
        </form>
      </div>
      </div>
    </div>
  );
}
