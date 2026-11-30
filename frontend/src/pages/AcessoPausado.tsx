import { PauseCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { signOut } from "../services/api";
import { useAuthStore } from "../store/auth";
import { btn } from "../utils/buttonStyles";

/** Equipe e pacientes de clínica com assinatura vencida. */
export default function AcessoPausado() {
  const navigate = useNavigate();
  const clinicName = useAuthStore((s) => s.user?.clinicName) || "A clínica";
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-8 text-center shadow-card">
        <PauseCircle size={40} className="mx-auto text-warning" />
        <h1 className="mt-3 text-xl font-bold text-ink">Acesso temporariamente pausado</h1>
        <p className="mt-2 text-sm text-ink-muted">
          {clinicName} está com o acesso ao sistema pausado. Os dados estão guardados e voltam assim que o
          administrador da clínica regularizar a assinatura.
        </p>
        <button
          type="button"
          className={`${btn.secondary} mt-6`}
          onClick={() => void signOut().then(() => navigate("/login", { replace: true }))}
        >
          Sair
        </button>
      </div>
    </div>
  );
}
