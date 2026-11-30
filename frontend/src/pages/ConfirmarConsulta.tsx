import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarCheck, CalendarX, Loader2, MapPin, Phone } from "lucide-react";
import { api } from "../services/api";
import { btn } from "../utils/buttonStyles";
import { ErrorState } from "../components/ui";

type Info = {
  status: string;
  startsAt: string;
  clinicName: string;
  clinicPhone: string | null;
  clinicAddress: string | null;
  timezone: string;
  professionalName: string;
  serviceName: string;
  patientFirstName: string;
  canAnswer: boolean;
};

/**
 * Destino do link do lembrete. Sem login: o token do link identifica a
 * consulta e só permite confirmar ou avisar que não vai.
 */
export default function ConfirmarConsulta() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"confirm" | "cancel" | null>(null);
  const [askCancel, setAskCancel] = useState(false);

  useEffect(() => {
    document.title = "Confirmar consulta";
    if (!token) {
      setError("Link incompleto. Abra o link da mensagem novamente.");
      return;
    }
    api
      .get<Info>(`/public/appointments/${token}`)
      .then((r) => setInfo(r.data))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Link inválido"));
  }, [token]);

  async function answer(action: "confirm" | "cancel") {
    setBusy(action);
    try {
      const { data } = await api.post<Info>(`/public/appointments/${token}`, { action });
      setInfo(data);
      setAskCancel(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Não foi possível responder");
    } finally {
      setBusy(null);
    }
  }

  const when = info
    ? new Intl.DateTimeFormat("pt-BR", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: info.timezone,
      }).format(new Date(info.startsAt))
    : "";

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6 shadow-card sm:p-8">
        {error ? <ErrorState message={error} /> : null}
        {!info && !error ? (
          <div className="flex justify-center py-8 text-ink-muted">
            <Loader2 className="animate-spin" />
          </div>
        ) : null}
        {info ? (
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-sm text-ink-muted">{info.clinicName}</p>
              <h1 className="text-xl font-bold text-ink">Olá, {info.patientFirstName}!</h1>
            </div>

            <div className="rounded-lg bg-canvas p-4">
              <p className="text-lg font-semibold text-ink first-letter:uppercase">{when}</p>
              <p className="text-sm text-ink-muted">
                {info.serviceName} · {info.professionalName}
              </p>
              {info.clinicAddress ? (
                <p className="mt-2 flex items-start gap-1.5 text-xs text-ink-muted">
                  <MapPin size={13} className="mt-0.5 shrink-0" />
                  {info.clinicAddress}
                </p>
              ) : null}
            </div>

            {info.status === "CONFIRMED" ? (
              <p className="flex items-center gap-2 rounded-lg bg-success-soft px-3 py-2 text-sm font-medium text-success">
                <CalendarCheck size={16} />
                Presença confirmada. Até lá!
              </p>
            ) : null}
            {info.status === "CANCELLED" ? (
              <p className="flex items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-sm font-medium text-ink-muted">
                <CalendarX size={16} />
                Consulta desmarcada. Para escolher outro horário, fale com a clínica.
              </p>
            ) : null}
            {!info.canAnswer && info.status !== "CANCELLED" && info.status !== "CONFIRMED" ? (
              <p className="text-sm text-ink-muted">Esta consulta não pode mais ser alterada por aqui.</p>
            ) : null}

            {info.canAnswer && !askCancel ? (
              <div className="flex flex-col gap-2">
                {info.status !== "CONFIRMED" ? (
                  <button
                    type="button"
                    className={`${btn.primaryLg} w-full`}
                    disabled={busy !== null}
                    onClick={() => void answer("confirm")}
                  >
                    {busy === "confirm" ? <Loader2 size={16} className="animate-spin" /> : <CalendarCheck size={16} />}
                    Confirmar presença
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`${btn.secondaryLg} w-full`}
                  disabled={busy !== null}
                  onClick={() => setAskCancel(true)}
                >
                  <CalendarX size={16} />
                  Não poderei ir
                </button>
              </div>
            ) : null}

            {askCancel ? (
              <div className="flex flex-col gap-2 rounded-lg border border-danger/30 bg-danger-soft/40 p-3">
                <p className="text-sm text-ink">O horário será liberado para outro paciente. Desmarcar?</p>
                <div className="flex gap-2">
                  <button type="button" className={btn.secondary} onClick={() => setAskCancel(false)}>
                    Voltar
                  </button>
                  <button
                    type="button"
                    className={btn.danger}
                    disabled={busy !== null}
                    onClick={() => void answer("cancel")}
                  >
                    {busy === "cancel" ? <Loader2 size={15} className="animate-spin" /> : null}
                    Desmarcar consulta
                  </button>
                </div>
              </div>
            ) : null}

            {info.clinicPhone ? (
              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                <Phone size={13} />
                Dúvidas: {info.clinicPhone}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
