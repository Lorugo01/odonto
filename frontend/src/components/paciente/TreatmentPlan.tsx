import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Ban,
  Check,
  CheckCheck,
  ClipboardList,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { api } from "../../services/api";
import { btn } from "../../utils/buttonStyles";
import { centsToInput, formatCents, parseCents } from "../../utils/money";
import {
  Badge,
  BadgeTone,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Select,
  SkeletonRows,
  useToast,
} from "../ui";
import type { PlanDraft } from "./odontogram";

export type PlanStatus = "PLANNED" | "APPROVED" | "DONE" | "CANCELLED";

type PlanItem = {
  id: string;
  serviceId: string | null;
  serviceName: string | null;
  description: string;
  tooth: number | null;
  surfaces: string | null;
  priceCents: number;
  status: PlanStatus;
  createdBy: string | null;
  approvedAt: string | null;
  doneAt: string | null;
  createdAt: string;
};

type PlanResponse = {
  items: PlanItem[];
  totals: { budgetCents: number; plannedCents: number; approvedCents: number; doneCents: number };
};

type Service = { id: string; name: string; priceCents: number; active?: boolean };

const STATUS: Record<PlanStatus, { label: string; tone: BadgeTone }> = {
  PLANNED: { label: "A aprovar", tone: "warning" },
  APPROVED: { label: "Aprovado", tone: "primary" },
  DONE: { label: "Realizado", tone: "success" },
  CANCELLED: { label: "Cancelado", tone: "neutral" },
};

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });

const emptyForm = { serviceId: "", description: "", tooth: "", surfaces: "", price: "" };

/**
 * Plano de tratamento estruturado (orçamento): cada procedimento tem dente,
 * faces, valor e etapa — a aprovar, aprovado, realizado ou cancelado.
 */
export function TreatmentPlan({
  patientId,
  canEdit,
  draft,
  onDraftUsed,
}: {
  patientId: string;
  /** Dentista/administrador: cria, edita e registra procedimento realizado. */
  canEdit: boolean;
  /** Rascunho vindo do odontograma. */
  draft?: PlanDraft | null;
  onDraftUsed?: () => void;
}) {
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [showCancelled, setShowCancelled] = useState(false);
  const [toDelete, setToDelete] = useState<PlanItem | null>(null);

  async function load() {
    const { data } = await api.get<PlanResponse>(`/patients/${patientId}/plan`);
    setPlan(data);
  }

  useEffect(() => {
    setLoading(true);
    Promise.all([
      load(),
      canEdit
        ? api.get<Service[]>("/catalog/services").then(({ data }) => setServices(data))
        : Promise.resolve(),
    ])
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar o plano"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientId, canEdit]);

  // Rascunho do odontograma: preenche o formulário e tenta achar o tratamento no catálogo.
  useEffect(() => {
    // Espera o catálogo carregar para conseguir casar o procedimento sugerido.
    if (!draft || !canEdit || loading) return;
    const wanted = draft.description.toLowerCase();
    const match = wanted
      ? services.find((s) => s.name.toLowerCase().includes(wanted)) ??
        services.find((s) => wanted.includes(s.name.toLowerCase()))
      : undefined;
    setForm({
      serviceId: match?.id ?? "",
      description: match ? "" : draft.description,
      tooth: String(draft.tooth),
      surfaces: draft.surfaces,
      price: "",
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    onDraftUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, services, canEdit, loading]);

  const selectedService = services.find((s) => s.id === form.serviceId);

  const visible = useMemo(
    () => (plan?.items ?? []).filter((i) => showCancelled || i.status !== "CANCELLED"),
    [plan, showCancelled],
  );
  const cancelledCount = (plan?.items ?? []).filter((i) => i.status === "CANCELLED").length;

  async function add(e: FormEvent) {
    e.preventDefault();
    const priceCents = form.price.trim() ? parseCents(form.price) : undefined;
    if (priceCents === null) {
      toast.error("Valor inválido");
      return;
    }
    const tooth = form.tooth.trim() ? Number(form.tooth) : null;
    if (tooth !== null && !Number.isInteger(tooth)) {
      toast.error("Dente inválido");
      return;
    }
    setSaving(true);
    try {
      await api.post(`/patients/${patientId}/plan`, {
        serviceId: form.serviceId || undefined,
        description: form.description.trim() || undefined,
        tooth,
        surfaces: form.surfaces.trim() || null,
        priceCents,
      });
      setForm(emptyForm);
      await load();
      toast.success("Procedimento adicionado ao plano.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível adicionar");
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(item: PlanItem, status: PlanStatus) {
    setBusyId(item.id);
    try {
      await api.patch(`/patients/${patientId}/plan/${item.id}`, { status });
      await load();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível atualizar");
    } finally {
      setBusyId(null);
    }
  }

  async function approveAll() {
    const pending = (plan?.items ?? []).filter((i) => i.status === "PLANNED");
    if (pending.length === 0) return;
    setBusyId("all");
    try {
      for (const item of pending) {
        await api.patch(`/patients/${patientId}/plan/${item.id}`, { status: "APPROVED" });
      }
      await load();
      toast.success(`${pending.length} procedimento(s) aprovados.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível aprovar");
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function remove(item: PlanItem) {
    setBusyId(item.id);
    try {
      await api.delete(`/patients/${patientId}/plan/${item.id}`);
      await load();
      toast.success("Item removido.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível remover");
    } finally {
      setBusyId(null);
      setToDelete(null);
    }
  }

  if (loading) return <SkeletonRows rows={5} />;
  if (error) return <ErrorState message={error} />;

  const totals = plan?.totals ?? { budgetCents: 0, plannedCents: 0, approvedCents: 0, doneCents: 0 };
  const pendingCount = (plan?.items ?? []).filter((i) => i.status === "PLANNED").length;
  const progress =
    totals.approvedCents > 0 ? Math.round((totals.doneCents / totals.approvedCents) * 100) : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Orçamento total", totals.budgetCents, "text-ink"],
          ["A aprovar", totals.plannedCents, "text-warning"],
          ["Aprovado", totals.approvedCents, "text-primary"],
          ["Realizado", totals.doneCents, "text-success"],
        ].map(([label, value, tone]) => (
          <Card key={label as string} className="!p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">{label}</p>
            <p className={`text-lg font-bold tabular-nums ${tone}`}>{formatCents(value as number)}</p>
          </Card>
        ))}
      </div>

      {totals.approvedCents > 0 ? (
        <div>
          <div className="mb-1 flex justify-between text-xs text-ink-muted">
            <span>Execução do tratamento aprovado</span>
            <span className="font-semibold text-ink">{progress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-canvas">
            <div className="h-full rounded-full bg-success" style={{ width: `${progress}%` }} />
          </div>
        </div>
      ) : null}

      {canEdit ? (
        <Card>
          <CardHeader
            title="Adicionar procedimento"
            subtitle="Escolha do catálogo ou descreva livremente. Valor em branco usa o preço do tratamento."
            icon={<Plus size={18} />}
          />
          <form ref={formRef} onSubmit={add} className="grid grid-cols-2 items-end gap-3 md:grid-cols-6">
            <Field label="Tratamento do catálogo" className="col-span-2">
              <Select
                value={form.serviceId}
                onChange={(e) => setForm((f) => ({ ...f, serviceId: e.target.value }))}
              >
                <option value="">— Procedimento livre —</option>
                {services
                  .filter((s) => s.active !== false)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {formatCents(s.priceCents)}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Descrição" className="col-span-2">
              <Input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder={selectedService?.name ?? "Ex.: Restauração em resina"}
                required={!form.serviceId}
                maxLength={200}
              />
            </Field>
            <Field label="Dente (FDI)">
              <Input
                inputMode="numeric"
                value={form.tooth}
                onChange={(e) => setForm((f) => ({ ...f, tooth: e.target.value.replace(/\D/g, "").slice(0, 2) }))}
                placeholder="Ex.: 36"
              />
            </Field>
            <Field label="Faces">
              <Input
                value={form.surfaces}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    surfaces: e.target.value.toUpperCase().replace(/[^OIMDVL]/g, "").slice(0, 5),
                  }))
                }
                placeholder="Ex.: MOD"
              />
            </Field>
            <Field label="Valor (R$)" className="col-span-1 md:col-span-2">
              <Input
                inputMode="decimal"
                value={form.price}
                onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                placeholder={selectedService ? centsToInput(selectedService.priceCents) : "0,00"}
              />
            </Field>
            <div className="col-span-1 flex gap-2 md:col-span-4 md:justify-end">
              {form !== emptyForm ? (
                <button type="button" className={btn.ghost} onClick={() => setForm(emptyForm)}>
                  Limpar
                </button>
              ) : null}
              <button className={btn.primary} disabled={saving}>
                {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                Adicionar
              </button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Procedimentos"
          subtitle={`${visible.length} item(ns)`}
          icon={<ClipboardList size={18} />}
          actions={
            <>
              {cancelledCount > 0 ? (
                <button type="button" className={btn.ghostSm} onClick={() => setShowCancelled((v) => !v)}>
                  {showCancelled ? "Ocultar" : "Mostrar"} cancelados ({cancelledCount})
                </button>
              ) : null}
              {pendingCount > 1 ? (
                <button
                  type="button"
                  className={btn.secondarySm}
                  disabled={busyId === "all"}
                  onClick={approveAll}
                >
                  <CheckCheck size={14} />
                  Aprovar orçamento ({pendingCount})
                </button>
              ) : null}
            </>
          }
        />
        {visible.length === 0 ? (
          <EmptyState
            icon={<ClipboardList size={26} />}
            title="Plano vazio"
            description={
              canEdit
                ? "Adicione procedimentos aqui ou use “Adicionar ao plano” no odontograma."
                : "O dentista ainda não registrou procedimentos."
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {visible.map((item) => {
              const busy = busyId === item.id;
              const meta = STATUS[item.status];
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 text-sm">
                  <span className="grid h-8 w-12 shrink-0 place-items-center rounded-md bg-canvas text-xs font-bold tabular-nums text-ink">
                    {item.tooth ?? "—"}
                    {item.surfaces ? (
                      <span className="-mt-1 text-[10px] font-medium text-ink-muted">{item.surfaces}</span>
                    ) : null}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`font-medium ${item.status === "CANCELLED" ? "text-ink-soft line-through" : "text-ink"}`}
                    >
                      {item.description}
                    </p>
                    <p className="text-xs text-ink-soft">
                      {item.doneAt
                        ? `Realizado em ${dateFmt.format(new Date(item.doneAt))}`
                        : item.approvedAt
                          ? `Aprovado em ${dateFmt.format(new Date(item.approvedAt))}`
                          : `Proposto em ${dateFmt.format(new Date(item.createdAt))}`}
                      {item.createdBy ? ` · ${item.createdBy}` : ""}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums text-ink">{formatCents(item.priceCents)}</span>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                  <div className="flex w-full flex-wrap justify-end gap-1 sm:w-auto">
                    {busy ? <Loader2 size={16} className="animate-spin text-ink-muted" /> : null}
                    {item.status === "PLANNED" ? (
                      <button
                        type="button"
                        className={btn.secondarySm}
                        disabled={busy}
                        onClick={() => setStatus(item, "APPROVED")}
                      >
                        <Check size={13} />
                        Aprovar
                      </button>
                    ) : null}
                    {canEdit && (item.status === "PLANNED" || item.status === "APPROVED") ? (
                      <button
                        type="button"
                        className={btn.successSm}
                        disabled={busy}
                        onClick={() => setStatus(item, "DONE")}
                      >
                        <CheckCheck size={13} />
                        Realizado
                      </button>
                    ) : null}
                    {canEdit && item.status === "DONE" ? (
                      <button
                        type="button"
                        className={btn.ghostSm}
                        disabled={busy}
                        onClick={() => setStatus(item, "APPROVED")}
                        title="Desfazer o registro de realizado"
                      >
                        <RotateCcw size={13} />
                        Desfazer
                      </button>
                    ) : null}
                    {item.status === "PLANNED" || item.status === "APPROVED" ? (
                      <button
                        type="button"
                        className={btn.ghostSm}
                        disabled={busy}
                        onClick={() => setStatus(item, "CANCELLED")}
                      >
                        <Ban size={13} />
                        Cancelar
                      </button>
                    ) : null}
                    {item.status === "CANCELLED" && canEdit ? (
                      <button
                        type="button"
                        className={btn.ghostSm}
                        disabled={busy}
                        onClick={() => setStatus(item, "PLANNED")}
                      >
                        <RotateCcw size={13} />
                        Reabrir
                      </button>
                    ) : null}
                    {canEdit && item.status !== "DONE" ? (
                      <button
                        type="button"
                        className={btn.ghostSm}
                        disabled={busy}
                        onClick={() => setToDelete(item)}
                        aria-label="Excluir"
                      >
                        <Trash2 size={13} />
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={toDelete !== null}
        title="Excluir procedimento do plano?"
        description={toDelete ? `${toDelete.description} · ${formatCents(toDelete.priceCents)}` : ""}
        confirmLabel="Excluir"
        onConfirm={() => toDelete && remove(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
