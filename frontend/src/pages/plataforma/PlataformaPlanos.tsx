import { useEffect, useState } from "react";
import { Loader2, Save, Tags } from "lucide-react";
import { api } from "../../services/api";
import { btn } from "../../utils/buttonStyles";
import { centsToInput, parseCents } from "../../utils/money";
import { Card, CardHeader, ErrorState, Field, Input, SkeletonRows, useToast } from "../../components/ui";

type AdminPlan = {
  code: string;
  name: string;
  description: string | null;
  maxProfessionals: number | null;
  storageMb: number | null;
  monthlyCents: number;
  yearlyCents: number;
  active: boolean;
  subscribers: number;
};

type Draft = { name: string; description: string; max: string; storageGb: string; monthly: string; yearly: string; active: boolean };

const toDraft = (p: AdminPlan): Draft => ({
  name: p.name,
  description: p.description ?? "",
  max: p.maxProfessionals == null ? "" : String(p.maxProfessionals),
  storageGb: p.storageMb == null ? "" : String(Math.round((p.storageMb / 1024) * 10) / 10),
  monthly: centsToInput(p.monthlyCents),
  yearly: centsToInput(p.yearlyCents),
  active: p.active,
});

/** Preços e limites dos planos vendidos no site. */
export default function PlataformaPlanos() {
  const toast = useToast();
  const [plans, setPlans] = useState<AdminPlan[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string | null>(null);

  function apply(rows: AdminPlan[]) {
    setPlans(rows);
    setDrafts(Object.fromEntries(rows.map((p) => [p.code, toDraft(p)])));
  }

  useEffect(() => {
    api
      .get<AdminPlan[]>("/platform/plans")
      .then((r) => apply(r.data))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar planos"));
  }, []);

  async function save(code: string) {
    const d = drafts[code];
    const monthly = parseCents(d.monthly);
    const yearly = parseCents(d.yearly);
    if (monthly == null || yearly == null) return toast.error("Preço inválido");
    const max = d.max.trim() === "" ? null : Number(d.max);
    if (max !== null && (!Number.isInteger(max) || max < 1)) return toast.error("Limite de dentistas inválido");
    const gb = d.storageGb.trim() === "" ? null : Number(d.storageGb.replace(",", "."));
    if (gb !== null && (!Number.isFinite(gb) || gb < 0.1)) return toast.error("Espaço inválido (mínimo 0,1 GB)");
    setSaving(code);
    try {
      const { data } = await api.patch<AdminPlan[]>(`/platform/plans/${code}`, {
        name: d.name,
        description: d.description,
        maxProfessionals: max,
        storageMb: gb === null ? null : Math.round(gb * 1024),
        monthlyCents: monthly,
        yearlyCents: yearly,
        active: d.active,
      });
      apply(data);
      toast.success("Plano salvo. O preço novo vale para novas assinaturas.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar");
    } finally {
      setSaving(null);
    }
  }

  if (error) return <ErrorState message={error} />;
  if (!plans) return <SkeletonRows rows={3} />;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        Preços exibidos no site e na tela de assinatura. Mudanças valem para quem assinar ou trocar de plano depois de
        salvar; assinaturas em andamento mantêm o valor atual.
      </p>
      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((p) => {
          const d = drafts[p.code];
          const set = (patch: Partial<Draft>) => setDrafts((all) => ({ ...all, [p.code]: { ...all[p.code], ...patch } }));
          return (
            <Card key={p.code}>
              <CardHeader title={p.name} subtitle={`${p.subscribers} assinantes · código ${p.code}`} icon={<Tags size={18} />} />
              <div className="flex flex-col gap-3">
                <Field label="Nome">
                  <Input value={d.name} onChange={(e) => set({ name: e.target.value })} />
                </Field>
                <Field label="Descrição">
                  <Input value={d.description} onChange={(e) => set({ description: e.target.value })} />
                </Field>
                <Field label="Máximo de dentistas" hint="Vazio = ilimitado">
                  <Input inputMode="numeric" value={d.max} onChange={(e) => set({ max: e.target.value.replace(/\D/g, "") })} />
                </Field>
                <Field label="Espaço para arquivos (GB)" hint="Raio-X, fotos e PDFs da clínica. Vazio = ilimitado">
                  <Input
                    inputMode="decimal"
                    value={d.storageGb}
                    onChange={(e) => set({ storageGb: e.target.value.replace(/[^\d.,]/g, "") })}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Mensal (R$)">
                    <Input inputMode="decimal" value={d.monthly} onChange={(e) => set({ monthly: e.target.value })} />
                  </Field>
                  <Field label="Anual (R$)">
                    <Input inputMode="decimal" value={d.yearly} onChange={(e) => set({ yearly: e.target.value })} />
                  </Field>
                </div>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input type="checkbox" checked={d.active} onChange={(e) => set({ active: e.target.checked })} />
                  À venda no site
                </label>
                <button type="button" className={btn.primary} disabled={saving === p.code} onClick={() => void save(p.code)}>
                  {saving === p.code ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                  Salvar
                </button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
