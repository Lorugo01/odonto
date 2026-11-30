import { useEffect, useMemo, useState } from "react";
import { Loader2, Receipt } from "lucide-react";
import { api } from "../../services/api";
import { btn } from "../../utils/buttonStyles";
import { centsToInput, formatCents, parseCents } from "../../utils/money";
import { toLocalISODate } from "../../utils/date";
import { BillablePlan, METHOD_LABEL, METHODS, PaymentMethod } from "../../utils/finance";
import { Dialog, Field, Input, Select, Textarea, useToast } from "../ui";

type PatientOption = { id: string; name: string };

/**
 * Lança uma cobrança: à vista (recebida na hora) ou parcelada, ligada ou não
 * a um orçamento aprovado.
 */
export function ChargeDialog({
  open,
  patientId,
  plans = [],
  plan,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** Paciente fixo (ficha). Sem ele, a tela pede para escolher. */
  patientId?: string;
  plans?: BillablePlan[];
  /** Orçamento pré-selecionado. */
  plan?: BillablePlan | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [patient, setPatient] = useState("");
  const [planId, setPlanId] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [installments, setInstallments] = useState(1);
  const [firstDue, setFirstDue] = useState(toLocalISODate(new Date()));
  const [payNow, setPayNow] = useState(true);
  const [method, setMethod] = useState<PaymentMethod>("PIX");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPatient(patientId ?? "");
    setPlanId(plan?.id ?? "");
    setDescription(plan ? `Tratamento: ${plan.label}` : "");
    setAmount(plan ? centsToInput(plan.toLaunchCents) : "");
    setInstallments(1);
    setFirstDue(toLocalISODate(new Date()));
    setPayNow(true);
    setMethod("PIX");
    setNotes("");
    if (!patientId) {
      api
        .get<PatientOption[]>("/patients?status=ACTIVE")
        .then((r) => setPatients(r.data))
        .catch(() => setPatients([]));
    }
  }, [open, patientId, plan]);

  const selectedPlan = plans.find((p) => p.id === planId) ?? null;
  const cents = parseCents(amount);

  const preview = useMemo(() => {
    if (!cents || installments < 1) return [];
    const base = Math.floor(cents / installments);
    const rest = cents - base * installments;
    return Array.from({ length: installments }, (_, i) => (i === 0 ? base + rest : base));
  }, [cents, installments]);

  async function save() {
    if (!patient) return toast.error("Escolha o paciente");
    if (!cents) return toast.error("Informe o valor");
    if (!description.trim()) return toast.error("Descreva a cobrança");
    setSaving(true);
    try {
      await api.post("/finance/receivables", {
        patientProfileId: patient,
        treatmentPlanId: planId || undefined,
        description: description.trim(),
        totalCents: cents,
        installments,
        firstDueDate: firstDue,
        payFirstWith: payNow ? method : undefined,
        notes: notes.trim() || undefined,
      });
      toast.success(
        payNow
          ? installments > 1
            ? "Cobrança lançada e entrada recebida."
            : "Pagamento registrado."
          : "Cobrança lançada.",
      );
      onSaved();
      onClose();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível lançar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      wide
      title="Lançar cobrança"
      subtitle="À vista ou parcelado. As parcelas vencem no mesmo dia dos meses seguintes."
      icon={<Receipt size={18} />}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn.secondary} onClick={onClose}>
            Voltar
          </button>
          <button type="button" className={btn.primary} disabled={saving} onClick={save}>
            {saving ? <Loader2 size={15} className="animate-spin" /> : null}
            Lançar
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-4">
        {!patientId ? (
          <Field label="Paciente">
            <Select value={patient} onChange={(e) => setPatient(e.target.value)}>
              <option value="">Selecione o paciente</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        {plans.length > 0 ? (
          <Field label="Orçamento" hint="Ligar ao orçamento mostra quanto falta cobrar dele.">
            <Select
              value={planId}
              onChange={(e) => {
                const next = plans.find((p) => p.id === e.target.value);
                setPlanId(e.target.value);
                if (next) {
                  setDescription(`Tratamento: ${next.label}`);
                  setAmount(centsToInput(next.toLaunchCents));
                }
              }}
            >
              <option value="">Sem orçamento (consulta avulsa, outro)</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id} disabled={p.toLaunchCents <= 0}>
                  {p.label} · falta {formatCents(p.toLaunchCents)}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <Field label="Descrição">
          <Input
            value={description}
            maxLength={120}
            placeholder="Ex.: Consulta de avaliação"
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field
            label="Valor total (R$)"
            hint={selectedPlan ? `Saldo do orçamento: ${formatCents(selectedPlan.toLaunchCents)}` : undefined}
          >
            <Input inputMode="decimal" value={amount} placeholder="0,00" onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="Parcelas">
            <Select value={installments} onChange={(e) => setInstallments(Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "À vista" : `${n}x`}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={installments > 1 ? "1º vencimento" : "Vencimento"}>
            <Input type="date" value={firstDue} onChange={(e) => setFirstDue(e.target.value)} />
          </Field>
        </div>

        {preview.length > 1 ? (
          <p className="text-xs text-ink-muted">
            {preview.length}x de {formatCents(preview[preview.length - 1])}
            {preview[0] !== preview[preview.length - 1] ? ` (1ª de ${formatCents(preview[0])})` : ""}
          </p>
        ) : null}

        <div className="rounded-lg border border-line bg-canvas/60 p-3">
          <label className="flex items-center gap-2 text-sm font-medium text-ink">
            <input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} />
            {installments > 1 ? "Receber a 1ª parcela agora (entrada)" : "Recebido agora"}
          </label>
          {payNow ? (
            <Field label="Forma de pagamento" className="mt-2 sm:w-64">
              <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {METHOD_LABEL[m]}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>

        <Field label="Observação (opcional)">
          <Textarea rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
