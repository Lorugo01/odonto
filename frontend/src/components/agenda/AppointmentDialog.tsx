import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, CalendarClock, Loader2 } from "lucide-react";
import { api } from "../../services/api";
import { Appointment } from "../../types";
import { btn } from "../../utils/buttonStyles";
import { toLocalISODate } from "../../utils/date";
import { maskPhone } from "../../utils/patient";
import { Dialog, Field, Input, Select, useToast } from "../ui";

type Pro = { id: string; name: string; specialty?: string | null };
type Treatment = { serviceId: string; name: string; durationMin: number };
type PatientOption = { id: string; name: string; email?: string; phone?: string | null; cpf?: string | null };
type Slot = { startsAt: string; endsAt: string; status: "free" | "busy" | "mine" };

const hourFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

export type AppointmentDialogMode =
  | { kind: "new"; date?: string; professionalId?: string; time?: string }
  | { kind: "reschedule"; appointment: Appointment };

/**
 * Marcação pela equipe (telefone, balcão) e remarcação de consultas.
 * Mostra os horários livres do expediente do dentista e aceita encaixe manual;
 * o backend recusa choque de horário do dentista ou do paciente.
 */
export function AppointmentDialog({
  mode,
  onClose,
  onSaved,
}: {
  mode: AppointmentDialogMode | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const reschedule = mode?.kind === "reschedule" ? mode.appointment : null;

  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [pros, setPros] = useState<Pro[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [search, setSearch] = useState("");
  const [patientId, setPatientId] = useState("");
  const [professionalId, setProfessionalId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(toLocalISODate(new Date()));
  const [slots, setSlots] = useState<Slot[]>([]);
  const [dayOpen, setDayOpen] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [picked, setPicked] = useState("");
  const [manualTime, setManualTime] = useState("");
  const [saving, setSaving] = useState(false);
  const [dayBlocks, setDayBlocks] = useState<Array<{ startsAt: string; endsAt: string; reason: string }>>([]);
  /** Horário clicado na grade: vira o slot escolhido assim que os horários carregam. */
  const wantedTime = useRef<string | null>(null);

  // Reinicia o formulário a cada abertura.
  useEffect(() => {
    if (!mode) return;
    setPicked("");
    setManualTime("");
    setSearch("");
    if (mode.kind === "reschedule") {
      const a = mode.appointment;
      setPatientId(a.patient?.id ?? "");
      setProfessionalId(a.professional.id ?? "");
      setServiceId(a.service.id ?? "");
      setDate(toLocalISODate(new Date(a.startsAt)));
      return;
    }
    setPatientId("");
    setServiceId("");
    setDate(mode.date ?? toLocalISODate(new Date()));
    wantedTime.current = mode.time ?? null;
    if (mode.professionalId) setProfessionalId(mode.professionalId);
    Promise.all([
      api.get<PatientOption[]>("/patients?status=ACTIVE").then((r) => setPatients(r.data)),
      api.get<Pro[]>("/catalog/professionals").then((r) => {
        setPros(r.data);
        setProfessionalId((current) =>
          mode.professionalId ?? (r.data.some((p) => p.id === current) ? current : r.data[0]?.id || ""),
        );
      }),
    ]).catch((e: unknown) => toast.error(e instanceof Error ? e.message : "Erro ao carregar dados"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (!mode || reschedule || !professionalId) return;
    api
      .get<Treatment[]>(`/treatments/offered?professionalId=${professionalId}`)
      .then((r) => {
        setTreatments(r.data);
        setServiceId((current) =>
          r.data.some((t) => t.serviceId === current) ? current : (r.data[0]?.serviceId ?? ""),
        );
      })
      .catch((e: unknown) => toast.error(e instanceof Error ? e.message : "Erro ao carregar tratamentos"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, professionalId]);

  useEffect(() => {
    if (!mode || !professionalId || !serviceId || !date) return;
    setLoadingSlots(true);
    setPicked("");
    api
      .get<{ open?: boolean; slots: Slot[]; blocks?: Array<{ startsAt: string; endsAt: string; reason: string }> }>(
        `/availability?professionalId=${professionalId}&serviceId=${serviceId}&date=${date}`,
      )
      .then((r) => {
        setSlots(r.data.slots);
        setDayOpen(r.data.open !== false);
        setDayBlocks(r.data.blocks ?? []);
        const wanted = wantedTime.current;
        if (wanted) {
          wantedTime.current = null;
          const match = r.data.slots.find(
            (s) => s.status === "free" && hourFmt.format(new Date(s.startsAt)) === wanted,
          );
          if (match) setPicked(match.startsAt);
          else setManualTime(wanted);
        }
      })
      .catch((e: unknown) => toast.error(e instanceof Error ? e.message : "Erro ao buscar horários"))
      .finally(() => setLoadingSlots(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, professionalId, serviceId, date]);

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.email ?? "").toLowerCase().includes(q) ||
        (digits.length >= 3 && ((p.phone ?? "").replace(/\D/g, "").includes(digits) || (p.cpf ?? "").includes(digits))),
    );
  }, [patients, search]);

  // Horário escolhido: o manual tem prioridade sobre o slot clicado.
  const startsAt = manualTime ? new Date(`${date}T${manualTime}:00`).toISOString() : picked;

  async function save() {
    if (!startsAt) {
      toast.error("Escolha um horário");
      return;
    }
    setSaving(true);
    try {
      if (reschedule) {
        await api.patch(`/appointments/${reschedule.id}`, { startsAt });
        toast.success("Consulta remarcada.");
      } else {
        if (!patientId) throw new Error("Escolha o paciente");
        if (!serviceId) throw new Error("Escolha o tratamento");
        await api.post("/appointments", { patientProfileId: patientId, professionalId, serviceId, startsAt });
        toast.success("Consulta agendada.");
      }
      onSaved();
      onClose();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={mode !== null}
      wide
      title={reschedule ? "Remarcar consulta" : "Nova consulta"}
      subtitle={
        reschedule
          ? `${reschedule.patient?.name ?? ""} · ${reschedule.service.name} · ${reschedule.professional.name}`
          : "Agendamento feito pela clínica já entra como agendado."
      }
      icon={reschedule ? <CalendarClock size={18} /> : <CalendarPlus size={18} />}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn.secondary} onClick={onClose}>
            Voltar
          </button>
          <button type="button" className={btn.primary} disabled={saving || !startsAt} onClick={save}>
            {saving ? <Loader2 size={15} className="animate-spin" /> : null}
            {reschedule ? "Remarcar" : "Agendar"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-4">
        {!reschedule ? (
          <>
            <Field label="Paciente">
              <Input
                placeholder="Buscar por nome, e-mail, telefone ou CPF"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </Field>
            <Select value={patientId} onChange={(e) => setPatientId(e.target.value)} aria-label="Paciente">
              <option value="">
                {filteredPatients.length ? "Selecione o paciente" : "Nenhum paciente encontrado"}
              </option>
              {filteredPatients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.phone ? ` · ${maskPhone(p.phone)}` : ""}
                </option>
              ))}
            </Select>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Dentista">
                <Select value={professionalId} onChange={(e) => setProfessionalId(e.target.value)}>
                  {pros.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.specialty ? ` · ${p.specialty}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tratamento">
                <Select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
                  {treatments.map((t) => (
                    <option key={t.serviceId} value={t.serviceId}>
                      {t.name} · {t.durationMin} min
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </>
        ) : null}

        <Field label="Dia">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>

        <div>
          <p className="mb-1.5 text-xs font-medium text-ink-muted">Horários do expediente</p>
          {loadingSlots ? (
            <p className="text-xs text-ink-soft">Buscando horários...</p>
          ) : !dayOpen ? (
            <p className="text-xs text-ink-soft">O dentista não atende neste dia. Use o encaixe abaixo, se preciso.</p>
          ) : slots.length === 0 ? (
            <p className="text-xs text-ink-soft">Sem horários neste dia.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {slots.map((s) => {
                const busy = s.status !== "free";
                const active = !manualTime && picked === s.startsAt;
                return (
                  <button
                    key={s.startsAt}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setManualTime("");
                      setPicked(s.startsAt);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
                      busy
                        ? "cursor-not-allowed border-line bg-canvas text-ink-soft line-through"
                        : active
                          ? "border-primary bg-primary text-white"
                          : "border-line bg-surface text-ink hover:border-primary/40 hover:bg-primary-soft/40"
                    }`}
                  >
                    {hourFmt.format(new Date(s.startsAt))}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {dayBlocks.length > 0 ? (
          <ul className="flex flex-col gap-1 text-xs text-ink-muted">
            {dayBlocks.map((b) => (
              <li key={b.startsAt} className="rounded-md bg-canvas px-2 py-1">
                Bloqueado {hourFmt.format(new Date(b.startsAt))}–{hourFmt.format(new Date(b.endsAt))}: {b.reason}
              </li>
            ))}
          </ul>
        ) : null}

        <Field label="Encaixe (horário manual, opcional)" className="w-48">
          <Input type="time" value={manualTime} onChange={(e) => setManualTime(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
