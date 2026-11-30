import { useEffect, useState } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { AlertTriangle, ShieldCheck, Sparkles } from "lucide-react";
import { api } from "../../services/api";
import { Usuario, homePath } from "../../types";
import { Header } from "./Header";
import { BottomNav, MobileDrawer, Sidebar } from "./Sidebar";
import { useAuthStore } from "../../store/auth";

const titles: Record<string, { title: string; subtitle?: string }> = {
  "/dashboard": { title: "Dashboard", subtitle: "Indicadores do dia e da semana" },
  "/agenda": { title: "Agenda", subtitle: "Consultas da clínica" },
  "/pacientes": { title: "Pacientes", subtitle: "Cadastro e fichas" },
  "/documentos": { title: "Documentos", subtitle: "Receitas e arquivos" },
  "/financeiro": { title: "Financeiro", subtitle: "Caixa do dia e valores a receber" },
  "/tratamentos": { title: "Tratamentos", subtitle: "Catálogo da clínica e o que cada dentista atende" },
  "/equipe": { title: "Equipe", subtitle: "Acessos e permissões por usuário" },
  "/configuracoes": { title: "Aparência", subtitle: "Logo, cores e dados do cliente" },
  "/auditoria": { title: "Auditoria", subtitle: "Quem fez o quê e quando" },
  "/assinatura": { title: "Assinatura", subtitle: "Plano, faturas e pagamento do MeuOdonto" },
  "/inicio": { title: "Início", subtitle: "Sua próxima consulta" },
  "/consultas": { title: "Consultas", subtitle: "Histórico e status" },
  "/agendar": { title: "Solicitar consulta", subtitle: "Escolha o profissional e o tratamento" },
  "/meus-documentos": { title: "Documentos", subtitle: "Arquivos da clínica" },
  "/meus-orcamentos": { title: "Orçamentos", subtitle: "Propostas de tratamento para você aprovar" },
};

export function AppLayout() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const clinicName = useAuthStore((s) => s.user?.clinicName);
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  // Atualiza a situação da assinatura (dias de teste, bloqueio) ao abrir o app.
  useEffect(() => {
    api
      .get<Usuario>("/auth/me")
      .then((r) => setUser(r.data))
      .catch(() => undefined);
  }, [setUser]);
  const meta =
    titles[location.pathname] ??
    (location.pathname.startsWith("/pacientes/")
      ? { title: "Ficha do paciente", subtitle: "Ficha, odontograma, plano e documentos" }
      : { title: clinicName || "Clínica" });

  useEffect(() => {
    const clinic = clinicName || "Clínica";
    document.title = `${meta.title} · ${clinic}`;
  }, [meta.title, clinicName]);

  // Clínica bloqueada: só a tela de assinatura (admin) ou o aviso de pausa.
  if (user?.billing?.blocked && !user.isPlatformAdmin && location.pathname !== "/assinatura") {
    return <Navigate to={homePath(user)} replace />;
  }

  return (
    <div className="app-canvas flex min-h-screen">
      <Sidebar />
      <MobileDrawer open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header title={meta.title} subtitle={meta.subtitle} onMenu={() => setMenuOpen(true)} />
        <main className="flex-1 overflow-auto p-3 pb-24 sm:p-6 md:pb-8 lg:px-8">
          <PlatformAccessBanner />
          <BillingBanner />
          <Outlet />
        </main>
      </div>
      <BottomNav />
    </div>
  );
}

/** Lembra o gestor de que está dentro de uma clínica de cliente (acesso registrado). */
function PlatformAccessBanner() {
  const user = useAuthStore((s) => s.user);
  if (!user?.platformAccess) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary-soft/40 px-3 py-2 text-sm">
      <ShieldCheck size={16} className="text-primary" />
      <span className="flex-1 text-ink">
        Você está em <strong>{user.clinicName}</strong> como gestor da plataforma, com acesso total. O acesso fica
        registrado na auditoria da clínica.
      </span>
      <Link to="/plataforma" className="font-medium text-primary hover:text-primary-hover">
        Voltar ao gestor
      </Link>
    </div>
  );
}

/** Aviso de teste grátis / pagamento em atraso, só para o administrador. */
function BillingBanner() {
  const user = useAuthStore((s) => s.user);
  const location = useLocation();
  const billing = user?.billing;
  if (!billing || !user?.roles?.includes("CLINIC_ADMIN") || location.pathname === "/assinatura") return null;
  if (billing.status === "TRIALING" && billing.trialDaysLeft != null) {
    const urgent = billing.trialDaysLeft <= 3;
    return (
      <div
        className={`mb-4 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
          urgent ? "border-warning/40 bg-warning-soft/40" : "border-primary/30 bg-primary-soft/40"
        }`}
      >
        <Sparkles size={16} className={urgent ? "text-warning" : "text-primary"} />
        <span className="flex-1 text-ink">
          Teste grátis: {billing.trialDaysLeft} {billing.trialDaysLeft === 1 ? "dia restante" : "dias restantes"}.
        </span>
        <Link to="/assinatura" className="font-semibold text-primary hover:underline">
          Escolher plano
        </Link>
      </div>
    );
  }
  if (billing.status === "PAST_DUE") {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm">
        <AlertTriangle size={16} className="text-danger" />
        <span className="flex-1 text-danger">Pagamento da assinatura em atraso. Regularize para evitar a pausa do acesso.</span>
        <Link to="/assinatura" className="font-semibold text-danger hover:underline">
          Ver fatura
        </Link>
      </div>
    );
  }
  return null;
}
