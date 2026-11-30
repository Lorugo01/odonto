import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { HardDrive, AlertTriangle, CheckCircle2, CreditCard, ExternalLink, FlaskConical, Loader2, Receipt } from "lucide-react";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";
import { Usuario } from "../types";
import { btn } from "../utils/buttonStyles";
import { formatCents } from "../utils/money";
import { formatDay } from "../utils/finance";
import { Cycle, PlanInfo, dentistsLabel } from "../utils/plans";
import { CycleToggle, PlanCards } from "../components/billing/PlanCards";
import { PLAN_HINT_KEY } from "./Comecar";
import {
  Badge,
  Card,
  CardHeader,
  ConfirmDialog,
  Dialog,
  ErrorState,
  Field,
  Input,
  SkeletonRows,
  useToast,
} from "../components/ui";
import { StorageQuota, StorageUsage, formatBytes } from "../components/billing/StorageUsage";

type Summary = {
  mode: "asaas" | "simulated" | "off";
  dentists: number;
  storage: StorageQuota;
  plans: PlanInfo[];
  subscription: {
    status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "COMPLIMENTARY";
    cycle: Cycle;
    plan: PlanInfo | null;
    trialEndsAt: string | null;
    trialDaysLeft: number | null;
    currentPeriodEnd: string | null;
    canceledAt: string | null;
    billingDocument: string | null;
    billingEmail: string | null;
    hasAccess: boolean;
    hasRecurring: boolean;
  } | null;
  payments: Array<{
    id: string;
    valueCents: number;
    status: string;
    billingType: string | null;
    dueDate: string;
    paidAt: string | null;
    invoiceUrl: string | null;
    description: string | null;
    simulated: boolean;
  }>;
};

const PAID = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];
const PAYMENT_LABEL: Record<string, string> = {
  PENDING: "Aguardando pagamento",
  OVERDUE: "Vencida",
  RECEIVED: "Paga",
  CONFIRMED: "Paga",
  RECEIVED_IN_CASH: "Paga",
  REFUNDED: "Estornada",
};
const longDate = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });

function maskDocument(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 14);
  if (d.length <= 11) {
    return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

/** Plano, faturas e pagamento da assinatura do MeuOdonto. Só o administrador. */
export default function Assinatura() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [cycle, setCycle] = useState<Cycle>("MONTHLY");
  const [picked, setPicked] = useState<PlanInfo | null>(null);
  const [document, setDocument] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [invoiceUrl, setInvoiceUrl] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const simulateId = params.get("simular");

  async function load() {
    try {
      const { data } = await api.get<Summary>("/billing");
      setData(data);
      setError("");
      if (data.subscription?.plan) setCycle(data.subscription.cycle);
      setDocument((d) => d || maskDocument(data.subscription?.billingDocument ?? ""));
      setEmail((e) => e || data.subscription?.billingEmail || user?.email || "");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Erro ao carregar a assinatura");
    }
  }

  /** Atualiza a sessão (libera o menu assim que o pagamento é confirmado). */
  async function refreshUser() {
    const { data } = await api.get<Usuario>("/auth/me");
    setUser(data);
    return data;
  }

  useEffect(() => {
    void load();
    try {
      const raw = sessionStorage.getItem(PLAN_HINT_KEY);
      if (raw) {
        const h = JSON.parse(raw) as { plano: string; ciclo: Cycle };
        setHint(h.plano);
        if (h.ciclo === "YEARLY" || h.ciclo === "MONTHLY") setCycle(h.ciclo);
      }
    } catch {
      /* sem sessionStorage */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function subscribe() {
    if (!picked) return;
    setBusy(true);
    try {
      const { data: res } = await api.post<{ invoice: { invoiceUrl: string | null } | null; summary: Summary }>(
        "/billing/subscribe",
        { planCode: picked.code, cycle, document: document.replace(/\D/g, ""), email: email.trim() || undefined },
      );
      setData(res.summary);
      setPicked(null);
      try {
        sessionStorage.removeItem(PLAN_HINT_KEY);
      } catch {
        /* ignora */
      }
      const url = res.invoice?.invoiceUrl ?? null;
      setInvoiceUrl(url);
      if (url && res.summary.mode === "asaas") {
        window.open(url, "_blank", "noopener");
        toast.success("Fatura aberta em outra aba. O acesso é liberado assim que o pagamento for confirmado.");
      } else if (url) {
        const sim = new URL(url).searchParams.get("simular");
        if (sim) setParams({ simular: sim });
        toast.success("Plano escolhido. Pague a fatura para liberar.");
      } else {
        toast.success("Plano atualizado.");
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível assinar");
    } finally {
      setBusy(false);
    }
  }

  async function simulate() {
    if (!simulateId) return;
    setBusy(true);
    try {
      const { data } = await api.post<Summary>(`/billing/simulate/${simulateId}`);
      setData(data);
      setParams({});
      await refreshUser();
      toast.success("Pagamento confirmado (simulado). Acesso liberado.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível simular");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    try {
      const { data } = await api.post<Summary>("/billing/cancel");
      setData(data);
      setCanceling(false);
      await refreshUser();
      toast.success("Renovação cancelada. O acesso continua até o fim do período pago.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível cancelar");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorState message={error} />;
  if (!data) return <SkeletonRows rows={4} />;

  const sub = data.subscription;
  const openInvoice = data.payments.find((p) => !PAID.includes(p.status) && p.status !== "REFUNDED" && p.invoiceUrl);
  const tooSmall = (p: PlanInfo) =>
    p.maxProfessionals != null && data.dentists > p.maxProfessionals
      ? `A clínica tem ${data.dentists} dentistas`
      : p.storageMb != null && data.storage.usedBytes > p.storageMb * 1024 ** 2
        ? `A clínica já usa ${formatBytes(data.storage.usedBytes)} em arquivos`
        : null;

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <StatusCard summary={data} />

      <Card>
        <CardHeader
          title="Espaço para arquivos"
          subtitle="Raio-X, fotos, exames e termos enviados nas fichas dos pacientes."
          icon={<HardDrive size={18} />}
        />
        <StorageUsage quota={data.storage} />
      </Card>

      {data.mode === "simulated" ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning-soft/40 px-3 py-2 text-sm text-ink">
          <FlaskConical size={16} className="text-warning" />
          <span className="flex-1">
            Modo de teste: o Asaas ainda não está configurado (ASAAS_API_KEY). As faturas são simuladas.
          </span>
          {simulateId ? (
            <button type="button" className={btn.primarySm} disabled={busy} onClick={() => void simulate()}>
              {busy ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
              Simular pagamento da fatura
            </button>
          ) : null}
        </div>
      ) : null}
      {data.mode === "off" ? (
        <ErrorState message="Pagamento ainda não configurado. Fale com o suporte do MeuOdonto." />
      ) : null}

      {openInvoice && !simulateId ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-primary/40">
          <div className="flex items-center gap-2.5">
            <Receipt size={18} className="text-primary" />
            <div>
              <p className="font-semibold text-ink">Fatura em aberto: {formatCents(openInvoice.valueCents)}</p>
              <p className="text-xs text-ink-muted">Vence em {formatDay(openInvoice.dueDate)} · Pix, boleto ou cartão</p>
            </div>
          </div>
          <a
            href={openInvoice.simulated ? `/assinatura?simular=${new URL(openInvoice.invoiceUrl!).searchParams.get("simular")}` : openInvoice.invoiceUrl!}
            target={openInvoice.simulated ? undefined : "_blank"}
            rel="noopener noreferrer"
            className={btn.primary}
          >
            Pagar agora
            <ExternalLink size={14} />
          </a>
        </Card>
      ) : null}
      {invoiceUrl && data.mode === "asaas" ? (
        <p className="text-xs text-ink-muted">
          A fatura não abriu?{" "}
          <a href={invoiceUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline">
            Abrir a fatura
          </a>
        </p>
      ) : null}

      {sub?.status !== "COMPLIMENTARY" ? (
        <Card>
          <CardHeader
            title={sub?.plan && sub.status !== "CANCELED" ? "Trocar de plano" : "Escolha seu plano"}
            subtitle={`Sua clínica tem ${data.dentists} ${data.dentists === 1 ? "dentista" : "dentistas"}. Recepção e pacientes são ilimitados.`}
            icon={<CreditCard size={18} />}
            actions={<CycleToggle value={cycle} onChange={setCycle} />}
          />
          <div className="pt-3">
            <PlanCards
              plans={data.plans}
              cycle={cycle}
              highlight={hint ?? sub?.plan?.code ?? "clinica"}
              current={sub?.plan && sub.status !== "CANCELED" && sub.cycle === cycle ? sub.plan.code : null}
              disabledReason={tooSmall}
              actionLabel={() => (sub?.plan && sub.status !== "CANCELED" ? "Mudar para este" : "Assinar")}
              onPick={setPicked}
            />
          </div>
        </Card>
      ) : null}

      {data.payments.length > 0 ? (
        <Card>
          <CardHeader title="Faturas" icon={<Receipt size={18} />} />
          <ul className="divide-y divide-line">
            {data.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="w-24 tabular-nums text-ink">{formatDay(p.dueDate)}</span>
                <span className="min-w-0 flex-1 truncate text-ink-muted">{p.description}</span>
                <span className="font-semibold tabular-nums text-ink">{formatCents(p.valueCents)}</span>
                <Badge tone={PAID.includes(p.status) ? "success" : p.status === "OVERDUE" ? "danger" : "warning"}>
                  {PAYMENT_LABEL[p.status] ?? p.status}
                </Badge>
                {p.invoiceUrl && !p.simulated ? (
                  <a href={p.invoiceUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-primary hover:underline">
                    {PAID.includes(p.status) ? "Comprovante" : "Pagar"}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {sub?.hasRecurring ? (
        <div className="text-right">
          <button type="button" className={btn.ghostSm} onClick={() => setCanceling(true)}>
            Cancelar renovação automática
          </button>
        </div>
      ) : null}

      <Dialog
        open={picked !== null}
        title={picked ? `Assinar ${picked.name} (${cycle === "YEARLY" ? "anual" : "mensal"})` : ""}
        subtitle={
          picked
            ? `${formatCents(cycle === "YEARLY" ? picked.yearlyCents : picked.monthlyCents)} ${cycle === "YEARLY" ? "por ano" : "por mês"} · ${dentistsLabel(picked.maxProfessionals)}`
            : undefined
        }
        icon={<CreditCard size={18} />}
        onClose={() => setPicked(null)}
        footer={
          <>
            <button type="button" className={btn.secondary} onClick={() => setPicked(null)}>
              Voltar
            </button>
            <button
              type="button"
              className={btn.primary}
              disabled={busy || document.replace(/\D/g, "").length < 11}
              onClick={() => void subscribe()}
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : null}
              Ir para o pagamento
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-3 pb-4">
          <Field label="CPF ou CNPJ de quem paga" hint="Sai na nota e na fatura.">
            <Input inputMode="numeric" value={document} onChange={(e) => setDocument(maskDocument(e.target.value))} />
          </Field>
          <Field label="E-mail para receber as faturas">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <p className="text-xs text-ink-muted">
            Você paga por Pix, boleto ou cartão na página segura do Asaas. A renovação é automática; cancele quando quiser.
            {sub?.status === "TRIALING" && sub.trialDaysLeft ? " Os dias de teste que faltam são somados ao período pago." : ""}
          </p>
        </div>
      </Dialog>

      <ConfirmDialog
        open={canceling}
        title="Cancelar a renovação?"
        description={
          sub?.currentPeriodEnd
            ? `Você continua usando até ${longDate(sub.currentPeriodEnd)}. Depois disso o acesso é pausado, mas os dados ficam guardados.`
            : "As próximas cobranças deixam de ser geradas."
        }
        confirmLabel="Cancelar renovação"
        busy={busy}
        onCancel={() => setCanceling(false)}
        onConfirm={() => void cancel()}
      />
    </div>
  );
}

function StatusCard({ summary }: { summary: Summary }) {
  const sub = summary.subscription;
  if (!sub || sub.status === "COMPLIMENTARY") {
    return (
      <Card className="flex items-center gap-3">
        <CheckCircle2 size={20} className="text-success" />
        <p className="text-sm text-ink">Sua clínica está liberada pela equipe MeuOdonto, sem cobrança.</p>
      </Card>
    );
  }
  let tone = "border-line";
  let icon = <CheckCircle2 size={20} className="text-success" />;
  let title = "";
  let text = "";
  if (!sub.hasAccess) {
    tone = "border-danger/40 bg-danger-soft/30";
    icon = <AlertTriangle size={20} className="text-danger" />;
    title = sub.status === "TRIALING" ? "Seu teste grátis terminou" : "Acesso pausado";
    text =
      sub.status === "TRIALING"
        ? "Escolha um plano para continuar. Nada foi apagado: tudo volta assim que o pagamento for confirmado."
        : "Não identificamos o pagamento. Pague a fatura em aberto ou escolha um plano para liberar.";
  } else if (sub.status === "TRIALING") {
    tone = "border-primary/40 bg-primary-soft/30";
    title = `Teste grátis: ${sub.trialDaysLeft ?? 0} ${sub.trialDaysLeft === 1 ? "dia restante" : "dias restantes"}`;
    text = sub.trialEndsAt ? `Até ${longDate(sub.trialEndsAt)}. Assine quando quiser; os dias que faltam não se perdem.` : "";
  } else if (sub.status === "PAST_DUE") {
    tone = "border-warning/40 bg-warning-soft/30";
    icon = <AlertTriangle size={20} className="text-warning" />;
    title = "Pagamento em atraso";
    text = "Pague a fatura em aberto para evitar a pausa do acesso.";
  } else if (sub.status === "CANCELED") {
    tone = "border-warning/40 bg-warning-soft/30";
    icon = <AlertTriangle size={20} className="text-warning" />;
    title = "Renovação cancelada";
    text = sub.currentPeriodEnd ? `Acesso até ${longDate(sub.currentPeriodEnd)}. Assine de novo para continuar depois disso.` : "";
  } else {
    title = `Plano ${sub.plan?.name ?? ""} · ${sub.cycle === "YEARLY" ? "anual" : "mensal"}`;
    text = sub.currentPeriodEnd ? `Pago até ${longDate(sub.currentPeriodEnd)}. Renovação automática.` : "";
  }
  return (
    <Card className={`flex items-start gap-3 ${tone}`}>
      {icon}
      <div>
        <p className="font-semibold text-ink">{title}</p>
        {text ? <p className="text-sm text-ink-muted">{text}</p> : null}
      </div>
    </Card>
  );
}
