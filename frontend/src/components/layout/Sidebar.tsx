import { ReactNode, useMemo } from "react";
import { Link, NavLink } from "react-router-dom";
import {
  Building2,
  CalendarDays,
  CalendarPlus,
  CreditCard,
  FileText,
  Home,
  Receipt,
  LayoutDashboard,
  Palette,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useAuthStore } from "../../store/auth";
import { canManageCatalog, canManageTreatments, hasRole, isStaff } from "../../types";
import { ClinicMark } from "../brand/ClinicMark";
import { ToothMark } from "../brand/Logo";
import { ClinicSwitcher } from "./ClinicSwitcher";

type NavLinkItem = { to: string; label: string; icon: ReactNode; section?: string };

const iconProps = { size: 18, strokeWidth: 2 } as const;

export const patientLinks: NavLinkItem[] = [
  { to: "/inicio", label: "Início", icon: <Home {...iconProps} /> },
  { to: "/consultas", label: "Consultas", icon: <CalendarDays {...iconProps} /> },
  { to: "/agendar", label: "Solicitar", icon: <CalendarPlus {...iconProps} /> },
  { to: "/meus-orcamentos", label: "Orçamentos", icon: <Receipt {...iconProps} /> },
  { to: "/meus-documentos", label: "Documentos", icon: <FileText {...iconProps} /> },
];

/**
 * O menu é montado a partir dos papéis acumulados: quem é administrador e
 * dentista ao mesmo tempo vê os itens dos dois perfis.
 */
export function useNavLinks() {
  const user = useAuthStore((s) => s.user);
  return useMemo<NavLinkItem[]>(() => {
    if (!user || !isStaff(user)) return patientLinks;
    const day = "Dia a dia";
    const mgmt = "Gestão";
    const conf = "Configurações";
    const links: NavLinkItem[] = [
      { to: "/dashboard", label: "Dashboard", icon: <LayoutDashboard {...iconProps} />, section: day },
      { to: "/agenda", label: "Agenda", icon: <CalendarDays {...iconProps} />, section: day },
      { to: "/pacientes", label: "Pacientes", icon: <Users {...iconProps} />, section: day },
      { to: "/documentos", label: "Documentos", icon: <FileText {...iconProps} />, section: day },
    ];
    if (hasRole(user, "CLINIC_ADMIN", "RECEPTION")) {
      links.push({ to: "/financeiro", label: "Financeiro", icon: <Wallet {...iconProps} />, section: mgmt });
    }
    if (canManageTreatments(user)) {
      links.push({ to: "/tratamentos", label: "Tratamentos", icon: <Stethoscope {...iconProps} />, section: mgmt });
    }
    if (canManageCatalog(user)) {
      links.push({ to: "/equipe", label: "Equipe", icon: <UserCog {...iconProps} />, section: mgmt });
      links.push({ to: "/configuracoes", label: "Aparência", icon: <Palette {...iconProps} />, section: conf });
      links.push({ to: "/auditoria", label: "Auditoria", icon: <ShieldCheck {...iconProps} />, section: conf });
      if (user.roles?.includes("CLINIC_ADMIN")) {
        links.push({ to: "/assinatura", label: "Assinatura", icon: <CreditCard {...iconProps} />, section: conf });
      }
    }
    if (user.isPlatformAdmin) {
      links.push({ to: "/plataforma", label: "Plataforma", icon: <Building2 {...iconProps} />, section: conf });
    }
    return links;
  }, [user]);
}

function Brand() {
  const user = useAuthStore((s) => s.user);
  const name = user?.clinicName || user?.clinic?.name || "Clínica";
  const logoUrl = user?.clinic?.logoUrl;
  return (
    <>
      <div className="mb-6 flex items-center gap-3 rounded-2xl border border-line/70 bg-gradient-to-br from-primary-soft/60 to-surface p-2.5">
        <ClinicMark name={name} logoUrl={logoUrl} size={40} />
        <div className="min-w-0">
          <p className="truncate text-sm font-bold leading-tight text-ink">{name}</p>
          <p className="text-[11px] font-medium text-ink-muted">Clínica odontológica</p>
        </div>
      </div>
      {/* Em telas menores o cabeçalho não tem espaço: o seletor fica no menu. */}
      <ClinicSwitcher className="-mt-3 mb-5 lg:hidden" />
    </>
  );
}

export function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  const links = useNavLinks();
  let lastSection: string | undefined;
  return (
    <>
      {links.map((l, index) => {
        const heading = l.section && l.section !== lastSection ? l.section : null;
        lastSection = l.section;
        return (
          <div key={l.to}>
            {heading ? (
              <p className={`mb-1 px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-soft ${index === 0 ? "" : "mt-5"}`}>
                {heading}
              </p>
            ) : null}
            <NavLink
              to={l.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-all ${
                  isActive
                    ? "bg-primary-soft text-primary shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--brand)_15%,transparent)]"
                    : "text-ink-muted hover:bg-canvas hover:text-ink"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`absolute -left-4 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-primary transition-opacity ${
                      isActive ? "opacity-100" : "opacity-0"
                    }`}
                  />
                  <span className={isActive ? "text-primary" : "text-ink-soft group-hover:text-ink-muted"}>{l.icon}</span>
                  {l.label}
                </>
              )}
            </NavLink>
          </div>
        );
      })}
    </>
  );
}

/** Rodapé do menu: dias de teste (administrador) ou a assinatura do produto. */
function SidebarFooter() {
  const user = useAuthStore((s) => s.user);
  const billing = user?.billing;
  if (billing?.status === "TRIALING" && billing.trialDaysLeft != null && user?.roles?.includes("CLINIC_ADMIN")) {
    const pct = Math.max(4, Math.min(100, Math.round(((14 - billing.trialDaysLeft) / 14) * 100)));
    return (
      <Link
        to="/assinatura"
        className="block rounded-2xl bg-gradient-to-br from-primary to-primary-hover p-3.5 text-white shadow-brand transition-transform hover:-translate-y-0.5"
      >
        <p className="flex items-center gap-1.5 text-xs font-semibold text-white/80">
          <Sparkles size={13} />
          Teste grátis
        </p>
        <p className="mt-0.5 text-sm font-bold">
          {billing.trialDaysLeft} {billing.trialDaysLeft === 1 ? "dia restante" : "dias restantes"}
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/25">
          <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs font-semibold underline-offset-2 hover:underline">Escolher plano →</p>
      </Link>
    );
  }
  return (
    <div className="flex items-center gap-2 px-2 text-[11px] font-medium text-ink-soft">
      <ToothMark size={18} />
      Feito com MeuOdonto
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line/80 bg-surface/90 px-4 py-5 backdrop-blur md:flex">
      <Brand />
      <nav className="-mr-2 flex flex-1 flex-col gap-0.5 overflow-y-auto pr-2">
        <NavItems />
      </nav>
      <div className="pt-4">
        <SidebarFooter />
      </div>
    </aside>
  );
}

export function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 md:hidden">
      <button className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]" aria-label="Fechar menu" onClick={onClose} />
      <aside className="relative flex h-full w-72 max-w-[85vw] animate-fade-in flex-col border-r border-line bg-surface px-4 py-5 shadow-pop">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <Brand />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-canvas hover:text-ink"
            aria-label="Fechar menu"
          >
            <X size={18} />
          </button>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
          <NavItems onNavigate={onClose} />
        </nav>
        <div className="pt-4">
          <SidebarFooter />
        </div>
      </aside>
    </div>
  );
}

export function BottomNav() {
  const links = useNavLinks();
  // No celular só cabem 4 atalhos; o restante fica no menu lateral.
  const primary = links.slice(0, 4);
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-1 border-t border-line bg-surface/95 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgb(15_23_42/0.15)] backdrop-blur md:hidden">
      {primary.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold leading-tight transition-colors ${
              isActive ? "bg-primary-soft text-primary" : "text-ink-muted"
            }`
          }
        >
          {l.icon}
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}
