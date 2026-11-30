import { FormEvent, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, Eye, FilePlus2, Loader2, Plus, Printer, Save, Trash2 } from "lucide-react";
import { api } from "../../services/api";
import { btn } from "../../utils/buttonStyles";
import { toLocalISODate } from "../../utils/date";
import { isAntimicrobial } from "../../utils/antimicrobial";
import { PatientAllergies, allergyConflicts, hasAllergies } from "../../utils/allergy";
import { Dialog, Field, Input, Select, SkeletonRows, Textarea, useToast } from "../ui";
import { DocumentSheet } from "./DocumentSheet";
import {
  DocumentDetail,
  DocumentSheetData,
  DocumentTypeCode,
  DocumentTypeOption,
  Medication,
  PrescriptionTemplate,
} from "./types";

type Appointment = { id: string; startsAt: string; service: { name: string } };

type Fields = {
  medications: Medication[];
  notes: string;
  mode: "DIAS" | "HORARIO";
  days: string;
  startDate: string;
  reason: string;
  cid: string;
  cidConsent: boolean;
  date: string;
  startTime: string;
  endTime: string;
  specialty: string;
  findings: string;
  procedure: string;
  instructions: string;
  title: string;
  body: string;
};

/** Repetir (mesmo conteúdo, documento novo) ou corrigir (anula o original). */
export type IssueSeed = {
  type: DocumentTypeCode;
  fields: Record<string, unknown> | null | undefined;
  mode: "repeat" | "correct";
  sourceId: string;
  sourceTitle: string;
};

const emptyMedication: Medication = { name: "", quantity: "", instructions: "", route: "INTERNO" };

function initialFields(): Fields {
  const today = toLocalISODate(new Date());
  return {
    medications: [{ ...emptyMedication }],
    notes: "",
    mode: "DIAS",
    days: "1",
    startDate: today,
    reason: "",
    cid: "",
    cidConsent: false,
    date: today,
    startTime: "",
    endTime: "",
    specialty: "",
    findings: "",
    procedure: "",
    instructions: "",
    title: "",
    body: "",
  };
}

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** Converte os campos gravados na emissão de volta para o formulário. */
function fieldsFromStored(stored: Record<string, unknown> | null | undefined, repeat: boolean): Fields {
  const base = initialFields();
  if (!stored) return base;
  const meds = Array.isArray(stored.medications)
    ? (stored.medications as Array<Record<string, unknown>>).map((m) => ({
        name: str(m.name),
        quantity: str(m.quantity),
        instructions: str(m.instructions),
        route: m.route === "EXTERNO" ? ("EXTERNO" as const) : ("INTERNO" as const),
      }))
    : base.medications;
  return {
    ...base,
    medications: meds.length ? meds : base.medications,
    notes: str(stored.notes),
    mode: stored.mode === "HORARIO" ? "HORARIO" : "DIAS",
    days: str(stored.days) || base.days,
    // Ao repetir, as datas voltam para hoje; ao corrigir, mantém as originais.
    startDate: repeat ? base.startDate : str(stored.startDate) || base.startDate,
    date: repeat ? base.date : str(stored.date) || base.date,
    reason: str(stored.reason),
    cid: str(stored.cid),
    cidConsent: stored.cidConsent === true,
    startTime: str(stored.startTime),
    endTime: str(stored.endTime),
    specialty: str(stored.specialty),
    findings: str(stored.findings),
    procedure: str(stored.procedure),
    instructions: str(stored.instructions),
    title: str(stored.title),
    body: str(stored.body),
  };
}

/** Monta apenas os campos que o modelo escolhido consome. */
function payloadFor(type: DocumentTypeCode, f: Fields): Record<string, unknown> {
  switch (type) {
    case "RECEITA":
      return {
        medications: f.medications.map((m) => ({
          name: m.name,
          quantity: m.quantity || undefined,
          instructions: m.instructions,
          route: m.route,
        })),
        notes: f.notes || undefined,
      };
    case "ATESTADO":
      return {
        mode: f.mode,
        ...(f.mode === "HORARIO"
          ? { date: f.date, startTime: f.startTime, endTime: f.endTime }
          : { days: Number(f.days), startDate: f.startDate }),
        reason: f.reason || undefined,
        cid: f.cid || undefined,
        cidConsent: f.cid ? f.cidConsent : undefined,
      };
    case "DECLARACAO":
      return { date: f.date, startTime: f.startTime || undefined, endTime: f.endTime || undefined };
    case "ENCAMINHAMENTO":
      return { specialty: f.specialty, reason: f.reason, findings: f.findings || undefined };
    case "ORIENTACAO":
      return { procedure: f.procedure, instructions: f.instructions };
    case "ANOTACAO":
      return { title: f.title, body: f.body };
  }
}

const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function IssueDocumentDialog({
  open,
  onClose,
  patientProfileId,
  appointments,
  allergies,
  seed,
  onIssued,
}: {
  open: boolean;
  onClose: () => void;
  patientProfileId: string;
  appointments: Appointment[];
  allergies?: PatientAllergies;
  seed?: IssueSeed | null;
  onIssued: (doc: DocumentDetail) => void;
}) {
  const toast = useToast();
  const [types, setTypes] = useState<DocumentTypeOption[] | null>(null);
  const [type, setType] = useState<DocumentTypeCode | null>(null);
  const [fields, setFields] = useState<Fields>(initialFields);
  const [appointmentId, setAppointmentId] = useState("");
  const [share, setShare] = useState(true);
  const [allergyAck, setAllergyAck] = useState(false);
  const [preview, setPreview] = useState<DocumentSheetData | null>(null);
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState<PrescriptionTemplate[]>([]);
  const [templateName, setTemplateName] = useState<string | null>(null);

  // Carrega os modelos permitidos ao abrir e aplica o rascunho (repetir/corrigir).
  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setAllergyAck(false);
    setTemplateName(null);
    api
      .get<DocumentTypeOption[]>("/documents/types")
      .then(({ data }) => {
        setTypes(data);
        const pick = seed?.type ?? data.find((t) => t.allowed)?.code ?? null;
        const option = data.find((t) => t.code === pick);
        setType(pick);
        setShare(option?.sharedByDefault ?? true);
        setFields(seed ? fieldsFromStored(seed.fields, seed.mode === "repeat") : initialFields());
        setAppointmentId("");
      })
      .catch((e: unknown) => toast.error(e instanceof Error ? e.message : "Erro ao carregar modelos"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, seed]);

  const canPrescribe = types?.some((t) => t.code === "RECEITA" && t.allowed) ?? false;
  useEffect(() => {
    if (!open || !canPrescribe) return;
    api
      .get<PrescriptionTemplate[]>("/documents/prescription-templates")
      .then(({ data }) => setTemplates(data))
      .catch(() => setTemplates([]));
  }, [open, canPrescribe]);

  const conflicts =
    type === "RECEITA"
      ? fields.medications
          .map((m) => ({ name: m.name.trim(), reasons: allergyConflicts(m.name, allergies) }))
          .filter((c) => c.reasons.length > 0)
      : [];
  const conflictKey = conflicts.map((c) => c.name).join("|");
  useEffect(() => setAllergyAck(false), [conflictKey]);

  const controlled = type === "RECEITA" && fields.medications.some((m) => isAntimicrobial(m.name));
  const option = useMemo(() => types?.find((t) => t.code === type) ?? null, [types, type]);

  function set<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields((f) => ({ ...f, [key]: value }));
  }

  function setMedication(index: number, patch: Partial<Medication>) {
    setFields((f) => ({
      ...f,
      medications: f.medications.map((m, i) => (i === index ? { ...m, ...patch } : m)),
    }));
  }

  function chooseType(code: DocumentTypeCode) {
    if (seed) return; // repetir/corrigir mantém o tipo original
    setType(code);
    setFields(initialFields());
    setShare(types?.find((t) => t.code === code)?.sharedByDefault ?? true);
  }

  function applyTemplate(id: string) {
    const tpl = templates.find((t) => t.id === id);
    if (!tpl) return;
    setFields((f) => ({
      ...f,
      medications: tpl.medications.map((m) => ({
        name: m.name,
        quantity: m.quantity ?? "",
        instructions: m.instructions,
        route: m.route === "EXTERNO" ? "EXTERNO" : "INTERNO",
      })),
      notes: tpl.notes ?? f.notes,
    }));
  }

  async function saveTemplate() {
    const name = templateName?.trim();
    if (!name) return;
    const meds = fields.medications.filter((m) => m.name.trim() && m.instructions.trim());
    if (meds.length === 0) {
      toast.error("Preencha ao menos um medicamento com posologia");
      return;
    }
    try {
      await api.post("/documents/prescription-templates", {
        name,
        medications: meds.map((m) => ({ ...m, quantity: m.quantity || undefined })),
        notes: fields.notes || undefined,
      });
      const { data } = await api.get<PrescriptionTemplate[]>("/documents/prescription-templates");
      setTemplates(data);
      setTemplateName(null);
      toast.success("Modelo de receita salvo.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar o modelo");
    }
  }

  async function removeTemplate(id: string) {
    try {
      await api.delete(`/documents/prescription-templates/${id}`);
      setTemplates((list) => list.filter((t) => t.id !== id));
      toast.success("Modelo excluído.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível excluir");
    }
  }

  function body() {
    if (!type) return null;
    return {
      patientProfileId,
      type,
      fields: payloadFor(type, fields),
      appointmentId: appointmentId || undefined,
      shareWithPatient: share,
      replacesId: seed?.mode === "correct" ? seed.sourceId : undefined,
    };
  }

  async function showPreview(e: FormEvent) {
    e.preventDefault();
    if (conflicts.length > 0 && !allergyAck) {
      toast.error("Confirme que está ciente do alerta de alergia antes de continuar.");
      return;
    }
    const payload = body();
    if (!payload) return;
    setBusy(true);
    try {
      const { data } = await api.post<DocumentSheetData>("/documents/preview", payload);
      setPreview(data);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível gerar a prévia");
    } finally {
      setBusy(false);
    }
  }

  async function issue() {
    const payload = body();
    if (!payload) return;
    setBusy(true);
    try {
      const { data } = await api.post<DocumentDetail>("/documents/issue", payload);
      toast.success(seed?.mode === "correct" ? "Documento corrigido; o anterior foi anulado." : "Documento emitido.");
      onIssued(data);
      onClose();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível emitir o documento");
    } finally {
      setBusy(false);
    }
  }

  const title = seed
    ? seed.mode === "correct"
      ? `Corrigir: ${seed.sourceTitle}`
      : `Repetir: ${seed.sourceTitle}`
    : "Emitir documento";
  const subtitle = preview
    ? "Confira a folha. Depois de emitido, o texto não muda: para corrigir, anule e emita outro."
    : seed?.mode === "correct"
      ? "Ao emitir, o documento original é anulado e fica no histórico apontando para este."
      : "O texto sai com o timbre da clínica e a identificação de quem assina.";

  const footer = preview ? (
    <>
      <button type="button" className={btn.secondary} onClick={() => setPreview(null)} disabled={busy}>
        <ArrowLeft size={16} />
        Voltar e editar
      </button>
      <button type="button" className={btn.primary} onClick={issue} disabled={busy}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Printer size={16} />}
        {seed?.mode === "correct" ? "Emitir correção" : "Emitir e imprimir"}
      </button>
    </>
  ) : (
    <>
      <button type="button" className={btn.ghost} onClick={onClose}>
        Cancelar
      </button>
      <button type="submit" form="issue-document-form" className={btn.primary} disabled={busy || !option?.allowed}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Eye size={16} />}
        Pré-visualizar
      </button>
    </>
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={<FilePlus2 size={18} />}
      size={preview ? "xl" : undefined}
      wide
      footer={types ? footer : undefined}
    >
      {!types ? (
        <div className="pb-5">
          <SkeletonRows rows={4} />
        </div>
      ) : preview ? (
        <div className="-mx-5 bg-canvas px-5 py-5">
          {preview.copies > 1 ? (
            <p className="mb-3 text-center text-xs font-medium text-ink-muted">
              Receita de antimicrobiano: imprime em 2 vias (farmácia e paciente).
            </p>
          ) : null}
          <DocumentSheet doc={{ ...preview, copies: 1 }} />
        </div>
      ) : (
        <form id="issue-document-form" onSubmit={showPreview} className="flex flex-col gap-3 pb-5">
          {!seed ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {types.map((t) => (
                <button
                  key={t.code}
                  type="button"
                  onClick={() => chooseType(t.code)}
                  disabled={!t.allowed}
                  title={t.reason ?? undefined}
                  aria-pressed={type === t.code}
                  className={`rounded-lg border p-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    type === t.code ? "border-primary bg-primary-soft" : "border-line bg-surface hover:border-primary/40"
                  }`}
                >
                  <span className={`block text-sm font-semibold ${type === t.code ? "text-primary" : "text-ink"}`}>
                    {t.label}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-ink-muted">
                    {t.allowed ? t.description : t.reason}
                  </span>
                </button>
              ))}
            </div>
          ) : null}

          {option && !option.allowed ? (
            <p className="rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning">
              {option.reason}
            </p>
          ) : null}

          {type === "RECEITA" ? (
            <>
              {hasAllergies(allergies) ? (
                <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <span>
                    <strong>Alergias registradas:</strong>{" "}
                    {[
                      allergies?.antibiotic ? "antibiótico" : null,
                      allergies?.anesthetic ? "anestésico" : null,
                      allergies?.details?.trim() || null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-end gap-2">
                <Field label="Usar modelo de receita" className="min-w-[220px] flex-1">
                  <Select
                    value=""
                    onChange={(e) => applyTemplate(e.target.value)}
                    disabled={templates.length === 0}
                  >
                    <option value="">{templates.length ? "Escolher modelo…" : "Nenhum modelo salvo"}</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                {templateName === null ? (
                  <button type="button" className={btn.secondarySm} onClick={() => setTemplateName("")}>
                    <Save size={14} />
                    Salvar como modelo
                  </button>
                ) : (
                  <div className="flex items-end gap-1.5">
                    <Field label="Nome do modelo">
                      <Input
                        autoFocus
                        value={templateName}
                        onChange={(e) => setTemplateName(e.target.value)}
                        placeholder="Ex.: Pós-extração"
                        maxLength={80}
                      />
                    </Field>
                    <button type="button" className={btn.primarySm} onClick={saveTemplate}>
                      Salvar
                    </button>
                    <button type="button" className={btn.ghostSm} onClick={() => setTemplateName(null)}>
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
              {templates.some((t) => t.mine) ? (
                <details className="text-xs text-ink-muted">
                  <summary className="cursor-pointer">Gerenciar meus modelos</summary>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {templates
                      .filter((t) => t.mine)
                      .map((t) => (
                        <li
                          key={t.id}
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5"
                        >
                          {t.name}
                          <button
                            type="button"
                            onClick={() => removeTemplate(t.id)}
                            className="text-ink-soft hover:text-danger"
                            aria-label={`Excluir modelo ${t.name}`}
                          >
                            <Trash2 size={12} />
                          </button>
                        </li>
                      ))}
                  </ul>
                </details>
              ) : null}

              {controlled ? (
                <div className="rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning">
                  <strong>Antimicrobiano:</strong> a receita sai em 2 vias (uma fica na farmácia), vale 10 dias e
                  traz sexo e idade do paciente. O endereço da clínica precisa estar cadastrado em Aparência.
                </div>
              ) : null}

              <div className="flex flex-col gap-3">
                {fields.medications.map((med, index) => (
                  <div key={index} className="rounded-lg border border-line bg-canvas p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-semibold text-ink-muted">Medicamento {index + 1}</span>
                      {fields.medications.length > 1 ? (
                        <button
                          type="button"
                          className="text-ink-soft transition-colors hover:text-danger"
                          aria-label={`Remover medicamento ${index + 1}`}
                          onClick={() => set("medications", fields.medications.filter((_, i) => i !== index))}
                        >
                          <Trash2 size={15} />
                        </button>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                      <Field label="Medicamento" className="sm:col-span-2">
                        <Input
                          value={med.name}
                          onChange={(e) => setMedication(index, { name: e.target.value })}
                          placeholder="Nome e concentração, ex.: Dipirona 500 mg"
                          required
                        />
                      </Field>
                      <Field label="Quantidade">
                        <Input
                          value={med.quantity}
                          onChange={(e) => setMedication(index, { quantity: e.target.value })}
                          placeholder="21 cápsulas"
                        />
                      </Field>
                      <Field label="Uso">
                        <Select
                          value={med.route}
                          onChange={(e) =>
                            setMedication(index, { route: e.target.value === "EXTERNO" ? "EXTERNO" : "INTERNO" })
                          }
                        >
                          <option value="INTERNO">Interno (oral)</option>
                          <option value="EXTERNO">Externo (bochecho, tópico)</option>
                        </Select>
                      </Field>
                      <Field label="Posologia" className="sm:col-span-4">
                        <Input
                          value={med.instructions}
                          onChange={(e) => setMedication(index, { instructions: e.target.value })}
                          placeholder="Tomar 1 cápsula de 8 em 8 horas por 7 dias."
                          required
                        />
                      </Field>
                    </div>
                    {allergyConflicts(med.name, allergies).length > 0 ? (
                      <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-danger">
                        <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                        Atenção: {allergyConflicts(med.name, allergies).join("; ")}.
                      </p>
                    ) : null}
                  </div>
                ))}
                <button
                  type="button"
                  className={`${btn.secondarySm} self-start`}
                  onClick={() => set("medications", [...fields.medications, { ...emptyMedication }])}
                >
                  <Plus size={14} />
                  Adicionar medicamento
                </button>
              </div>
              <Field label="Observações">
                <Textarea
                  value={fields.notes}
                  onChange={(e) => set("notes", e.target.value)}
                  className="min-h-[70px]"
                  placeholder="Retornar em caso de dor persistente."
                />
              </Field>
            </>
          ) : null}

          {type === "ATESTADO" ? (
            <>
              <div className="flex gap-1 self-start rounded-lg border border-line bg-surface p-1">
                {(
                  [
                    ["DIAS", "Afastamento por dias"],
                    ["HORARIO", "Comparecimento (horário)"],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => set("mode", mode)}
                    aria-pressed={fields.mode === mode}
                    className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${
                      fields.mode === mode ? "bg-primary text-white" : "text-ink-muted hover:bg-canvas"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {fields.mode === "DIAS" ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Dias de afastamento">
                    <Input
                      type="number"
                      min={1}
                      max={365}
                      value={fields.days}
                      onChange={(e) => set("days", e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="A partir de">
                    <Input
                      type="date"
                      value={fields.startDate}
                      onChange={(e) => set("startDate", e.target.value)}
                      required
                    />
                  </Field>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field label="Data">
                    <Input type="date" value={fields.date} onChange={(e) => set("date", e.target.value)} required />
                  </Field>
                  <Field label="Das">
                    <Input
                      type="time"
                      value={fields.startTime}
                      onChange={(e) => set("startTime", e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="Às">
                    <Input
                      type="time"
                      value={fields.endTime}
                      onChange={(e) => set("endTime", e.target.value)}
                      required
                    />
                  </Field>
                </div>
              )}
              <Field label="Motivo (opcional)">
                <Input
                  value={fields.reason}
                  onChange={(e) => set("reason", e.target.value)}
                  placeholder="Procedimento cirúrgico odontológico"
                />
              </Field>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[10rem_1fr] sm:items-end">
                <Field label="CID (opcional)">
                  <Input value={fields.cid} onChange={(e) => set("cid", e.target.value)} maxLength={20} />
                </Field>
                {fields.cid.trim() ? (
                  <label className="flex cursor-pointer items-start gap-2 pb-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={fields.cidConsent}
                      onChange={(e) => set("cidConsent", e.target.checked)}
                      required
                    />
                    O paciente autorizou expressamente a inclusão do CID.
                  </label>
                ) : null}
              </div>
            </>
          ) : null}

          {type === "DECLARACAO" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Data do atendimento">
                <Input type="date" value={fields.date} onChange={(e) => set("date", e.target.value)} required />
              </Field>
              <Field label="Das">
                <Input type="time" value={fields.startTime} onChange={(e) => set("startTime", e.target.value)} />
              </Field>
              <Field label="Às">
                <Input type="time" value={fields.endTime} onChange={(e) => set("endTime", e.target.value)} />
              </Field>
            </div>
          ) : null}

          {type === "ENCAMINHAMENTO" ? (
            <div className="flex flex-col gap-3">
              <Field label="Especialidade / profissional">
                <Input
                  value={fields.specialty}
                  onChange={(e) => set("specialty", e.target.value)}
                  placeholder="Endodontia"
                  required
                />
              </Field>
              <Field label="Motivo">
                <Textarea value={fields.reason} onChange={(e) => set("reason", e.target.value)} required />
              </Field>
              <Field label="Achados clínicos (opcional)">
                <Textarea value={fields.findings} onChange={(e) => set("findings", e.target.value)} />
              </Field>
            </div>
          ) : null}

          {type === "ORIENTACAO" ? (
            <div className="flex flex-col gap-3">
              <Field label="Procedimento realizado">
                <Input
                  value={fields.procedure}
                  onChange={(e) => set("procedure", e.target.value)}
                  placeholder="Extração do dente 38"
                  required
                />
              </Field>
              <Field label="Orientações">
                <Textarea
                  value={fields.instructions}
                  onChange={(e) => set("instructions", e.target.value)}
                  className="min-h-[140px]"
                  required
                />
              </Field>
            </div>
          ) : null}

          {type === "ANOTACAO" ? (
            <div className="flex flex-col gap-3">
              <Field label="Título">
                <Input value={fields.title} onChange={(e) => set("title", e.target.value)} required minLength={2} />
              </Field>
              <Field label="Conteúdo">
                <Textarea
                  value={fields.body}
                  onChange={(e) => set("body", e.target.value)}
                  className="min-h-[140px]"
                  required
                />
              </Field>
            </div>
          ) : null}

          {conflicts.length > 0 ? (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={allergyAck}
                onChange={(e) => setAllergyAck(e.target.checked)}
              />
              Estou ciente do possível conflito com a alergia do paciente e mantenho a prescrição.
            </label>
          ) : null}

          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-line pt-3">
            <Field label="Vincular à consulta" className="min-w-[240px]">
              <Select value={appointmentId} onChange={(e) => setAppointmentId(e.target.value)}>
                <option value="">Sem vínculo</option>
                {appointments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {dateTimeFmt.format(new Date(a.startsAt))} · {a.service.name}
                  </option>
                ))}
              </Select>
            </Field>
            <label className="inline-flex cursor-pointer items-center gap-2 pb-2 text-sm text-ink">
              <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
              Disponível no app do paciente
            </label>
          </div>
        </form>
      )}
    </Dialog>
  );
}
