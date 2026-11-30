import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { Logo } from "../components/brand/Logo";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";
import { Usuario, homePath } from "../types";
import { btn } from "../utils/buttonStyles";
import { maskPhone } from "../utils/patient";
import { BRAND } from "../utils/plans";
import { ErrorState, Field, Input } from "../components/ui";

/** Plano escolhido no site: vira a sugestão na tela de assinatura. */
export const PLAN_HINT_KEY = "meuodonto-plano";

/** Cadastro da clínica com teste grátis. Ao terminar, já entra no sistema. */
export default function Comecar() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const setCredentials = useAuthStore((s) => s.setCredentials);
  const [form, setForm] = useState({
    clinicName: "",
    name: "",
    email: "",
    phone: "",
    senha: "",
    isDentist: true,
    cro: "",
    acceptTerms: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.title = `Teste grátis · ${BRAND}`;
    const plano = params.get("plano");
    if (plano) {
      try {
        sessionStorage.setItem(PLAN_HINT_KEY, JSON.stringify({ plano, ciclo: params.get("ciclo") ?? "MONTHLY" }));
      } catch {
        /* navegação privada */
      }
    }
  }, [params]);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.senha.length < 8) return setError("A senha precisa ter pelo menos 8 caracteres.");
    if (!form.acceptTerms) return setError("Aceite os termos de uso e a política de privacidade.");
    setLoading(true);
    try {
      const { data } = await api.post<{ token: string; refreshToken: string; user: Usuario }>("/public/signup", {
        clinicName: form.clinicName.trim(),
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.replace(/\D/g, "") || undefined,
        senha: form.senha,
        isDentist: form.isDentist,
        cro: form.isDentist ? form.cro.trim() || undefined : undefined,
        acceptTerms: true,
      });
      setCredentials(data);
      navigate(homePath(data.user), { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Não foi possível criar a conta");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas lg:flex-row">
      <aside className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-primary via-primary-hover to-slate-900 p-8 text-white lg:w-[44%] lg:p-12">
        <div className="dot-grid absolute inset-0 opacity-20" />
        <Link to="/" className="relative" aria-label={BRAND}>
          <Logo dark size={34} />
        </Link>
        <div className="relative my-10">
          <h1 className="text-3xl font-extrabold leading-tight">14 dias grátis, com tudo liberado</h1>
          <ul className="mt-6 flex flex-col gap-3 text-white/90">
            {[
              "Sem cartão de crédito para testar",
              "Agenda, ficha, orçamentos e financeiro",
              "Tratamentos e preços já cadastrados para começar",
              "Seus dados continuam se você assinar",
            ].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <CheckCircle2 size={18} className="shrink-0" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <img
          src="/landing/dashboard.webp"
          alt=""
          className="relative mb-8 hidden w-[120%] max-w-none rounded-2xl border border-white/15 shadow-pop lg:block"
        />
        <p className="relative text-sm text-white/70">
          Já tem conta?{" "}
          <Link to="/login" className="font-semibold text-white underline">
            Entrar
          </Link>
        </p>
      </aside>

      <main className="app-canvas flex flex-1 items-center justify-center p-4 sm:p-8">
        <form onSubmit={submit} className="w-full max-w-md rounded-2xl border border-line/80 bg-surface p-6 shadow-lift sm:p-8">
          <h2 className="text-xl font-bold text-ink">Crie a conta da sua clínica</h2>
          <p className="mb-5 text-sm text-ink-muted">
            Leva menos de 2 minutos. Já usa o MeuOdonto (como paciente ou em outra clínica)? Use o mesmo e-mail e a
            mesma senha: a clínica nova fica na sua conta.
          </p>
          <div className="flex flex-col gap-4">
            <Field label="Nome da clínica ou consultório">
              <Input required maxLength={80} value={form.clinicName} onChange={(e) => set("clinicName", e.target.value)} placeholder="Ex.: Clínica Sorriso Feliz" />
            </Field>
            <Field label="Seu nome">
              <Input required maxLength={80} value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="E-mail">
                <Input required type="email" value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" />
              </Field>
              <Field label="Celular / WhatsApp">
                <Input inputMode="tel" value={maskPhone(form.phone)} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" />
              </Field>
            </div>
            <Field label="Senha" hint="Pelo menos 8 caracteres. Se o e-mail já tem conta, a senha dela.">
              <Input required type="password" value={form.senha} onChange={(e) => set("senha", e.target.value)} autoComplete="new-password" />
            </Field>

            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={form.isDentist} onChange={(e) => set("isDentist", e.target.checked)} />
              Eu também atendo como dentista
            </label>
            {form.isDentist ? (
              <Field label="CRO" hint="Sai nas receitas e atestados.">
                <Input maxLength={20} value={form.cro} onChange={(e) => set("cro", e.target.value)} placeholder="Ex.: SP-12345" />
              </Field>
            ) : null}
            {!form.isDentist || !form.cro.trim() ? (
              <p className="-mt-2 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-ink">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warning" />
                <span>
                  Receita e atestado só podem ser emitidos por dentista com CRO cadastrado. Dá para informar depois, em
                  Equipe — agenda, ficha e financeiro funcionam sem ele.
                </span>
              </p>
            ) : null}

            <label className="flex items-start gap-2 text-sm text-ink-muted">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={form.acceptTerms}
                onChange={(e) => set("acceptTerms", e.target.checked)}
              />
              <span>
                Li e aceito os termos de uso e a{" "}
                <Link to="/privacidade" target="_blank" className="font-medium text-primary hover:underline">
                  política de privacidade
                </Link>
                .
              </span>
            </label>

            {error ? <ErrorState message={error} /> : null}
            <button type="submit" disabled={loading} className={`${btn.primaryLg} w-full`}>
              {loading ? <Loader2 size={16} className="animate-spin" /> : null}
              Começar teste grátis
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
