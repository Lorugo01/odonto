import { useEffect, useState } from "react";
import { HardDrive, Loader2, Save } from "lucide-react";
import { api } from "../../services/api";
import { btn } from "../../utils/buttonStyles";
import { Card, CardHeader, Field, Input, useToast } from "../../components/ui";
import { StorageUsage } from "../../components/billing/StorageUsage";
import { ClinicDetail } from "./shared";

/** Espaço de arquivos da clínica e o ajuste manual do gestor (vazio = o do plano). */
export function StorageCard({ clinic, onChanged }: { clinic: ClinicDetail; onChanged: (c: ClinicDetail) => void }) {
  const toast = useToast();
  const override = clinic.storage.overrideMb;
  const [gb, setGb] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setGb(override == null ? "" : String(Math.round((override / 1024) * 10) / 10));
  }, [override]);

  async function save() {
    const value = gb.trim() === "" ? null : Number(gb.replace(",", "."));
    if (value !== null && (!Number.isFinite(value) || value < 0.1)) return toast.error("Espaço inválido (mínimo 0,1 GB)");
    setSaving(true);
    try {
      const { data } = await api.patch<ClinicDetail>(`/platform/clinics/${clinic.id}`, {
        storageLimitMb: value === null ? null : Math.round(value * 1024),
      });
      onChanged(data);
      toast.success(value === null ? "A clínica volta a seguir o espaço do plano." : "Espaço da clínica atualizado.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Espaço para arquivos" subtitle="Raio-X, fotos e PDFs das fichas." icon={<HardDrive size={18} />} />
      <div className="flex flex-col gap-3">
        <StorageUsage quota={clinic.storage} />
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Espaço desta clínica (GB)" hint="Vazio = o do plano (ou 1 GB no teste)" className="min-w-[12rem] flex-1">
            <Input inputMode="decimal" value={gb} onChange={(e) => setGb(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="Do plano" />
          </Field>
          <button type="button" className={btn.secondary} disabled={saving} onClick={() => void save()}>
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            Salvar
          </button>
        </div>
      </div>
    </Card>
  );
}
