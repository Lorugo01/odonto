import { Fragment, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Ban,
  BellRing,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns3,
  LayoutList,
  MessageSquare,
  Plus,
  X,
} from "lucide-react";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";
import { Appointment, hasRole } from "../types";
import { btn } from "../utils/buttonStyles";
import { addDays, localDateKey, startOfToday, toLocalISODate } from "../utils/date";
import { AppointmentDialog, AppointmentDialogMode } from "../components/agenda/AppointmentDialog";
import { AppointmentCard, CardActions } from "../components/agenda/AppointmentCard";
import { BlockDialog } from "../components/agenda/BlockDialog";
import { AgendaPro, ScheduleBlock, blockHits, blockRange } from "../components/agenda/types";
import {
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  SkeletonRows,
  useToast,
} from "../components/ui";

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : true,
  );

  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    onChange();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [query]);

  return matches;
}

const requestFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const ACTIVE = ["REQUESTED", "SCHEDULED", "CONFIRMED"];
const SLOT_MIN = 30;

type View = "semana" | "dia";

const upperFirst = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function minutesLabel(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export default function Agenda() {
  const wide = useMediaQuery("(min-width: 768px)");
  const toast = useToast();
  const user = useAuthStore((s) => s.user);
  const manages = hasRole(user, "CLINIC_ADMIN", "RECEPTION");

  const [anchor, setAnchor] = useState(startOfToday);
  const [view, setView] = useState<View>("semana");
  const [proFilter, setProFilter] = useState("");
  const [pros, setPros] = useState<AgendaPro[]>([]);
  const [items, setItems] = useState<Appointment[]>([]);
  const [blocks, setBlocks] = useState<ScheduleBlock[]>([]);
  const [requests, setRequests] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<AppointmentDialogMode | null>(null);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [removingBlock, setRemovingBlock] = useState<ScheduleBlock | null>(null);

  const ownPro = pros.find((p) => p.userId === user?.id) ?? null;
  // Dentista sem papel administrativo vê só a própria agenda.
  const visiblePros = manages ? pros : ownPro ? [ownPro] : [];
  const effectiveView: View = wide ? view : "semana";

  const range = useMemo(() => {
    const from = new Date(anchor);
    const days = !wide || view === "dia" ? 1 : 7;
    const to = addDays(anchor, days - 1);
    to.setHours(23, 59, 59, 999);
    return { from, to, days };
  }, [anchor, wide, view]);

  useEffect(() => {
    api
      .get<AgendaPro[]>("/catalog/professionals")
      .then((r) => setPros(r.data))
      .catch(() => setPros([]));
  }, []);

  async function load() {
    const qs = `from=${range.from.toISOString()}&to=${range.to.toISOString()}`;
    const [appts, blk] = await Promise.all([
      api.get<Appointment[]>(`/appointments?${qs}${proFilter ? `&professionalId=${proFilter}` : ""}`),
      api.get<ScheduleBlock[]>(`/schedule-blocks?${qs}`),
    ]);
    setItems(appts.data);
    setBlocks(blk.data);
  }

  /** Solicitações pendentes não têm recorte por data: vêm em endpoint próprio. */
  async function loadRequests() {
    const { data } = await api.get<Appointment[]>("/appointments/requests");
    setRequests(data);
  }

  const reload = () => Promise.all([load(), loadRequests()]);

  useEffect(() => {
    setLoading(true);
    setError("");
    reload()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar agenda"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.from.toISOString(), range.to.toISOString(), proFilter]);

  async function setStatus(id: string, status: string, label: string) {
    setDecidingId(id);
    try {
      await api.patch(`/appointments/${id}`, { status });
      await reload();
      toast.success(label);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível atualizar a consulta");
    } finally {
      setDecidingId(null);
    }
  }

  async function remind(a: Appointment, channel: "email" | "whatsapp") {
    // A aba do WhatsApp abre antes da resposta para o navegador não bloquear.
    const tab = channel === "whatsapp" ? window.open("", "_blank") : null;
    setDecidingId(a.id);
    try {
      const { data } = await api.post<{ url?: string; phone?: string | null; mailConfigured?: boolean }>(
        `/appointments/${a.id}/remind`,
        { channel },
      );
      if (channel === "whatsapp" && data.url) {
        if (tab) tab.location.href = data.url;
        else window.open(data.url, "_blank");
        if (!data.phone) toast.info("Paciente sem celular na ficha: escolha o contato no WhatsApp.");
      } else {
        toast.success(
          data.mailConfigured === false
            ? "Lembrete gerado (sem SMTP: o e-mail aparece no log da API)."
            : "Lembrete enviado para o e-mail do paciente.",
        );
      }
      await load();
    } catch (e: unknown) {
      tab?.close();
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar o lembrete");
    } finally {
      setDecidingId(null);
    }
  }

  async function removeBlock() {
    if (!removingBlock) return;
    try {
      await api.delete(`/schedule-blocks/${removingBlock.id}`);
      toast.success("Bloqueio removido.");
      setRemovingBlock(null);
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível remover");
    }
  }

  const actions: CardActions = {
    setStatus: (a, status, label) => void setStatus(a.id, status, label),
    reschedule: (a) => setDialog({ kind: "reschedule", appointment: a }),
    cancel: (a) => setCancelling(a),
    remind: (a, channel) => void remind(a, channel),
  };

  // Consultas ativas do mesmo dentista que se sobrepõem (ex.: dados importados ou encaixes antigos).
  const conflicting = useMemo(() => {
    const active = items.filter((a) => ACTIVE.includes(a.status));
    const ids = new Set<string>();
    for (const a of active) {
      const aStart = new Date(a.startsAt).getTime();
      const aEnd = a.endsAt ? new Date(a.endsAt).getTime() : aStart;
      for (const b of active) {
        if (a.id === b.id || !a.professional.id || a.professional.id !== b.professional.id) continue;
        const bStart = new Date(b.startsAt).getTime();
        const bEnd = b.endsAt ? new Date(b.endsAt).getTime() : bStart;
        if (aStart < bEnd && bStart < aEnd) ids.add(a.id);
      }
    }
    return ids;
  }, [items]);

  const days = Array.from({ length: range.days }).map((_, i) => addDays(range.from, i));
  const todayKey = toLocalISODate(startOfToday());
  const step = range.days;

  const rangeLabel =
    range.days > 1
      ? `${range.from.toLocaleDateString("pt-BR")} – ${range.to.toLocaleDateString("pt-BR")}`
      : upperFirst(range.from.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }));

  return (
    <div className="flex flex-col gap-4">
      {requests.length > 0 ? (
        <Card className="border-warning/40 bg-warning-soft/30">
          <CardHeader
            title="Solicitações aguardando resposta"
            subtitle="O horário fica reservado até você aprovar ou recusar."
            icon={<BellRing size={18} />}
          />
          <ul className="divide-y divide-line">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-sm font-bold tabular-nums text-ink">{requestFmt.format(new Date(r.startsAt))}</span>
                    {r.patient?.id ? (
                      <Link to={`/pacientes/${r.patient.id}`} className="text-sm font-medium text-ink hover:text-primary">
                        {r.patient.name}
                      </Link>
                    ) : (
                      <span className="text-sm font-medium text-ink">{r.patient?.name}</span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted">
                    {r.service.name} · {r.professional.name}
                  </p>
                  {r.patientNote ? (
                    <p className="mt-1 flex items-start gap-1.5 text-xs italic text-ink-muted">
                      <MessageSquare size={12} className="mt-0.5 shrink-0" />
                      {r.patientNote}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    className={btn.successSm}
                    disabled={decidingId === r.id}
                    onClick={() => setStatus(r.id, "SCHEDULED", "Solicitação aprovada.")}
                  >
                    <Check size={13} />
                    Aprovar
                  </button>
                  <button
                    type="button"
                    className={btn.dangerSm}
                    disabled={decidingId === r.id}
                    onClick={() => setStatus(r.id, "CANCELLED", "Solicitação recusada.")}
                  >
                    <X size={13} />
                    Recusar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button type="button" className={btn.secondary} onClick={() => setAnchor(addDays(anchor, -step))} aria-label="Anterior">
              <ChevronLeft size={16} />
            </button>
            <button type="button" className={btn.secondary} onClick={() => setAnchor(addDays(anchor, step))} aria-label="Próximo">
              <ChevronRight size={16} />
            </button>
            <button type="button" className={btn.ghostSm} onClick={() => setAnchor(startOfToday())}>
              Hoje
            </button>
            <span className="flex items-center gap-2 font-semibold text-ink">
              <CalendarDays size={16} className="text-primary" />
              {rangeLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {manages && pros.length > 1 ? (
              <select
                value={proFilter}
                onChange={(e) => setProFilter(e.target.value)}
                className="rounded-lg border border-line bg-surface px-2 py-2 text-sm text-ink"
                aria-label="Filtrar por dentista"
              >
                <option value="">Todos os dentistas</option>
                {pros.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : null}
            {wide ? (
              <div className="flex rounded-lg border border-line p-0.5">
                <button
                  type="button"
                  aria-pressed={view === "semana"}
                  onClick={() => setView("semana")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                    view === "semana" ? "bg-primary-soft text-primary" : "text-ink-muted"
                  }`}
                >
                  <LayoutList size={14} />
                  Semana
                </button>
                <button
                  type="button"
                  aria-pressed={view === "dia"}
                  onClick={() => setView("dia")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                    view === "dia" ? "bg-primary-soft text-primary" : "text-ink-muted"
                  }`}
                >
                  <Columns3 size={14} />
                  Dia por dentista
                </button>
              </div>
            ) : null}
            <button type="button" className={btn.secondary} onClick={() => setBlocking(true)}>
              <Ban size={16} />
              Bloquear
            </button>
            <button
              type="button"
              className={btn.primary}
              onClick={() => setDialog({ kind: "new", date: toLocalISODate(anchor), professionalId: proFilter || undefined })}
            >
              <CalendarPlus size={16} />
              Nova consulta
            </button>
          </div>
        </div>
      </Card>

      {error ? <ErrorState message={error} /> : null}

      {loading ? (
        <SkeletonRows rows={4} />
      ) : effectiveView === "dia" ? (
        <DayGrid
          day={range.from}
          pros={proFilter ? visiblePros.filter((p) => p.id === proFilter) : visiblePros}
          items={items}
          blocks={blocks}
          conflicting={conflicting}
          decidingId={decidingId}
          actions={actions}
          onSlot={(professionalId, time) =>
            setDialog({ kind: "new", date: toLocalISODate(range.from), professionalId, time })
          }
          onBlock={setRemovingBlock}
        />
      ) : (
        <div className={`grid gap-3 ${range.days === 7 ? "grid-cols-7" : "grid-cols-1"}`}>
          {days.map((day) => {
            const key = toLocalISODate(day);
            const dayItems = items.filter((a) => localDateKey(a.startsAt) === key);
            const dayEnd = addDays(day, 1);
            const dayBlocks = blocks.filter((b) => blockHits(b, proFilter || null, day, dayEnd));
            const isToday = key === todayKey;
            return (
              <div
                key={key}
                className={`flex min-h-[150px] flex-col rounded-xl border bg-surface p-3 shadow-card ${
                  isToday ? "border-primary/40 ring-1 ring-primary/20" : "border-line"
                }`}
              >
                <div className="-mx-3 -mt-3 mb-2 flex items-center justify-between rounded-t-xl border-b border-line bg-slate-50 px-3 py-2">
                  <button
                    type="button"
                    className={`text-xs font-semibold uppercase hover:text-primary ${isToday ? "text-primary" : "text-ink-muted"}`}
                    title="Ver o dia por dentista"
                    onClick={() => {
                      setAnchor(day);
                      if (wide) setView("dia");
                    }}
                  >
                    {day.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit" })}
                  </button>
                  {dayItems.length > 0 ? (
                    <span className="rounded-full bg-canvas px-1.5 text-xs font-medium text-ink-muted">{dayItems.length}</span>
                  ) : null}
                </div>

                {dayBlocks.map((b) => (
                  <BlockChip key={b.id} block={b} day={day} onRemove={() => setRemovingBlock(b)} />
                ))}

                {dayItems.length === 0 ? (
                  <p className="my-auto text-center text-xs text-ink-soft">Sem consultas</p>
                ) : (
                  <ul className="flex flex-col gap-2.5">
                    {dayItems.map((a) => (
                      <li key={a.id}>
                        <AppointmentCard
                          a={a}
                          busy={decidingId === a.id}
                          conflict={conflicting.has(a.id)}
                          compact={range.days === 7}
                          hoverActions={range.days === 7}
                          showDentist={range.days === 1 && !proFilter}
                          actions={actions}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!loading && !error && items.length === 0 && effectiveView === "semana" ? (
        <Card>
          <EmptyState
            icon={<CalendarDays size={28} />}
            title="Nenhuma consulta no período"
            description="Navegue entre as semanas ou use Nova consulta."
          />
        </Card>
      ) : null}

      <AppointmentDialog mode={dialog} onClose={() => setDialog(null)} onSaved={() => void reload()} />

      <BlockDialog
        open={blocking}
        pros={pros}
        canPickAny={manages}
        ownProfessionalId={ownPro?.id ?? null}
        defaultDate={toLocalISODate(anchor)}
        onClose={() => setBlocking(false)}
        onSaved={() => void load()}
      />

      <ConfirmDialog
        open={cancelling !== null}
        title="Cancelar consulta?"
        description={
          cancelling
            ? `${cancelling.patient?.name ?? "Paciente"} · ${requestFmt.format(new Date(cancelling.startsAt))}. O horário volta a ficar livre.`
            : undefined
        }
        confirmLabel="Cancelar consulta"
        busy={cancelling !== null && decidingId === cancelling.id}
        onCancel={() => setCancelling(null)}
        onConfirm={() => {
          if (!cancelling) return;
          void setStatus(cancelling.id, "CANCELLED", "Consulta cancelada.").then(() => setCancelling(null));
        }}
      />

      <ConfirmDialog
        open={removingBlock !== null}
        title="Remover bloqueio?"
        description={
          removingBlock
            ? `${removingBlock.reason} · ${removingBlock.professionalName ?? "clínica toda"} · ${requestFmt.format(new Date(removingBlock.startsAt))}. O horário volta a aceitar consultas.`
            : undefined
        }
        confirmLabel="Remover bloqueio"
        onCancel={() => setRemovingBlock(null)}
        onConfirm={() => void removeBlock()}
      />
    </div>
  );
}

function BlockChip({ block, day, onRemove }: { block: ScheduleBlock; day: Date; onRemove: () => void }) {
  return (
    <div className="mb-2 flex items-start gap-1.5 rounded-lg border border-dashed border-line bg-canvas px-2 py-1 text-xs text-ink-muted">
      <Ban size={12} className="mt-0.5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="font-semibold text-ink">{block.reason}</span> · {blockRange(block, day)}
        <span className="block truncate">{block.professionalName ?? "Clínica toda"}</span>
      </span>
      <button type="button" className="shrink-0 hover:text-danger" title="Remover bloqueio" onClick={onRemove}>
        <X size={12} />
      </button>
    </div>
  );
}

/** Grade do dia: uma coluna por dentista; clicar num horário vago abre a marcação. */
function DayGrid({
  day,
  pros,
  items,
  blocks,
  conflicting,
  decidingId,
  actions,
  onSlot,
  onBlock,
}: {
  day: Date;
  pros: AgendaPro[];
  items: Appointment[];
  blocks: ScheduleBlock[];
  conflicting: Set<string>;
  decidingId: string | null;
  actions: CardActions;
  onSlot: (professionalId: string, time: string) => void;
  onBlock: (b: ScheduleBlock) => void;
}) {
  const weekday = day.getDay();
  const open = pros.map((p) => p.hours.find((h) => h.weekday === weekday)).filter((h) => h?.enabled);
  const startMin = Math.min(8 * 60, ...open.map((h) => h!.startMin));
  const endMin = Math.max(18 * 60, ...open.map((h) => h!.endMin));
  const rows: number[] = [];
  for (let m = Math.floor(startMin / SLOT_MIN) * SLOT_MIN; m < endMin; m += SLOT_MIN) rows.push(m);

  // Consultas fora da grade (ex.: encaixe às 7h) entram na primeira/última linha.
  const rowOf = (iso: string) => {
    const d = new Date(iso);
    const m = d.getHours() * 60 + d.getMinutes();
    const idx = Math.floor((m - rows[0]) / SLOT_MIN);
    return Math.max(0, Math.min(rows.length - 1, idx));
  };
  const at = (min: number) => {
    const d = new Date(day);
    d.setHours(0, min, 0, 0);
    return d;
  };
  const now = Date.now();

  if (pros.length === 0) {
    return (
      <Card>
        <EmptyState icon={<CalendarDays size={28} />} title="Nenhum dentista cadastrado" description="Cadastre a equipe em Equipe." />
      </Card>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-card">
      <div
        className="grid min-w-full"
        style={{ gridTemplateColumns: `56px repeat(${pros.length}, minmax(200px, 1fr))` }}
      >
        <div className="sticky left-0 z-10 border-b border-line bg-slate-50" />
        {pros.map((p) => {
          const h = p.hours.find((x) => x.weekday === weekday);
          return (
            <div key={p.id} className="border-b border-l border-line bg-slate-50 px-3 py-2">
              <p className="truncate text-sm font-semibold text-ink">{p.name}</p>
              <p className="text-xs text-ink-soft">
                {h?.enabled ? `${minutesLabel(h.startMin)}–${minutesLabel(h.endMin)}` : "Não atende neste dia"}
              </p>
            </div>
          );
        })}

        {rows.map((m, rowIdx) => (
          <Fragment key={m}>
            <div className={`sticky left-0 z-10 border-r border-line bg-slate-50 px-2 py-1 text-right text-xs font-medium tabular-nums text-ink-muted ${m % 60 === 0 ? "border-b border-b-slate-100" : "border-b border-b-line"}`}>
              {m % 60 === 0 ? minutesLabel(m) : ""}
            </div>
            {pros.map((p) => {
              const h = p.hours.find((x) => x.weekday === weekday);
              const working = !!h?.enabled && m >= h.startMin && m < h.endMin;
              const slotStart = at(m);
              const slotEnd = at(m + SLOT_MIN);
              const cellItems = items.filter(
                (a) => a.professional.id === p.id && a.status !== "CANCELLED" && rowOf(a.startsAt) === rowIdx,
              );
              const block = blocks.find((b) => blockHits(b, p.id, slotStart, slotEnd));
              const blockStartsHere =
                block && (new Date(block.startsAt) >= slotStart || rowIdx === 0);
              const busyByAppointment = items.some(
                (a) =>
                  a.professional.id === p.id &&
                  ACTIVE.includes(a.status) &&
                  new Date(a.startsAt) < slotEnd &&
                  new Date(a.endsAt ?? a.startsAt) > slotStart,
              );
              const canBook = !block && !busyByAppointment && slotStart.getTime() > now;
              return (
                <div
                  key={p.id}
                  className={`group relative min-h-[44px] border-l border-line p-1 ${m % 60 === 0 ? "border-b border-b-slate-100" : "border-b"} ${
                    block ? "bg-canvas [background-image:repeating-linear-gradient(45deg,transparent,transparent_6px,rgba(0,0,0,0.03)_6px,rgba(0,0,0,0.03)_12px)]" : working ? "" : "bg-slate-100"
                  }`}
                >
                  {block && blockStartsHere ? (
                    <button
                      type="button"
                      onClick={() => onBlock(block)}
                      className="mb-1 flex w-full items-center gap-1 truncate rounded px-1 text-left text-xs text-ink-muted hover:text-danger"
                      title="Remover bloqueio"
                    >
                      <Ban size={11} className="shrink-0" />
                      {block.reason} · {blockRange(block, day)}
                    </button>
                  ) : null}
                  <div className="flex flex-col gap-1">
                    {cellItems.map((a) => (
                      <AppointmentCard
                        key={a.id}
                        a={a}
                        busy={decidingId === a.id}
                        conflict={conflicting.has(a.id)}
                        compact
                        actions={actions}
                      />
                    ))}
                  </div>
                  {canBook && cellItems.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => onSlot(p.id, minutesLabel(m))}
                      className="absolute inset-1 hidden items-center justify-center gap-1 rounded-md border border-dashed border-primary/40 text-xs font-medium text-primary group-hover:flex"
                      title={working ? "Marcar neste horário" : "Encaixe fora do expediente"}
                    >
                      <Plus size={13} />
                      {minutesLabel(m)}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
