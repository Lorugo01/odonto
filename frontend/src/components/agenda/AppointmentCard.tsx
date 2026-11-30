import { Link } from "react-router-dom";
import {
  Ban,
  BellRing,
  CalendarClock,
  Check,
  CircleCheckBig,
  Mail,
  MessageCircle,
  UserX,
  X,
} from "lucide-react";
import { Appointment } from "../../types";
import { btn } from "../../utils/buttonStyles";
import { StatusBadge } from "../ui";

const hourFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const sentFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export type CardActions = {
  setStatus: (a: Appointment, status: string, label: string) => void;
  reschedule: (a: Appointment) => void;
  cancel: (a: Appointment) => void;
  remind: (a: Appointment, channel: "email" | "whatsapp") => void;
};

/** Consulta na agenda, com as ações do dia a dia da recepção. */
export function AppointmentCard({
  a,
  busy,
  conflict,
  compact = false,
  hoverActions = false,
  showDentist = false,
  actions,
}: {
  a: Appointment;
  busy: boolean;
  conflict: boolean;
  compact?: boolean;
  /** Esconde os botões até passar o mouse (cartão estreito da semana). */
  hoverActions?: boolean;
  showDentist?: boolean;
  actions: CardActions;
}) {
  const active = a.status === "SCHEDULED" || a.status === "CONFIRMED";
  const future = new Date(a.startsAt).getTime() > Date.now();
  return (
    <div
      className={`group/card rounded-xl border p-2.5 transition-shadow hover:shadow-card ${
        conflict
          ? "border-danger/40 bg-danger-soft/60"
          : a.status === "CONFIRMED"
            ? "border-success/20 bg-success-soft/30"
            : a.status === "REQUESTED"
              ? "border-warning/30 bg-warning-soft/40"
              : "border-line/80 bg-surface"
      }`}
    >
      <div className="flex items-baseline gap-1.5">
        <span className="text-sm font-bold tabular-nums text-primary">{hourFmt.format(new Date(a.startsAt))}</span>
        {a.patient?.id ? (
          <Link to={`/pacientes/${a.patient.id}`} className="truncate text-sm font-medium text-ink hover:text-primary">
            {a.patient.name}
          </Link>
        ) : (
          <span className="truncate text-sm font-medium text-ink">{a.patient?.name}</span>
        )}
        {a.reminderSentAt ? (
          <span title={`Lembrete enviado em ${sentFmt.format(new Date(a.reminderSentAt))}`} className="ml-auto shrink-0 text-ink-soft">
            <BellRing size={12} />
          </span>
        ) : null}
      </div>
      <p className="truncate text-xs text-ink-muted" title={`${a.service.name} · ${a.professional.name}`}>
        {a.service.name}
        {showDentist ? ` · ${a.professional.name}` : ""}
      </p>
      {conflict ? <p className="mt-1 text-xs font-semibold text-danger">Choque de horário com {a.professional.name}</p> : null}
      <div className="mt-1.5">
        <StatusBadge status={a.status} />
      </div>
      {/* Na semana (cartão estreito) as ações aparecem ao passar o mouse. */}
      <div
        className={`flex flex-wrap items-center gap-1.5 ${
          hoverActions
            ? "max-h-0 overflow-hidden opacity-0 transition-all duration-150 group-hover/card:mt-1.5 group-hover/card:max-h-40 group-hover/card:opacity-100 group-focus-within/card:mt-1.5 group-focus-within/card:max-h-40 group-focus-within/card:opacity-100"
            : "mt-1.5"
        }`}
      >
        {a.status === "REQUESTED" ? (
          <>
            <button
              type="button"
              className={btn.successSm}
              disabled={busy}
              onClick={() => actions.setStatus(a, "SCHEDULED", "Solicitação aprovada.")}
            >
              <Check size={13} />
              Aprovar
            </button>
            <button
              type="button"
              className={btn.dangerSm}
              disabled={busy}
              onClick={() => actions.setStatus(a, "CANCELLED", "Solicitação recusada.")}
            >
              <X size={13} />
              Recusar
            </button>
          </>
        ) : null}
        {a.status === "SCHEDULED" ? (
          <button
            type="button"
            className={btn.successSm}
            disabled={busy}
            onClick={() => actions.setStatus(a, "CONFIRMED", "Consulta confirmada.")}
            title="Confirmar"
          >
            <Check size={13} />
            {compact ? null : "Confirmar"}
          </button>
        ) : null}
        {a.status === "CONFIRMED" ? (
          <button
            type="button"
            className={btn.primarySm}
            disabled={busy}
            onClick={() => actions.setStatus(a, "COMPLETED", "Consulta concluída.")}
            title="Concluir"
          >
            <CircleCheckBig size={13} />
            {compact ? null : "Concluir"}
          </button>
        ) : null}
        {active ? (
          <>
            <button
              type="button"
              className={btn.dangerSm}
              disabled={busy}
              onClick={() => actions.setStatus(a, "NO_SHOW", "Falta registrada.")}
              title="Registrar falta"
            >
              <UserX size={13} />
              {compact ? null : "Falta"}
            </button>
            <button type="button" className={btn.secondarySm} onClick={() => actions.reschedule(a)} title="Remarcar">
              <CalendarClock size={13} />
              {compact ? null : "Remarcar"}
            </button>
            <button type="button" className={btn.ghostSm} onClick={() => actions.cancel(a)} title="Cancelar consulta">
              <Ban size={13} />
              {compact ? null : "Cancelar"}
            </button>
          </>
        ) : null}
        {active && future ? (
          <>
            <button
              type="button"
              className={btn.ghostSm}
              disabled={busy}
              onClick={() => actions.remind(a, "whatsapp")}
              title="Lembrete pelo WhatsApp (com link de confirmação)"
            >
              <MessageCircle size={13} />
            </button>
            <button
              type="button"
              className={btn.ghostSm}
              disabled={busy}
              onClick={() => actions.remind(a, "email")}
              title="Enviar lembrete por e-mail agora"
            >
              <Mail size={13} />
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
