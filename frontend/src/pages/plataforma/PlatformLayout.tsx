import { useState } from "react";
import { Link, NavLink, Navigate, Outlet, useNavigate } from "react-router-dom";
import { Building2, Tags, KeyRound, LayoutGrid, LogOut, ShieldCheck } from "lucide-react";
import { useAuthStore } from "../../store/auth";
import { signOut } from "../../services/api";

import { ChangePasswordDialog } from "../../components/layout/ChangePasswordDialog";

/**
 * Área do administrador geral do SaaS: visual neutro, separado das clínicas,
 * porque aqui se gerencia clientes e não pacientes.
 */
export function PlatformLayout() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const [passwordOpen, setPasswordOpen] = useState(false);

  if (!user) return <Navigate to="/login" replace />;
  if (!user.isPlatformAdmin) return <Navigate to="/" replace />;

  const logout = () => void signOut().then(() => navigate("/login", { replace: true }));

  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link to="/plataforma" className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-ink text-white">
              <ShieldCheck size={18} />
            </span>
            <span>
              <span className="block text-sm font-bold leading-tight text-ink">Administração geral</span>
              <span className="block text-xs text-ink-muted">Clínicas-clientes da plataforma</span>
            </span>
          </Link>

          <nav className="flex items-center gap-1">
            <NavLink
              to="/plataforma"
              end
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${
                  isActive ? "bg-ink text-white" : "text-ink-muted hover:bg-canvas hover:text-ink"
                }`
              }
            >
              <Building2 size={15} />
              Clínicas
            </NavLink>
            <NavLink
              to="/plataforma/planos"
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${
                  isActive ? "bg-ink text-white" : "text-ink-muted hover:bg-canvas hover:text-ink"
                }`
              }
            >
              <Tags size={15} />
              Planos
            </NavLink>
            {user.roles.some((r) => r !== "PATIENT") ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-ink-muted hover:bg-canvas hover:text-ink"
              >
                <LayoutGrid size={15} />
                Minha clínica
              </Link>
            ) : null}
          </nav>

          <div className="flex items-center gap-2">
            <span className="hidden text-right text-xs text-ink-muted sm:block">
              <span className="block text-sm font-semibold text-ink">{user.name}</span>
              {user.email}
            </span>
            <button
              type="button"
              className="rounded-lg border border-line p-2 text-ink-muted hover:bg-canvas hover:text-ink"
              onClick={() => setPasswordOpen(true)}
              aria-label="Trocar senha"
              title="Trocar senha"
            >
              <KeyRound size={18} />
            </button>
            <button
              type="button"
              className="rounded-lg border border-line p-2 text-ink-muted hover:bg-danger-soft hover:text-danger"
              onClick={logout}
              aria-label="Sair"
              title="Sair"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
      <ChangePasswordDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  );
}
