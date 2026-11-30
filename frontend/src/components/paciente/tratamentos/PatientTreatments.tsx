import { FormEvent, useEffect, useMemo, useState } from "react";
import { Check, Loader2, Play, Plus, Send, Stethoscope } from "lucide-react";
import { api } from "../../../services/api";
import { btn } from "../../../utils/buttonStyles";
import { centsToInput, formatCents, parseCents } from "../../../utils/money";
import { canManageTreatments } from "../../../types";
import { useAuthStore } from "../../../store/auth";
import { ClinicalNotes } from "../ClinicalNotes";
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Select,
  SkeletonRows,
  StatusBadge,
  Textarea,
  useToast,
} from "../../ui";
import { itemPlace, paymentPlanLabel, TreatmentPlan } from "./types";
import type { PlanDraft } from "../odontogram";

type CatalogItem = {
  serviceId: string;
  name: string;
  priceCents: number;
  active: boolean;
};

type Appointment = { id: string; startsAt: string; service: { name: string } };

const PERMANENT = [
  "18", "17", "16", "15", "14", "13", "12", "11",
  "21", "22", "23", "24", "25", "26", "27", "28",
  "48", "47", "46", "45", "44", "43", "42", "41",
  "31", "32", "33", "34", "35", "36", "37", "38",
];

/**
 * Aba de orçamento/tratamento no prontuário. O dentista monta os itens,
 * envia ao paciente e só depois inicia as evoluções.
 */
export function PatientTreatments({
  patientProfileId,
  appointments,
  draft,
  onDraftUsed,
}: {
  patientProfileId: string;
  appointments: Appointment[];
  /** Procedimento sugerido pelo odontograma ("Adicionar ao plano"). */
  draft?: PlanDraft | null;
  onDraftUsed?: () => void;
}) {
  const toast = useToast();
  const user = useAuthStore((s) => s.user);
  const canWrite = canManageTreatments(user);

  const [plans, setPlans] = useState<TreatmentPlan[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [paymentPlan, setPaymentPlan] = useState<"PARTICULAR" | "CONVENIO">("PARTICULAR");
  const [insuranceName, setInsuranceName] = useState("");
  const [notes, setNotes] = useState("");
  const [discount, setDiscount] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [tooth, setTooth] = useState("");
  const [region, setRegion] = useState("");
  const [price, setPrice] = useState("");
  const [draftItems, setDraftItems] = useState<
    Array<{ serviceId?: string; name: string; tooth?: string; region?: string; qty: number; unitCents: number }>
  >([]);

  const selected = plans.find((p) => p.id === selectedId) ?? null;
  const editing = !selected || selected.canEdit;

  const offered = useMemo(() => catalog.filter((s) => s.active), [catalog]);

  async function load() {
    const { data } = await api.get<TreatmentPlan[]>(
      `/treatment-plans?patientProfileId=${patientProfileId}`,
    );
    setPlans(data);
    setSelectedId((current) => {
      if (current && data.some((p) => p.id === current)) return current;
      return data[0]?.id ?? null;
    });
  }

  useEffect(() => {
    setLoading(true);
    setError("");
    Promise.all([
      load(),
      canWrite
        ? api
            .get<{ treatments: CatalogItem[] }>("/treatments")
            .then((r) => setCatalog(r.data.treatments ?? []))
        : Promise.resolve(),
    ])
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar tratamentos"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientProfileId]);

  useEffect(() => {
    if (!selected || !selected.canEdit) {
      setDraftItems([]);
      return;
    }
    setPaymentPlan(selected.paymentPlan);
    setInsuranceName(selected.insuranceName ?? "");
    setNotes(selected.notes ?? "");
    setDiscount(centsToInput(selected.discountCents));
    setDraftItems(
      selected.items.map((item) => ({
        serviceId: item.serviceId ?? undefined,
        name: item.name,
        tooth: item.tooth ?? undefined,
        region: item.region ?? undefined,
        qty: item.qty,
        unitCents: item.unitCents,
      })),
    );
  }, [selected]);

  // Pré-preenche o formulário de item com o dente vindo do odontograma.
  useEffect(() => {
    if (!draft || loading) return;
    if (selected && !selected.canEdit) setSelectedId(null);
    const fdi = String(draft.tooth);
    // O seletor só lista dentes permanentes; decíduos entram como região.
    const faces = draft.surfaces ? ` (${draft.surfaces})` : "";
    if (PERMANENT.includes(fdi)) {
      setTooth(fdi);
      setRegion("");
    } else {
      setTooth("");
      setRegion(`Dente ${fdi}${faces}`);
    }
    const wanted = draft.description.trim().toLowerCase();
    const match = wanted
      ? offered.find((s) => s.name.toLowerCase() === wanted) ??
        offered.find((s) => s.name.toLowerCase().includes(wanted) || wanted.includes(s.name.toLowerCase()))
      : undefined;
    if (match) {
      pickService(match.serviceId);
      toast.info(`Dente ${fdi} trazido do odontograma com "${match.name}".`);
    } else {
      setServiceId("");
      toast.info(
        draft.description
          ? `Dente ${fdi} trazido do odontograma. "${draft.description}" não está entre os seus tratamentos: escolha o procedimento.`
          : `Dente ${fdi} trazido do odontograma: escolha o procedimento.`,
      );
    }
    onDraftUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, loading]);

  const visibleItems = selected && !selected.canEdit ? selected.items : draftItems;
  const subtotal = visibleItems.reduce((sum, item) => sum + item.qty * item.unitCents, 0);
  const discountCents = parseCents(discount) ?? selected?.discountCents ?? 0;
  const total = Math.max(0, subtotal - discountCents);

  function pickService(id: string) {
    setServiceId(id);
    const found = catalog.find((s) => s.serviceId === id);
    if (found) setPrice(centsToInput(found.priceCents));
  }

  function addItem(e: FormEvent) {
    e.preventDefault();
    const found = catalog.find((s) => s.serviceId === serviceId);
    const unitCents = parseCents(price);
    if (!found) {
      toast.error("Escolha um tratamento do catálogo");
      return;
    }
    if (!tooth && !region.trim()) {
      toast.error("Informe o dente ou a região");
      return;
    }
    if (unitCents == null) {
      toast.error("Informe um valor válido");
      return;
    }
    setDraftItems((items) => [
      ...items,
      {
        serviceId: found.serviceId,
        name: found.name,
        tooth: tooth || undefined,
        region: tooth ? undefined : region.trim(),
        qty: 1,
        unitCents,
      },
    ]);
    setTooth("");
    setRegion("");
  }

  function removeDraft(index: number) {
    setDraftItems((items) => items.filter((_, i) => i !== index));
  }

  async function persistDraft() {
    if (draftItems.length === 0) {
      throw new Error("Inclua pelo menos um procedimento");
    }
    const payload = {
      patientProfileId,
      paymentPlan,
      insuranceName: insuranceName.trim() || undefined,
      notes: notes.trim() || undefined,
      discountCents,
      items: draftItems.map((item) => ({
        serviceId: item.serviceId,
        name: item.name,
        tooth: item.tooth,
        region: item.region,
        qty: item.qty,
        unitCents: item.unitCents,
      })),
    };
    const { data } = selected?.canEdit
      ? await api.patch<TreatmentPlan>(`/treatment-plans/${selected.id}`, payload)
      : await api.post<TreatmentPlan>("/treatment-plans", payload);
    return data;
  }

  async function saveDraft() {
    setBusy(true);
    try {
      const data = await persistDraft();
      await load();
      setSelectedId(data.id);
      toast.success("Orçamento salvo.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar");
    } finally {
      setBusy(false);
    }
  }

  async function sendDraft() {
    setBusy(true);
    try {
      const data = editing ? await persistDraft() : selected;
      if (!data) throw new Error("Salve o orçamento antes de enviar");
      await api.post(`/treatment-plans/${data.id}/send`);
      await load();
      setSelectedId(data.id);
      toast.success("Orçamento enviado ao paciente.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível enviar");
    } finally {
      setBusy(false);
    }
  }

  async function postAction(path: string, ok: string) {
    if (!selected) return;
    setBusy(true);
    try {
      await api.post(`/treatment-plans/${selected.id}/${path}`);
      await load();
      toast.success(ok);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível concluir a ação");
    } finally {
      setBusy(false);
    }
  }

  async function setItemStatus(itemId: string, status: "IN_PROGRESS" | "DONE") {
    if (!selected) return;
    setBusy(true);
    try {
      await api.patch(`/treatment-plans/${selected.id}/items/${itemId}`, { status });
      await load();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível atualizar o item");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <SkeletonRows rows={5} />;
  if (error && plans.length === 0) return <ErrorState message={error} />;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader
            title="Orçamentos e tratamentos"
            subtitle="O tratamento só começa depois da aprovação do paciente."
            icon={<Stethoscope size={18} />}
            actions={
              canWrite ? (
                <button
                  type="button"
                  className={btn.secondarySm}
                  onClick={() => {
                    setSelectedId(null);
                    setPaymentPlan("PARTICULAR");
                    setInsuranceName("");
                    setNotes("");
                    setDiscount("");
                    setDraftItems([]);
                  }}
                >
                  <Plus size={14} />
                  Novo orçamento
                </button>
              ) : null
            }
          />
          {plans.length === 0 ? (
            <EmptyState
              icon={<Stethoscope size={26} />}
              title="Nenhum orçamento"
              description="Monte os procedimentos e envie para o paciente aprovar."
            />
          ) : (
            <ul className="divide-y divide-line">
              {plans.map((plan) => (
                <li key={plan.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(plan.id)}
                    className={`flex w-full items-center gap-3 px-1 py-2.5 text-left text-sm ${
                      plan.id === selectedId ? "bg-primary-soft/50" : "hover:bg-canvas"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">
                        {paymentPlanLabel[plan.paymentPlan]} · {plan.professional.name}
                      </p>
                      <p className="text-xs text-ink-soft">
                        {plan.items.length} procedimento(s) · {formatCents(plan.totalCents)}
                      </p>
                    </div>
                    <StatusBadge status={plan.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            title={selected && !selected.canEdit ? "Procedimentos" : "Adicionar tratamento"}
            subtitle={
              selected && !selected.canEdit
                ? "Valores congelados no envio do orçamento."
                : "Escolha o procedimento, o dente ou a região e o valor."
            }
          />

          {canWrite && editing ? (
            <form onSubmit={addItem} className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Plano">
                <Select
                  value={paymentPlan}
                  onChange={(e) => setPaymentPlan(e.target.value as "PARTICULAR" | "CONVENIO")}
                >
                  <option value="PARTICULAR">Particular</option>
                  <option value="CONVENIO">Convênio</option>
                </Select>
              </Field>
              {paymentPlan === "CONVENIO" ? (
                <Field label="Convênio">
                  <Input value={insuranceName} onChange={(e) => setInsuranceName(e.target.value)} />
                </Field>
              ) : (
                <div />
              )}
              <Field label="Tratamento" className="sm:col-span-2">
                <Select value={serviceId} onChange={(e) => pickService(e.target.value)} required>
                  <option value="">Selecione</option>
                  {offered.map((s) => (
                    <option key={s.serviceId} value={s.serviceId}>
                      {s.name} · {formatCents(s.priceCents)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Dente">
                <Select value={tooth} onChange={(e) => setTooth(e.target.value)}>
                  <option value="">—</option>
                  {PERMANENT.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Região">
                <Input
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  placeholder="Ex.: arcada superior"
                  disabled={Boolean(tooth)}
                />
              </Field>
              <Field label="Valor">
                <Input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" />
              </Field>
              <div className="flex items-end">
                <button type="submit" className={btn.secondary}>
                  <Plus size={16} />
                  Incluir
                </button>
              </div>
              <Field label="Observações" className="sm:col-span-2">
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[72px]" />
              </Field>
            </form>
          ) : null}

          {visibleItems.length === 0 ? (
            <EmptyState icon={<Stethoscope size={24} />} title="Nenhum procedimento" />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {visibleItems.map((item, index) => (
                <li key={"id" in item && item.id ? item.id : `draft-${index}`} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 font-medium text-ink">
                    {item.name}
                    <span className="ml-2 font-normal text-ink-muted">{itemPlace(item)}</span>
                  </span>
                  <span className="tabular-nums text-ink">{formatCents(item.qty * item.unitCents)}</span>
                  {"status" in item ? <StatusBadge status={item.status} /> : null}
                  {canWrite && editing ? (
                    <button type="button" className={btn.ghostSm} onClick={() => removeDraft(index)}>
                      Remover
                    </button>
                  ) : null}
                  {canWrite && selected && !selected.canEdit && selected.status === "IN_PROGRESS" && "id" in item ? (
                    <button
                      type="button"
                      className={btn.secondarySm}
                      disabled={busy || item.status === "DONE"}
                      onClick={() => setItemStatus(item.id, item.status === "PENDING" ? "IN_PROGRESS" : "DONE")}
                    >
                      {item.status === "PENDING" ? "Iniciar item" : "Concluir item"}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-3">
            {canWrite && editing ? (
              <Field label="Desconto" className="w-36">
                <Input value={discount} onChange={(e) => setDiscount(e.target.value)} />
              </Field>
            ) : (
              <p className="text-xs text-ink-soft">
                {selected?.decisionNote ? `Recusa: ${selected.decisionNote}` : "\u00a0"}
              </p>
            )}
            <div className="text-right text-sm">
              <p className="text-ink-muted">Subtotal {formatCents(subtotal)}</p>
              <p className="text-lg font-bold tabular-nums text-ink">Total {formatCents(selected && !editing ? selected.totalCents : total)}</p>
            </div>
          </div>

          {canWrite ? (
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              {editing ? (
                <button type="button" className={btn.secondary} disabled={busy} onClick={() => void saveDraft()}>
                  {busy ? <Loader2 size={16} className="animate-spin" /> : null}
                  Salvar rascunho
                </button>
              ) : null}
              {editing && draftItems.length > 0 ? (
                <button type="button" className={btn.primary} disabled={busy} onClick={() => void sendDraft()}>
                  <Send size={16} />
                  Enviar orçamento
                </button>
              ) : null}
              {selected?.canStart ? (
                <button type="button" className={btn.primary} disabled={busy} onClick={() => void postAction("start", "Tratamento iniciado.")}>
                  <Play size={16} />
                  Iniciar tratamento
                </button>
              ) : null}
              {selected?.canComplete ? (
                <button type="button" className={btn.success} disabled={busy} onClick={() => void postAction("complete", "Tratamento concluído.")}>
                  <Check size={16} />
                  Concluir
                </button>
              ) : null}
            </div>
          ) : null}
        </Card>
      </div>

      <div>
        {selected && (selected.status === "APPROVED" || selected.status === "IN_PROGRESS" || selected.status === "COMPLETED") ? (
          <ClinicalNotes
            patientProfileId={patientProfileId}
            appointments={appointments}
            treatmentPlanId={selected.id}
            planItems={selected.items.map((item) => ({
              id: item.id,
              name: item.name,
              tooth: item.tooth,
              region: item.region,
            }))}
          />
        ) : (
          <Card>
            <EmptyState
              icon={<Stethoscope size={26} />}
              title="Evoluções bloqueadas"
              description="Envie o orçamento e aguarde a aprovação do paciente para registrar a evolução."
            />
          </Card>
        )}
      </div>
    </div>
  );
}
