import { useEffect, useState } from "react";
import { HandCoins, Loader2 } from "lucide-react";
import { api } from "../../services/api";
import { btn } from "../../utils/buttonStyles";
import { formatCents } from "../../utils/money";
import { toLocalISODate } from "../../utils/date";
import { formatDay, installmentLabel, METHOD_LABEL, METHODS, PaymentMethod, Receivable } from "../../utils/finance";
import { Dialog, Field, Input, Select, useToast } from "../ui";

/** Dá baixa em uma parcela em aberto. */
export function PayDialog({
  receivable,
  onClose,
  onSaved,
}: {
  receivable: Receivable | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [method, setMethod] = useState<PaymentMethod>("PIX");
  const [paidOn, setPaidOn] = useState(toLocalISODate(new Date()));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!receivable) return;
    setMethod("PIX");
    setPaidOn(toLocalISODate(new Date()));
  }, [receivable]);

  async function save() {
    if (!receivable) return;
    setSaving(true);
    try {
      await api.post(`/finance/receivables/${receivable.id}/pay`, { method, paidOn });
      toast.success("Pagamento registrado.");
      onSaved();
      onClose();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível registrar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={receivable !== null}
      title="Receber pagamento"
      subtitle={
        receivable
          ? `${receivable.patient.name} · ${receivable.description} (${installmentLabel(receivable)}) · vence ${formatDay(receivable.dueDate)}`
          : undefined
      }
      icon={<HandCoins size={18} />}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn.secondary} onClick={onClose}>
            Voltar
          </button>
          <button type="button" className={btn.primary} disabled={saving} onClick={save}>
            {saving ? <Loader2 size={15} className="animate-spin" /> : null}
            Confirmar {receivable ? formatCents(receivable.amountCents) : ""}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-4">
        <Field label="Forma de pagamento">
          <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {METHOD_LABEL[m]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Data do recebimento">
          <Input
            type="date"
            value={paidOn}
            max={toLocalISODate(new Date())}
            onChange={(e) => setPaidOn(e.target.value)}
          />
        </Field>
      </div>
    </Dialog>
  );
}
