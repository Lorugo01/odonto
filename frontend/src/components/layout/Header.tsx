import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, LogOut, Menu } from "lucide-react";
import { signOut } from "../../services/api";
import { ChangePasswordDialog } from "./ChangePasswordDialog";
import { ClinicSwitcher } from "./ClinicSwitcher";
import { useAuthStore } from "../../store/auth";
import { roleLabel } from "../../types";

export function Header({
  title,
  subtitle,
  onMenu,
}: {
  title: string;
  subtitle?: string;
  onMenu?: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const logout = () => void signOut().then(() => navigate("/login", { replace: true }));
  const roles = user?.roles ?? [];
  const initials = (user?.name ?? "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  return (
    <>
    <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line/70 bg-surface/80 px-3 py-3 backdrop-blur-md sm:px-6 sm:py-4 lg:px-8">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          className="shrink-0 rounded-lg border border-line p-2 text-ink-muted transition-colors hover:bg-canvas hover:text-ink md:hidden"
          onClick={onMenu}
          aria-label="Abrir menu"
        >
          <Menu size={18} />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-extrabold tracking-tight text-ink sm:text-2xl">{title}</h1>
          {subtitle ? (
            <p className="truncate text-xs text-ink-muted sm:text-sm">{subtitle}</p>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <ClinicSwitcher className="hidden lg:flex" />
        <div className="hidden text-right sm:block">
          <div className="text-sm font-semibold text-ink">{user?.name}</div>
          <div className="text-xs text-ink-muted">
            {user?.clinicName}
            {/* Mostra todos os papéis: um admin pode também atender como dentista. */}
            {roles.length > 0 ? ` · ${roles.map((r) => roleLabel[r] ?? r).join(" + ")}` : ""}
          </div>
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary to-primary-hover text-sm font-bold text-white shadow-brand ring-2 ring-surface">
          {initials || "?"}
        </span>
        <button
          type="button"
          className="rounded-xl border border-line bg-surface p-2.5 text-ink-muted transition-colors hover:bg-canvas hover:text-ink"
          onClick={() => setPasswordOpen(true)}
          aria-label="Trocar senha"
          title="Trocar senha"
        >
          <KeyRound size={18} />
        </button>
        <button
          type="button"
          className="rounded-xl border border-line bg-surface p-2.5 text-ink-muted transition-colors hover:border-danger/30 hover:bg-danger-soft hover:text-danger"
          onClick={logout}
          aria-label="Sair"
          title="Sair"
        >
          <LogOut size={18} />
        </button>
      </div>
    </header>
    {/* Fora do header: o backdrop-blur dele prenderia o modal fixo dentro da barra. */}
    <ChangePasswordDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </>
  );
}
