import { useState } from "react";
import { Building2, Loader2 } from "lucide-react";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import { Usuario, roleLabel } from "../../types";

/**
 * Seletor da clínica ativa, para quem tem acesso a mais de uma (paciente
 * atendido em duas clínicas, dentista que trabalha em duas). A escolha fica
 * gravada na sessão e é mantida ao renovar o login.
 */
export function ClinicSwitcher({ className = "" }: { className?: string }) {
  const user = useAuthStore((s) => s.user);
  const [busy, setBusy] = useState(false);
  const memberships = user?.memberships ?? [];
  if (!user || memberships.length < 2) return null;

  async function change(clinicId: string) {
    if (!user || clinicId === user.clinicId) return;
    setBusy(true);
    try {
      const { data } = await api.post<{ token: string; user: Usuario }>("/auth/switch-clinic", { clinicId });
      const store = useAuthStore.getState();
      store.setToken(data.token);
      store.setUser(data.user);
      // Recarrega do início: cada clínica tem a sua agenda, pacientes e permissões.
      window.location.assign("/");
    } catch {
      setBusy(false);
    }
  }

  return (
    <label className={`relative flex items-center ${className}`}>
      <span className="sr-only">Clínica</span>
      {busy ? (
        <Loader2 size={15} className="pointer-events-none absolute left-2.5 animate-spin text-ink-muted" />
      ) : (
        <Building2 size={15} className="pointer-events-none absolute left-2.5 text-ink-muted" />
      )}
      <select
        value={user.clinicId}
        disabled={busy}
        onChange={(e) => void change(e.target.value)}
        className="max-w-[14rem] truncate rounded-xl border border-line bg-surface py-2 pl-8 pr-7 text-sm font-medium text-ink transition-colors hover:bg-canvas focus:outline-none focus:ring-2 focus:ring-primary/30"
        title="Trocar de clínica"
      >
        {memberships.map((m) => (
          <option key={m.clinicId} value={m.clinicId}>
            {m.clinicName}
            {m.roles?.length ? ` · ${m.roles.map((r) => roleLabel[r] ?? r).join(" + ")}` : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
