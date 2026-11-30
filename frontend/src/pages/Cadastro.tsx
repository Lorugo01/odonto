import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { isAxiosError } from "axios";
import { Building2, Loader2, MailCheck, UserPlus, UserRound } from "lucide-react";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";
import { Usuario } from "../types";
import { btn } from "../utils/buttonStyles";
import { maskCpf, maskPhone } from "../utils/patient";
import { ErrorState, Field, Input } from "../components/ui";
import { ClinicMark } from "../components/brand/ClinicMark";
import { rememberClinicSlug, resolveClinicSlug } from "../utils/brand";

type Mode = "new" | "existing";
type Session = { token: string; refreshToken: string; user: Usuario };
type Pending = { verificationRequired: true; email: string; verifyLink: string | null };

export default function Cadastro() {
  const navigate = useNavigate();
  const setCredentials = useAuthStore((s) => s.setCredentials);
  const publicClinic = useAuthStore((s) => s.publicClinic);
  const clinicSlug = publicClinic?.slug || resolveClinicSlug();
  const clinicName = publicClinic?.name || "sua clínica";
  const [mode, setMode] = useState<Mode>("new");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [phone, setPhone] = useState("");
  const [cpf, setCpf] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!consent) {
      setError("Para continuar, aceite a política de privacidade.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.post<Session | Pending>("/auth/register-patient", {
        name: mode === "new" ? name : undefined,
        email,
        senha,
        phone: phone || undefined,
        cpf: cpf || undefined,
        birthDate: birthDate || undefined,
        clinicSlug,
        consent,
      });
      if ("verificationRequired" in data) {
        setPending(data);
        return;
      }
      setCredentials(data);
      if (data.user.clinic?.slug) rememberClinicSlug(data.user.clinic.slug);
      navigate("/inicio", { replace: true });
    } catch (err: unknown) {
      // E-mail que já tem conta: oferece entrar com a senha atual.
      if (isAxiosError(err) && (err.response?.data as { code?: string } | undefined)?.code === "ACCOUNT_EXISTS") {
        setMode("existing");
      }
      setError(err instanceof Error ? err.message : "Falha no cadastro");
    } finally {
      setLoading(false);
    }
  }

  if (!clinicSlug) {
    return (
      <Shell clinicName="Cadastro do paciente" logoUrl={null}>
        <div className="flex flex-col items-center gap-3 rounded-xl border border-line bg-surface p-6 text-center shadow-card sm:p-8">
          <Building2 size={28} className="text-ink-soft" />
          <h2 className="text-lg font-bold text-ink">Use o link da sua clínica</h2>
          <p className="text-sm text-ink-muted">
            O cadastro de paciente é feito pelo link (ou QR code) que a clínica envia. Peça à recepção o link de
            cadastro, ou entre se você já tem conta.
          </p>
          <Link to="/login" className={`${btn.primary} mt-2`}>
            Entrar
          </Link>
        </div>
      </Shell>
    );
  }

  if (pending) {
    return (
      <Shell clinicName={clinicName} logoUrl={publicClinic?.logoUrl ?? null}>
        <div className="flex flex-col items-center gap-3 rounded-xl border border-line bg-surface p-6 text-center shadow-card sm:p-8">
          <MailCheck size={32} className="text-primary" />
          <h2 className="text-lg font-bold text-ink">Confirme seu e-mail</h2>
          <p className="text-sm text-ink-muted">
            Enviamos um link para <strong className="text-ink">{pending.email}</strong>. Abra o e-mail e toque no link
            para ativar seu acesso. Confira também a caixa de spam.
          </p>
          {pending.verifyLink ? (
            <a href={pending.verifyLink} className="break-all text-xs text-primary underline">
              (Ambiente de teste, sem e-mail configurado) Abrir link de confirmação
            </a>
          ) : null}
          <Link to="/login" className="mt-2 text-sm font-medium text-primary hover:text-primary-hover">
            Voltar para a entrada
          </Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell clinicName={clinicName} logoUrl={publicClinic?.logoUrl ?? null}>
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-6 shadow-card sm:p-8"
      >
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-canvas p-1 text-sm font-medium" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "new"}
            onClick={() => setMode("new")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 transition-colors ${mode === "new" ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink"}`}
          >
            <UserPlus size={15} />
            Primeiro acesso
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "existing"}
            onClick={() => setMode("existing")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 transition-colors ${mode === "existing" ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink"}`}
          >
            <UserRound size={15} />
            Já uso em outra clínica
          </button>
        </div>
        {mode === "existing" ? (
          <p className="-mt-1 text-xs text-ink-muted">
            Entre com o e-mail e a senha que você já usa. {clinicName} passa a aparecer no seu app, e cada clínica só
            vê o que ela mesma registrar.
          </p>
        ) : null}

        {mode === "new" ? (
          <Field label="Nome completo">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Seu nome"
              autoComplete="name"
              required
              minLength={2}
            />
          </Field>
        ) : null}
        <Field label="E-mail">
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="voce@email.com"
            autoComplete="email"
            required
          />
        </Field>
        <Field label="Senha" hint={mode === "new" ? "Mínimo de 8 caracteres." : "A senha da sua conta."}>
          <Input
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            placeholder="••••••••"
            autoComplete={mode === "new" ? "new-password" : "current-password"}
            required
            minLength={8}
          />
        </Field>

        <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
          <legend className="px-1 text-xs font-medium text-ink-muted">
            Opcional: agiliza o cadastro na recepção
          </legend>
          <Field label="Celular (WhatsApp)">
            <Input
              value={phone}
              onChange={(e) => setPhone(maskPhone(e.target.value))}
              placeholder="(11) 98765-4321"
              autoComplete="tel"
              inputMode="tel"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="CPF">
              <Input
                value={cpf}
                onChange={(e) => setCpf(maskCpf(e.target.value))}
                placeholder="000.000.000-00"
                inputMode="numeric"
              />
            </Field>
            <Field label="Nascimento">
              <Input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
            </Field>
          </div>
        </fieldset>

        <label className="flex cursor-pointer items-start gap-2 text-xs text-ink-muted">
          <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>
            Li e aceito a{" "}
            <Link to="/privacidade" target="_blank" className="font-medium text-primary hover:underline">
              política de privacidade
            </Link>{" "}
            e autorizo o uso dos meus dados de saúde para o meu atendimento odontológico.
          </span>
        </label>

        {error ? <ErrorState message={error} /> : null}
        {mode === "existing" && error ? (
          <Link to="/esqueci-senha" className="-mt-2 self-end text-xs font-medium text-primary hover:text-primary-hover">
            Esqueci minha senha
          </Link>
        ) : null}

        <button className={`${btn.primaryLg} w-full`} disabled={loading}>
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Salvando...
            </>
          ) : mode === "new" ? (
            "Criar conta"
          ) : (
            `Entrar e vincular a ${clinicName}`
          )}
        </button>

        <Link to="/login" className="text-center text-sm font-medium text-primary hover:text-primary-hover">
          Já sou paciente desta clínica — entrar
        </Link>
      </form>
    </Shell>
  );
}

function Shell({ clinicName, logoUrl, children }: { clinicName: string; logoUrl: string | null; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-2">
          <ClinicMark name={clinicName} logoUrl={logoUrl} size={48} />
          <h1 className="text-2xl font-bold text-ink">Cadastro do paciente</h1>
          <p className="text-center text-sm text-ink-muted">{clinicName}</p>
        </div>
        {children}
      </div>
    </div>
  );
}
