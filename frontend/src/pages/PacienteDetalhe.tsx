import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  ClipboardList,
  Download,
  FileText,
  History,
  Loader2,
  MessageCircle,
  NotebookPen,
  Paperclip,
  Save,
  Smile,
  Stethoscope,
  Wallet,
} from "lucide-react";
import { api } from "../services/api";
import { downloadJson } from "../utils/download";
import { canSeeClinicalNotes, hasRole } from "../types";
import { useAuthStore } from "../store/auth";
import { btn } from "../utils/buttonStyles";
import { Odontogram, OdontogramData, PlanDraft } from "../components/paciente/odontogram";
import { OdontogramHistory } from "../components/paciente/odontogram/OdontogramHistory";
import { ageFrom, clinicalAlerts, formatAge, maskCpf, maskPhone, whatsappUrl } from "../utils/patient";
import { ClinicalNotes } from "../components/paciente/ClinicalNotes";
import { PatientTreatments } from "../components/paciente/tratamentos/PatientTreatments";
import { PatientDocuments } from "../components/paciente/documentos/PatientDocuments";
import { PatientFiles } from "../components/paciente/arquivos/PatientFiles";
import { PatientFinance } from "../components/paciente/financeiro/PatientFinance";
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  Input,
  SkeletonRows,
  StatusBadge,
  Textarea,
  Select,
  YesNo,
  useToast,
  Badge,
} from "../components/ui";
import { PatientAccess } from "../components/paciente/AccessBadge";
import { PatientAccessControl } from "../components/paciente/PatientAccessControl";

type Chart = {
  name: string;
  email: string | null;
  birthDate: string | null;
  chartNumber: string | null;
  cpf: string | null;
  gender: string | null;
  occupation: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  maritalStatus: string | null;
  phoneHome: string | null;
  phoneWork: string | null;
  phoneMobile: string | null;
  address: string | null;
  insurance: string | null;
  referredBy: string | null;
  allergyAntibiotic: boolean;
  allergyAnesthetic: boolean;
  allergyDetails: string | null;
  medSensitivity: boolean | null;
  medSensitivityDetails: string | null;
  highBloodPressure: boolean | null;
  highBloodPressureDetails: string | null;
  takingMedication: boolean | null;
  takingMedicationDetails: string | null;
  healthProblems: boolean | null;
  healthProblemsDetails: string | null;
  observations: string | null;
  odontogram: OdontogramData;
  treatmentPlan: string | null;
  planDate: string | null;
};

type PatientAppointment = {
  id: string;
  startsAt: string;
  status: string;
  professional: { name: string };
  service: { name: string };
};

type Tab = "ficha" | "tratamentos" | "evolucao" | "documentos" | "arquivos" | "financeiro" | "historico";
const TABS: Tab[] = ["ficha", "tratamentos", "evolucao", "documentos", "arquivos", "financeiro", "historico"];

const emptyChart: Chart = {
  name: "",
  email: "",
  birthDate: null,
  chartNumber: null,
  cpf: null,
  gender: null,
  occupation: null,
  guardianName: null,
  guardianPhone: null,
  maritalStatus: null,
  phoneHome: null,
  phoneWork: null,
  phoneMobile: null,
  address: null,
  insurance: null,
  referredBy: null,
  allergyAntibiotic: false,
  allergyAnesthetic: false,
  allergyDetails: null,
  medSensitivity: null,
  medSensitivityDetails: null,
  highBloodPressure: null,
  highBloodPressureDetails: null,
  takingMedication: null,
  takingMedicationDetails: null,
  healthProblems: null,
  healthProblemsDetails: null,
  observations: null,
  odontogram: {},
  treatmentPlan: null,
  planDate: null,
};

const ANAMNESIS_ITEMS = [
  ["medSensitivity", "medSensitivityDetails", "Sensibilidade a algum medicamento?"],
  ["highBloodPressure", "highBloodPressureDetails", "Sua pressão sanguínea é alta?"],
  ["takingMedication", "takingMedicationDetails", "Está tomando algum medicamento?"],
  ["healthProblems", "healthProblemsDetails", "Tem algum problema de saúde? Qual?"],
] as const;

const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export default function PacienteDetalhe() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get("aba");
  const openIssue = searchParams.get("emitir") === "1";
  const toast = useToast();
  const user = useAuthStore((s) => s.user);
  const showNotes = canSeeClinicalNotes(user);
  const showFinance = hasRole(user, "CLINIC_ADMIN", "RECEPTION");

  const [chart, setChart] = useState<Chart>(emptyChart);
  const [appointments, setAppointments] = useState<PatientAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>(
    TABS.includes(tabParam as Tab) ? (tabParam as Tab) : "ficha",
  );
  const [patientStatus, setPatientStatus] = useState<string>("ACTIVE");
  const [access, setAccess] = useState<PatientAccess | undefined>(undefined);
  const [planDraft, setPlanDraft] = useState<PlanDraft | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  /** Última versão salva, para detectar alterações pendentes. */
  const savedRef = useRef<string>("");
  const dirty = !loading && JSON.stringify(chart) !== savedRef.current;
  const alerts = clinicalAlerts(chart);
  const age = ageFrom(chart.birthDate);
  const isMinor = age !== null && age < 18;
  const whatsapp = whatsappUrl(chart.phoneMobile);

  // Avisa ao fechar a aba com a ficha alterada e não salva.
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [dirty]);

  const tabs = useMemo(
    () => [
      { id: "ficha" as Tab, label: "Ficha clínica", icon: <ClipboardList size={15} /> },
      { id: "tratamentos" as Tab, label: "Tratamentos", icon: <Stethoscope size={15} /> },
      ...(showNotes
        ? [{ id: "evolucao" as Tab, label: "Evolução", icon: <NotebookPen size={15} /> }]
        : []),
      { id: "documentos" as Tab, label: "Documentos", icon: <FileText size={15} /> },
      { id: "arquivos" as Tab, label: "Arquivos", icon: <Paperclip size={15} /> },
      ...(showFinance
        ? [{ id: "financeiro" as Tab, label: "Financeiro", icon: <Wallet size={15} /> }]
        : []),
      { id: "historico" as Tab, label: "Histórico", icon: <CalendarDays size={15} /> },
    ],
    [showNotes, showFinance],
  );

  async function load() {
    const res = await api.get<{
      patient: { status?: string; access?: PatientAccess };
      chart: Chart;
      appointments: PatientAppointment[];
    }>(`/patients/${id}`);
    const loaded = { ...emptyChart, ...res.data.chart, odontogram: res.data.chart?.odontogram ?? {} };
    savedRef.current = JSON.stringify(loaded);
    setChart(loaded);
    setPatientStatus(res.data.patient?.status ?? "ACTIVE");
    setAccess(res.data.patient?.access);
    setAppointments(res.data.appointments ?? []);
  }

  useEffect(() => {
    setLoading(true);
    load()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar ficha"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.patch<Chart>(`/patients/${id}/chart`, chart);
      const fresh = { ...emptyChart, ...data, odontogram: data.odontogram ?? {} };
      savedRef.current = JSON.stringify(fresh);
      setChart(fresh);
      toast.success("Ficha salva.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar a ficha");
    } finally {
      setSaving(false);
    }
  }

  function set<K extends keyof Chart>(key: K, value: Chart[K]) {
    setChart((c) => ({ ...c, [key]: value }));
  }

  if (loading) return <SkeletonRows rows={6} />;
  if (error && !chart.name) return <ErrorState message={error} />;

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/pacientes"
          className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover"
        >
          <ArrowLeft size={15} />
          Pacientes
        </Link>
        <nav className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1 shadow-card">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-pressed={tab === t.id}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                tab === t.id
                  ? "bg-primary text-white"
                  : "text-ink-muted hover:bg-canvas hover:text-ink"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      <Card className="flex flex-wrap items-center gap-x-6 gap-y-3 !py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-bold text-ink">{chart.name || "Paciente"}</h2>
            {patientStatus === "ARCHIVED" ? <Badge>Arquivado</Badge> : null}
            {isMinor ? <Badge tone="primary">Menor de idade</Badge> : null}
            {id ? (
              <PatientAccessControl
                patientId={id}
                access={access}
                email={chart.email}
                onChange={(next) => {
                  setAccess(next.access);
                  // E-mail não faz parte do que "Salvar" envia: atualiza também a referência salva.
                  setChart((c) => ({ ...c, email: next.email }));
                  const saved = JSON.parse(savedRef.current || "{}");
                  savedRef.current = JSON.stringify({ ...saved, email: next.email });
                }}
              />
            ) : null}
          </div>
          <p className="text-xs text-ink-muted">
            {[
              formatAge(chart.birthDate),
              chart.cpf ? `CPF ${maskCpf(chart.cpf)}` : null,
              chart.chartNumber ? `Ficha nº ${chart.chartNumber}` : null,
              chart.insurance,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {chart.phoneMobile ? (
          <div className="flex items-center gap-2 text-sm text-ink-muted">
            {maskPhone(chart.phoneMobile)}
            {whatsapp ? (
              <a
                href={whatsapp}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-success hover:bg-success-soft"
              >
                <MessageCircle size={14} />
                WhatsApp
              </a>
            ) : null}
          </div>
        ) : null}
        {user && user.roles.includes("CLINIC_ADMIN") && id ? (
          <button
            type="button"
            className={`${btn.ghostSm} ml-auto`}
            title="Cópia dos dados do paciente (pedido de acesso pela LGPD)"
            onClick={() =>
              void downloadJson(`/patients/${id}/export`, `dados-${chart.name || "paciente"}.json`).catch(
                (e: unknown) => toast.error(e instanceof Error ? e.message : "Não foi possível exportar"),
              )
            }
          >
            <Download size={14} />
            Exportar dados
          </button>
        ) : null}
        {alerts.length > 0 ? (
          <div className="flex w-full flex-wrap items-center gap-1.5 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2">
            <AlertTriangle size={15} className="text-danger" />
            <span className="text-xs font-semibold text-danger">Atenção:</span>
            {alerts.map((a) => (
              <Badge key={a} tone="danger">
                {a}
              </Badge>
            ))}
            {chart.allergyDetails ? (
              <span className="text-xs text-danger">({chart.allergyDetails})</span>
            ) : null}
          </div>
        ) : null}
      </Card>

      {tab === "tratamentos" && id ? (
        <PatientTreatments
          patientProfileId={id}
          appointments={appointments}
          draft={planDraft}
          onDraftUsed={() => setPlanDraft(null)}
        />
      ) : null}

      {tab === "evolucao" && showNotes && id ? (
        <ClinicalNotes patientProfileId={id} appointments={appointments} />
      ) : null}

      {tab === "documentos" && id ? (
        <PatientDocuments
          patientProfileId={id}
          appointments={appointments}
          patientName={chart.name}
          patientPhone={chart.phoneMobile}
          autoOpenIssue={openIssue}
          allergies={{
            antibiotic: chart.allergyAntibiotic,
            anesthetic: chart.allergyAnesthetic,
            details: chart.allergyDetails,
          }}
        />
      ) : null}

      {tab === "arquivos" && id ? <PatientFiles patientProfileId={id} /> : null}

      {tab === "financeiro" && showFinance && id ? <PatientFinance patientId={id} /> : null}

      {tab === "historico" ? (
        <Card>
          <CardHeader
            title="Consultas"
            subtitle={`${appointments.length} registro(s)`}
            icon={<CalendarDays size={18} />}
          />
          {appointments.length === 0 ? (
            <EmptyState icon={<CalendarDays size={26} />} title="Sem consultas" />
          ) : (
            <ul className="divide-y divide-line">
              {appointments.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                  <span className="font-medium tabular-nums text-ink">
                    {dateTimeFmt.format(new Date(a.startsAt))}
                  </span>
                  <span className="text-ink-muted">{a.service.name}</span>
                  <span className="text-ink-soft">{a.professional.name}</span>
                  <StatusBadge status={a.status} className="ml-auto" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {tab === "ficha" ? (
        <form onSubmit={save} className="flex flex-col gap-4">
          <Card>
            <div className="relative mb-4 text-center">
              <p className="text-lg font-bold text-ink">Ficha do paciente</p>
              <p className="text-sm text-ink-muted">Cirurgião-Dentista · Clínica</p>
              <div className="mt-2 inline-flex items-center gap-1 text-sm text-ink-muted sm:absolute sm:right-0 sm:top-0 sm:mt-0">
                Nº
                <input
                  className="w-20 border-b border-line bg-transparent px-1 text-center text-ink focus:border-primary focus:outline-none"
                  value={chart.chartNumber ?? ""}
                  onChange={(e) => set("chartNumber", e.target.value || null)}
                  aria-label="Número da ficha"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Nome" className="sm:col-span-2 lg:col-span-3">
                <Input value={chart.name} onChange={(e) => set("name", e.target.value)} required />
              </Field>
              <Field label="Data de nasc.">
                <Input
                  type="date"
                  value={chart.birthDate ?? ""}
                  onChange={(e) => set("birthDate", e.target.value || null)}
                />
              </Field>
              <Field label="Est. civil">
                <Input
                  value={chart.maritalStatus ?? ""}
                  onChange={(e) => set("maritalStatus", e.target.value || null)}
                />
              </Field>
              <Field label="Tel. residencial">
                <Input
                  inputMode="tel"
                  value={chart.phoneHome ? maskPhone(chart.phoneHome) : ""}
                  onChange={(e) => set("phoneHome", maskPhone(e.target.value) || null)}
                />
              </Field>
              <Field label="Tel. com.">
                <Input
                  inputMode="tel"
                  value={chart.phoneWork ? maskPhone(chart.phoneWork) : ""}
                  onChange={(e) => set("phoneWork", maskPhone(e.target.value) || null)}
                />
              </Field>
              <Field label="Cel.">
                <Input
                  inputMode="tel"
                  value={chart.phoneMobile ? maskPhone(chart.phoneMobile) : ""}
                  onChange={(e) => set("phoneMobile", maskPhone(e.target.value) || null)}
                />
              </Field>
              <Field label="E-mail">
                <Input value={chart.email ?? ""} placeholder="Sem e-mail (use “Convidar para o app”)" disabled />
              </Field>
              <Field label="Endereço" className="sm:col-span-2 lg:col-span-3">
                <Input
                  value={chart.address ?? ""}
                  onChange={(e) => set("address", e.target.value || null)}
                />
              </Field>
              <Field label="Convênio">
                <Input
                  value={chart.insurance ?? ""}
                  onChange={(e) => set("insurance", e.target.value || null)}
                />
              </Field>
              <Field label="Indicado por" className="sm:col-span-2">
                <Input
                  value={chart.referredBy ?? ""}
                  onChange={(e) => set("referredBy", e.target.value || null)}
                />
              </Field>
              <Field label="CPF">
                <Input
                  inputMode="numeric"
                  value={chart.cpf ? maskCpf(chart.cpf) : ""}
                  onChange={(e) => set("cpf", e.target.value.replace(/\D/g, "").slice(0, 11) || null)}
                  placeholder="000.000.000-00"
                />
              </Field>
              <Field label="Sexo">
                <Select
                  value={chart.gender ?? ""}
                  onChange={(e) => set("gender", e.target.value || null)}
                >
                  <option value="">Não informado</option>
                  <option value="Feminino">Feminino</option>
                  <option value="Masculino">Masculino</option>
                  <option value="Outro">Outro</option>
                </Select>
              </Field>
              <Field label="Profissão">
                <Input
                  value={chart.occupation ?? ""}
                  onChange={(e) => set("occupation", e.target.value || null)}
                />
              </Field>
              {isMinor || chart.guardianName || chart.guardianPhone ? (
                <>
                  <Field
                    label={isMinor ? "Responsável legal (obrigatório para menores)" : "Responsável legal"}
                    className="sm:col-span-2"
                  >
                    <Input
                      value={chart.guardianName ?? ""}
                      onChange={(e) => set("guardianName", e.target.value || null)}
                      required={isMinor}
                    />
                  </Field>
                  <Field label="Tel. do responsável">
                    <Input
                      value={chart.guardianPhone ?? ""}
                      onChange={(e) => set("guardianPhone", maskPhone(e.target.value) || null)}
                    />
                  </Field>
                </>
              ) : null}
            </div>
          </Card>

          <Card>
            <fieldset disabled={!showNotes} className="space-y-4 disabled:opacity-80">
            <CardHeader
              title="Anamnese"
              subtitle={showNotes ? undefined : "Somente o dentista ou o administrador altera a anamnese."}
              icon={<ClipboardList size={18} />}
              className="mb-0"
            />

            <div className="space-y-2">
              <p className="text-sm font-medium text-ink">Alergia</p>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="inline-flex cursor-pointer items-center gap-2 text-ink">
                  <input
                    type="checkbox"
                    checked={chart.allergyAntibiotic}
                    onChange={(e) => set("allergyAntibiotic", e.target.checked)}
                  />
                  Antibiótico
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-ink">
                  <input
                    type="checkbox"
                    checked={chart.allergyAnesthetic}
                    onChange={(e) => set("allergyAnesthetic", e.target.checked)}
                  />
                  Anestésico
                </label>
              </div>
              <Input
                placeholder="Qual(ais)?"
                value={chart.allergyDetails ?? ""}
                onChange={(e) => set("allergyDetails", e.target.value || null)}
              />
            </div>

            {ANAMNESIS_ITEMS.map(([boolKey, detailKey, label]) => (
              <div key={boolKey} className="space-y-2">
                <p className="text-sm font-medium text-ink">{label}</p>
                <YesNo name={boolKey} value={chart[boolKey]} onChange={(v) => set(boolKey, v)} />
                <Input
                  placeholder="Detalhes"
                  value={chart[detailKey] ?? ""}
                  onChange={(e) => set(detailKey, e.target.value || null)}
                />
              </div>
            ))}

            <Field label="Observações">
              <Textarea
                className="min-h-[80px]"
                value={chart.observations ?? ""}
                onChange={(e) => set("observations", e.target.value || null)}
              />
            </Field>
            </fieldset>
          </Card>

          <Card className="space-y-3">
            <CardHeader
              title="Odontograma"
              subtitle={
                showNotes
                  ? "Numeração FDI. Marque status por dente ou por face e salve a ficha para persistir."
                  : "Numeração FDI. Somente o dentista ou o administrador altera o odontograma."
              }
              icon={<Smile size={18} />}
              className="mb-0"
              actions={
                <button type="button" className={btn.secondarySm} onClick={() => setHistoryOpen(true)}>
                  <History size={14} />
                  Histórico
                </button>
              }
            />
            <Odontogram
              value={chart.odontogram}
              readOnly={!showNotes}
              onChange={showNotes ? (odontogram) => set("odontogram", odontogram) : undefined}
              onAddToPlan={
                showNotes
                  ? (draft) => {
                      setPlanDraft(draft);
                      setTab("tratamentos");
                    }
                  : undefined
              }
            />
          </Card>

          <Card className="space-y-3">
            <h3 className="text-center font-semibold tracking-wide text-ink">
              PLANO DE TRATAMENTO
            </h3>
            <p className="text-center text-xs text-ink-muted">
              Anotações livres. Procedimentos com valor e etapa ficam na aba{" "}
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => setTab("tratamentos")}>
                Tratamentos
              </button>
              .
            </p>
            <Textarea
              className="min-h-[160px] font-mono leading-7"
              placeholder="Descreva o plano de tratamento..."
              value={chart.treatmentPlan ?? ""}
              onChange={(e) => set("treatmentPlan", e.target.value || null)}
              disabled={!showNotes}
            />
            <div className="flex justify-end">
              <Field label="Data" className="w-44">
                <Input
                  disabled={!showNotes}
                  type="date"
                  value={chart.planDate ?? ""}
                  onChange={(e) => set("planDate", e.target.value || null)}
                />
              </Field>
            </div>
          </Card>

          <div className="sticky bottom-20 flex items-center justify-end gap-3 border-t border-line bg-canvas/90 py-3 backdrop-blur md:bottom-4">
            {dirty ? (
              <span className="text-xs font-medium text-warning">Alterações não salvas</span>
            ) : null}
            <button type="submit" className={btn.primaryLg} disabled={saving}>
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Salvando...
                </>
              ) : (
                <>
                  <Save size={16} />
                  Salvar ficha
                </>
              )}
            </button>
          </div>
        </form>
      ) : null}

      {id ? (
        <OdontogramHistory patientId={id} open={historyOpen} onClose={() => setHistoryOpen(false)} />
      ) : null}
    </div>
  );
}
