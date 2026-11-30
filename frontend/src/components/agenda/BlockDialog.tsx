import { useEffect, useState } from "react";
import { Ban, Loader2 } from "lucide-react";
import { api } from "../../services/api";
import { btn } from "../../utils/buttonStyles";
import { toLocalISODate } from "../../utils/date";
import { Dialog, Field, Input, Select, useToast } from "../ui";
import { AgendaPro, ScheduleBlock } from "./types";

const REASONS = ["Almoço", "Folga", "Feriado", "Curso", "Manutenção"];

/**
 * Bloqueia horários da agenda (folga, almoço, feriado). Quem gerencia a
 * clínica escolhe o dentista ou a clínica toda; o dentista bloqueia a própria.
 */
export function BlockDialog({
  open,
  pros,
  canPickAny,
  ownProfessionalId,
  defaultDate,
  onClose,
  onSaved,
}: {
  open: boolean;
  pros: AgendaPro[];
  canPickAny: boolean;
  ownProfessionalId: string | null;
  defaultDate: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [professionalId, setProfessionalId] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [startDate, setStartDate] = useState(defaultDate);
  const [endDate, setEndDate] = useState(defaultDate);
  const [from, setFrom] = useState("12:00");
  const [to, setTo] = useState("13:00");
  const [reason, setReason] = useState("Almoço");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProfessionalId(canPickAny ? "" : (ownProfessionalId ?? ""));
    setAllDay(false);
    setStartDate(defaultDate);
    setEndDate(defaultDate);
    setFrom("12:00");
    setTo("13:00");
    setReason("Almoço");
  }, [open, canPickAny, ownProfessionalId, defaultDate]);

  async function save() {
    let startsAt: Date;
    let endsAt: Date;
    if (allDay) {
      startsAt = new Date(`${startDate}T00:00:00`);
      endsAt = new Date(`${endDate}T00:00:00`);
      endsAt.setDate(endsAt.getDate() + 1);
    } else {
      startsAt = new Date(`${startDate}T${from}:00`);
      endsAt = new Date(`${startDate}T${to}:00`);
    }
    if (!(endsAt > startsAt)) return toast.error("O fim precisa ser depois do início");
    if (!reason.trim()) return toast.error("Informe o motivo");
    setSaving(true);
    try {
      const { data } = await api.post<{ block: ScheduleBlock; conflicts: Array<{ startsAt: string; patientName: string }> }>(
        "/schedule-blocks",
        {
          professionalId: professionalId || undefined,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          reason: reason.trim(),
        },
      );
      toast.success("Horário bloqueado.");
      if (data.conflicts.length) {
        toast.info(
          `${data.conflicts.length} ${data.conflicts.length === 1 ? "consulta já marcada" : "consultas já marcadas"} nesse período (${data.conflicts
            .slice(0, 3)
            .map((c) => c.patientName)
            .join(", ")}). Remarque se precisar.`,
        );
      }
      onSaved();
      onClose();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível bloquear");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      title="Bloquear horário"
      subtitle="Ninguém consegue marcar consulta no período bloqueado."
      icon={<Ban size={18} />}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn.secondary} onClick={onClose}>
            Voltar
          </button>
          <button type="button" className={btn.primary} disabled={saving} onClick={save}>
            {saving ? <Loader2 size={15} className="animate-spin" /> : null}
            Bloquear
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-4">
        {canPickAny ? (
          <Field label="Agenda">
            <Select value={professionalId} onChange={(e) => setProfessionalId(e.target.value)}>
              <option value="">Clínica toda</option>
              {pros.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <Field label="Motivo">
          <Input value={reason} maxLength={80} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <div className="-mt-1 flex flex-wrap gap-1.5">
          {REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setReason(r);
                if (r === "Feriado" || r === "Folga") setAllDay(true);
              }}
              className={`rounded-full border px-2.5 py-0.5 text-xs ${
                reason === r ? "border-primary bg-primary-soft text-primary" : "border-line text-ink-muted hover:text-ink"
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
          Dia inteiro
        </label>

        {allDay ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="De">
              <Input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (e.target.value > endDate) setEndDate(e.target.value);
                }}
              />
            </Field>
            <Field label="Até">
              <Input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
            </Field>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            <Field label="Dia">
              <Input type="date" value={startDate} min={toLocalISODate(new Date())} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
            <Field label="Das">
              <Input type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Até">
              <Input type="time" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
        )}
      </div>
    </Dialog>
  );
}
