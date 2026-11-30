import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BellRing,
  CalendarCheck,
  CalendarDays,
  Check,
  ClipboardList,
  CloudUpload,
  FileText,
  HandCoins,
  LockKeyhole,
  MessageCircle,
  Paperclip,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Stethoscope,
  Wallet,
} from "lucide-react";
import { api } from "../services/api";
import { BRAND, Cycle, PLAN_FEATURES, PlanInfo } from "../utils/plans";
import { CycleToggle, PlanCards } from "../components/billing/PlanCards";
import { BrowserFrame, FloatingChip, PhoneFrame, PhoneVideo } from "../components/billing/Mockups";
import { Logo } from "../components/brand/Logo";

const SHOWCASE = [
  {
    id: "agenda",
    tab: "Agenda",
    icon: <CalendarDays size={16} />,
    title: "A agenda da clínica inteira, num relance",
    text: "Veja a semana ou o dia lado a lado por dentista. Clique num horário vago para encaixar, bloqueie almoço e feriados e deixe o sistema barrar choque de horário.",
    bullets: ["Visão do dia por dentista", "Pedidos do app do paciente para aprovar", "Lembrete por WhatsApp com um clique"],
    img: "/landing/agenda-dia.webp",
    video: "agenda",
    url: "meuodonto.com/agenda",
  },
  {
    id: "ficha",
    tab: "Ficha e odontograma",
    icon: <ClipboardList size={16} />,
    title: "Ficha clínica completa, com alerta de alergia",
    text: "Anamnese, dados do paciente, odontograma por face do dente e histórico de alterações. Alergias aparecem em destaque e avisam na hora de prescrever.",
    bullets: ["Odontograma com histórico", "Evolução clínica assinada", "Raio-X e fotos na ficha"],
    img: "/landing/ficha.webp",
    url: "meuodonto.com/pacientes",
  },
  {
    id: "tratamentos",
    tab: "Orçamentos",
    icon: <Stethoscope size={16} />,
    title: "Do orçamento ao tratamento, sem papel",
    text: "Monte o orçamento a partir do odontograma, envie para o paciente aprovar pelo celular e acompanhe cada procedimento até a conclusão.",
    bullets: ["Aprovação pelo app do paciente", "Preços do catálogo da clínica", "Procedimentos por dente"],
    img: "/landing/tratamentos.webp",
    url: "meuodonto.com/pacientes",
  },
  {
    id: "financeiro",
    tab: "Financeiro",
    icon: <Wallet size={16} />,
    title: "Caixa do dia e parcelas em dia",
    text: "Receba à vista ou parcelado, veja o caixa por forma de pagamento e saiba quem está em atraso, sem planilha.",
    bullets: ["Pix, cartão, dinheiro e boleto", "Parcelas ligadas ao orçamento", "Fechamento de caixa para imprimir"],
    img: "/landing/financeiro.webp",
    video: "financeiro",
    url: "meuodonto.com/financeiro",
  },
];

const FEATURES = [
  { icon: <BellRing size={20} />, title: "Menos faltas", text: "Lembrete automático um dia antes com link para confirmar." },
  { icon: <FileText size={20} />, title: "Receitas e atestados", text: "Com o timbre da clínica, prontos para imprimir." },
  { icon: <Paperclip size={20} />, title: "Arquivos do paciente", text: "Raio-X, fotos e termos assinados na ficha." },
  { icon: <Smartphone size={20} />, title: "App do paciente", text: "Pede consulta, aprova orçamento e baixa documentos." },
  { icon: <ShieldCheck size={20} />, title: "Acesso por função", text: "Recepção não vê prontuário; tudo fica registrado." },
  { icon: <CloudUpload size={20} />, title: "Backup diário", text: "Seus dados guardados e exportáveis a qualquer momento." },
];

const STEPS = [
  { n: "1", title: "Crie a conta", text: "Nome da clínica, e-mail e senha. Leva 2 minutos e não pede cartão." },
  { n: "2", title: "Cadastre a equipe", text: "Os tratamentos e preços já vêm prontos; ajuste e convide a recepção." },
  { n: "3", title: "Atenda", text: "Marque a primeira consulta. Gostou? Escolha um plano e continue." },
];

const FAQ = [
  {
    q: "Preciso de cartão para testar?",
    a: "Não. O teste grátis de 14 dias libera tudo sem pedir pagamento. Você só escolhe um plano se quiser continuar.",
  },
  {
    q: "Como funciona o pagamento?",
    a: "Mensal ou anual, por Pix, boleto ou cartão. A renovação é automática e o acesso é liberado assim que o pagamento é confirmado.",
  },
  {
    q: "E se eu cancelar?",
    a: "Você usa até o fim do período pago. Seus dados ficam guardados e você pode pedir uma cópia completa a qualquer momento.",
  },
  {
    q: "A recepção também usa?",
    a: "Sim, sem custo extra. O plano limita só o número de dentistas; recepção e pacientes são ilimitados.",
  },
  {
    q: "Funciona no celular?",
    a: "Sim. O sistema abre no navegador do computador, do tablet e do celular, e o paciente usa pelo celular.",
  },
];

/** Página de apresentação do MeuOdonto (meuodonto.com). */
export default function Landing() {
  const navigate = useNavigate();
  const [plans, setPlans] = useState<PlanInfo[]>([]);
  const [cycle, setCycle] = useState<Cycle>("MONTHLY");
  const [screen, setScreen] = useState(SHOWCASE[0].id);
  const current = SHOWCASE.find((s) => s.id === screen) ?? SHOWCASE[0];

  useEffect(() => {
    document.title = `${BRAND} · Sistema para clínica odontológica`;
    api
      .get<PlanInfo[]>("/public/plans")
      .then((r) => setPlans(r.data))
      .catch(() => setPlans([]));
  }, []);

  return (
    <div className="min-h-screen bg-white text-ink">
      {/* Topo */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" aria-label={BRAND}>
            <Logo size={32} />
          </Link>
          <nav className="flex items-center gap-1 text-sm sm:gap-2">
            <a href="#telas" className="hidden rounded-lg px-3 py-2 font-medium text-ink-muted hover:text-ink md:inline">
              Recursos
            </a>
            <a href="#planos" className="hidden rounded-lg px-3 py-2 font-medium text-ink-muted hover:text-ink md:inline">
              Planos
            </a>
            <a href="#duvidas" className="hidden rounded-lg px-3 py-2 font-medium text-ink-muted hover:text-ink md:inline">
              Dúvidas
            </a>
            <Link to="/login" className="rounded-lg px-3 py-2 font-semibold text-ink hover:bg-slate-100">
              Entrar
            </Link>
            <Link
              to="/comecar"
              className="rounded-xl bg-primary px-4 py-2 font-semibold text-white shadow-brand transition hover:bg-primary-hover"
            >
              Testar grátis
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="dot-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-teal-300/30 blur-3xl" />
        <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-14 text-center sm:pt-20">
          <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-teal-200 bg-white/80 px-3 py-1 text-xs font-semibold text-teal-700 shadow-sm">
            <Sparkles size={13} />
            14 dias grátis · sem cartão de crédito
          </p>
          <h1 className="mx-auto mt-5 max-w-4xl text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-6xl">
            A rotina da sua clínica{" "}
            <span className="bg-gradient-to-r from-teal-500 to-emerald-600 bg-clip-text text-transparent">odontológica</span>{" "}
            em um só lugar
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-ink-muted">
            Agenda, ficha clínica, odontograma, orçamentos, financeiro e lembretes para o paciente. Simples para a
            recepção, completo para o dentista.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              to="/comecar"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-base font-semibold text-white shadow-brand transition hover:-translate-y-0.5 hover:bg-primary-hover"
            >
              Começar meu teste grátis
              <ArrowRight size={18} />
            </Link>
            <a
              href="#telas"
              className="rounded-xl border border-slate-200 bg-white px-6 py-3.5 text-base font-semibold shadow-sm transition hover:bg-slate-50"
            >
              Ver o sistema por dentro
            </a>
          </div>
          <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-ink-muted">
            {["Pronto em 2 minutos", "Cancele quando quiser", "Dados protegidos (LGPD)"].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check size={15} className="text-primary" />
                {t}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative mx-auto max-w-6xl px-4 pb-20">
          <BrowserFrame src="/landing/dashboard.webp" alt="Painel do MeuOdonto com consultas do dia e indicadores" url="meuodonto.com/dashboard" eager />
          <PhoneFrame
            src="/landing/app-paciente.webp"
            alt="App do paciente mostrando a próxima consulta"
            className="absolute -bottom-2 right-2 hidden w-[180px] md:block lg:right-[-10px] lg:w-[210px]"
          />
          <FloatingChip
            icon={<CalendarCheck size={18} />}
            title="Consulta confirmada"
            text="Helena confirmou pelo link do lembrete"
            className="absolute -left-2 top-1/3 hidden lg:flex"
          />
          <FloatingChip
            icon={<HandCoins size={18} />}
            title="Pagamento recebido"
            text="R$ 180,00 via Pix · Limpeza"
            className="absolute bottom-24 left-10 hidden md:flex"
          />
        </div>
      </section>

      {/* Faixa de confiança */}
      <section className="border-y border-slate-100 bg-slate-50/70">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 py-8 text-sm md:grid-cols-4">
          {[
            { icon: <MessageCircle size={18} />, t: "Lembrete por WhatsApp e e-mail" },
            { icon: <HandCoins size={18} />, t: "Pix, boleto e cartão" },
            { icon: <LockKeyhole size={18} />, t: "Acesso seguro por função" },
            { icon: <CloudUpload size={18} />, t: "Backup automático diário" },
          ].map((x) => (
            <div key={x.t} className="flex items-center gap-3 font-semibold text-ink">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-white text-primary shadow-sm ring-1 ring-slate-200">{x.icon}</span>
              {x.t}
            </div>
          ))}
        </div>
      </section>

      {/* Telas */}
      <section id="telas" className="scroll-mt-20 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <p className="text-center text-sm font-bold uppercase tracking-widest text-primary">Por dentro do sistema</p>
          <h2 className="mt-2 text-center text-3xl font-extrabold tracking-tight sm:text-4xl">
            Feito para o dia a dia do consultório
          </h2>
          <div className="mx-auto mt-8 flex max-w-3xl flex-wrap justify-center gap-2">
            {SHOWCASE.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={screen === s.id}
                onClick={() => setScreen(s.id)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
                  screen === s.id
                    ? "bg-ink text-white shadow-lg"
                    : "bg-slate-100 text-ink-muted hover:bg-slate-200 hover:text-ink"
                }`}
              >
                {s.icon}
                {s.tab}
              </button>
            ))}
          </div>

          <div className="mt-10 grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div key={current.id} className="animate-fade-in">
              <h3 className="text-2xl font-extrabold tracking-tight">{current.title}</h3>
              <p className="mt-3 text-ink-muted">{current.text}</p>
              <ul className="mt-6 flex flex-col gap-3">
                {current.bullets.map((b) => (
                  <li key={b} className="flex items-center gap-3 font-medium">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-primary-soft text-primary">
                      <Check size={14} strokeWidth={3} />
                    </span>
                    {b}
                  </li>
                ))}
              </ul>
              <Link
                to="/comecar"
                className="mt-8 inline-flex items-center gap-2 font-semibold text-primary hover:underline"
              >
                Testar com a minha clínica
                <ArrowRight size={16} />
              </Link>
            </div>
            <BrowserFrame
              key={current.id}
              src={current.img}
              video={"video" in current ? (current.video as string) : undefined}
              alt={current.title}
              url={current.url}
              className="animate-fade-in"
            />
          </div>
        </div>
      </section>

      {/* Recursos */}
      <section className="bg-slate-50/70 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">E tudo mais que a clínica precisa</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="group rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lift"
              >
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-teal-50 to-teal-100 text-primary ring-1 ring-teal-200/60">
                  {f.icon}
                </span>
                <h3 className="mt-4 font-bold">{f.title}</h3>
                <p className="mt-1 text-sm text-ink-muted">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* App do paciente */}
      <section className="overflow-hidden py-20">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 lg:grid-cols-2">
          <div className="relative order-2 mx-auto w-[260px] lg:order-1">
            <div className="absolute -inset-10 -z-10 rounded-full bg-teal-200/40 blur-3xl" />
            <PhoneVideo name="app-paciente" label="Paciente pedindo consulta pelo celular" />
          </div>
          <div className="order-1 lg:order-2">
            <p className="text-sm font-bold uppercase tracking-widest text-primary">App do paciente</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Seu paciente marca pelo celular</h2>
            <p className="mt-4 text-ink-muted">
              Ele escolhe o dentista, o tratamento e o horário livre; o pedido chega na agenda para a recepção aprovar.
              Também aprova orçamentos, confirma a consulta pelo lembrete e baixa receitas e exames.
            </p>
            <ul className="mt-6 flex flex-col gap-3">
              {["Com a marca e as cores da sua clínica", "Sem instalar nada: abre no navegador", "Horário fica reservado até a clínica confirmar"].map((b) => (
                <li key={b} className="flex items-center gap-3 font-medium">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-primary-soft text-primary">
                    <Check size={14} strokeWidth={3} />
                  </span>
                  {b}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Como funciona */}
      <section className="py-20">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 lg:grid-cols-2">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-primary">Como começar</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Sua clínica funcionando hoje</h2>
            <ol className="mt-8 flex flex-col gap-6">
              {STEPS.map((s) => (
                <li key={s.n} className="flex gap-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink text-sm font-extrabold text-white">
                    {s.n}
                  </span>
                  <span>
                    <span className="block font-bold">{s.title}</span>
                    <span className="block text-sm text-ink-muted">{s.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <BrowserFrame video="cadastro" alt="Cadastro da clínica com teste grátis em menos de um minuto" url="meuodonto.com/comecar" />
        </div>
      </section>

      {/* Planos */}
      <section id="planos" className="scroll-mt-20 bg-gradient-to-b from-slate-50/70 to-white py-20">
        <div className="mx-auto max-w-6xl px-4">
          <p className="text-center text-sm font-bold uppercase tracking-widest text-primary">Planos</p>
          <h2 className="mt-2 text-center text-3xl font-extrabold tracking-tight sm:text-4xl">Simples, pelo tamanho da equipe</h2>
          <p className="mt-3 text-center text-ink-muted">Todos os recursos em todos os planos. Muda só o número de dentistas.</p>
          <div className="mt-8 flex justify-center">
            <CycleToggle value={cycle} onChange={setCycle} />
          </div>
          <div className="mt-10">
            {plans.length ? (
              <PlanCards
                plans={plans}
                cycle={cycle}
                actionLabel={() => "Testar 14 dias grátis"}
                onPick={(p) => navigate(`/comecar?plano=${p.code}&ciclo=${cycle}`)}
              />
            ) : (
              <p className="text-center text-sm text-ink-soft">Carregando planos...</p>
            )}
          </div>
          <ul className="mx-auto mt-10 grid max-w-3xl gap-2 text-sm text-ink-muted sm:grid-cols-2">
            {PLAN_FEATURES.map((f) => (
              <li key={f} className="flex items-center gap-2">
                <Check size={15} className="text-primary" />
                {f}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Dúvidas */}
      <section id="duvidas" className="scroll-mt-20 py-20">
        <div className="mx-auto max-w-3xl px-4">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">Perguntas frequentes</h2>
          <div className="mt-8 flex flex-col gap-3">
            {FAQ.map((f) => (
              <details key={f.q} className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm open:shadow-card">
                <summary className="flex cursor-pointer list-none items-center justify-between font-bold [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span className="ml-4 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-ink-muted transition group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm text-ink-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Chamada final */}
      <section className="px-4 pb-20">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-teal-600 via-teal-700 to-emerald-800 px-6 py-14 text-center text-white shadow-pop sm:px-12">
          <div className="dot-grid absolute inset-0 opacity-30 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
          <div className="relative">
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Experimente com a sua clínica</h2>
            <p className="mx-auto mt-3 max-w-xl text-teal-50/90">
              14 dias com tudo liberado. Se gostar, escolha um plano; se não, é só não assinar.
            </p>
            <Link
              to="/comecar"
              className="mt-8 inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 font-bold text-teal-800 shadow-lg transition hover:-translate-y-0.5"
            >
              Criar a conta da minha clínica
              <ArrowRight size={18} />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-100 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-sm text-ink-muted sm:flex-row">
          <Logo size={26} />
          <p>
            © {new Date().getFullYear()} {BRAND} ·{" "}
            <Link to="/privacidade" className="hover:text-ink">
              Privacidade
            </Link>{" "}
            ·{" "}
            <Link to="/login" className="hover:text-ink">
              Entrar
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
