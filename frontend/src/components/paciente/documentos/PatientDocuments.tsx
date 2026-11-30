import { useEffect, useState } from "react";
import {
  Ban,
  CalendarDays,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  Loader2,
  MessageCircle,
  PencilLine,
  Printer,
} from "lucide-react";
import { api } from "../../../services/api";
import { useAuthStore } from "../../../store/auth";
import { hasRole } from "../../../types";
import { btn } from "../../../utils/buttonStyles";
import { documentPrintPath } from "../../../utils/documents";
import { whatsappUrl } from "../../../utils/patient";
import { PatientAllergies } from "../../../utils/allergy";
import { Badge, Card, CardHeader, Dialog, EmptyState, ErrorState, Field, SkeletonRows, Textarea, useToast } from "../../ui";
import { IssueDocumentDialog, IssueSeed } from "../../documentos/IssueDocumentDialog";
import { DocumentDetail, DocumentSummary, DocumentTypeCode } from "../../documentos/types";

type Appointment = { id: string; startsAt: string; service: { name: string } };

const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });

const ISSUABLE: DocumentTypeCode[] = ["RECEITA", "ATESTADO", "DECLARACAO", "ENCAMINHAMENTO", "ORIENTACAO", "ANOTACAO"];

const iconBtn =
  "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-canvas hover:text-ink disabled:opacity-50";

export function PatientDocuments({
  patientProfileId,
  appointments,
  allergies,
  patientName,
  patientPhone,
  autoOpenIssue = false,
}: {
  patientProfileId: string;
  appointments: Appointment[];
  /** Alergias da anamnese, para alertar na receita. */
  allergies?: PatientAllergies;
  patientName?: string;
  patientPhone?: string | null;
  /** Abre o painel de emissão ao montar (vindo da página Documentos). */
  autoOpenIssue?: boolean;
}) {
  const toast = useToast();
  const user = useAuthStore((s) => s.user);
  const isAdmin = hasRole(user, "CLINIC_ADMIN");
  const isClinical = hasRole(user, "CLINIC_ADMIN", "DENTIST");

  const [items, setItems] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showVoided, setShowVoided] = useState(false);
  const [issueOpen, setIssueOpen] = useState(autoOpenIssue);
  const [seed, setSeed] = useState<IssueSeed | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [voiding, setVoiding] = useState<DocumentSummary | null>(null);
  const [voidReason, setVoidReason] = useState("");

  async function load() {
    const { data } = await api.get<DocumentSummary[]>(`/documents?patientProfileId=${patientProfileId}`);
    setItems(data);
  }

  useEffect(() => {
    setLoading(true);
    setError("");
    load()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar documentos"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientProfileId]);

  const canManage = (d: DocumentSummary) => d.authorUserId === user?.id || isAdmin;
  const voidedCount = items.filter((d) => d.voidedAt).length;
  const visible = items.filter((d) => showVoided || !d.voidedAt);

  async function startFrom(d: DocumentSummary, mode: IssueSeed["mode"]) {
    setBusyId(d.id);
    try {
      const { data } = await api.get<DocumentDetail>(`/documents/${d.id}`);
      setSeed({ type: d.type as DocumentTypeCode, fields: data.fields, mode, sourceId: d.id, sourceTitle: d.title });
      setIssueOpen(true);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível abrir o documento");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleShare(d: DocumentSummary) {
    setBusyId(d.id);
    try {
      await api.patch(`/documents/${d.id}/share`, { shared: !d.shared });
      setItems((list) => list.map((x) => (x.id === d.id ? { ...x, shared: !d.shared } : x)));
      toast.success(d.shared ? "Documento oculto do paciente." : "Documento liberado no app do paciente.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível alterar");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmVoid() {
    if (!voiding) return;
    setBusyId(voiding.id);
    try {
      await api.post(`/documents/${voiding.id}/void`, { reason: voidReason });
      await load();
      toast.success("Documento anulado. Ele continua no histórico, sem validade.");
      setVoiding(null);
      setVoidReason("");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível anular");
    } finally {
      setBusyId(null);
    }
  }

  function whatsappFor(d: DocumentSummary) {
    const base = whatsappUrl(patientPhone);
    if (!base || !d.shared || d.voidedAt) return null;
    const first = patientName?.split(" ")[0] ?? "";
    const text = `Olá${first ? `, ${first}` : ""}! Seu documento "${d.title}" está disponível no app da clínica, em Documentos: ${window.location.origin}/meus-documentos`;
    return `${base}?text=${encodeURIComponent(text)}`;
  }

  function onIssued(doc: DocumentDetail) {
    void load();
    setSeed(null);
    // Abre a folha para imprimir; se o navegador bloquear, o botão Imprimir fica na lista.
    window.open(documentPrintPath(doc.id), "_blank", "noopener");
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? <ErrorState message={error} /> : null}

      <Card>
        <CardHeader
          title="Documentos do paciente"
          subtitle={loading ? undefined : `${items.length - voidedCount} válido(s)${voidedCount ? ` · ${voidedCount} anulado(s)` : ""}`}
          icon={<FileText size={18} />}
          actions={
            <>
              {voidedCount > 0 ? (
                <button type="button" className={btn.ghostSm} onClick={() => setShowVoided((v) => !v)}>
                  {showVoided ? "Ocultar anulados" : "Mostrar anulados"}
                </button>
              ) : null}
              <button
                type="button"
                className={btn.primarySm}
                onClick={() => {
                  setSeed(null);
                  setIssueOpen(true);
                }}
              >
                <FilePlus2 size={14} />
                Emitir documento
              </button>
            </>
          }
        />

        {loading ? (
          <SkeletonRows rows={3} />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<FileText size={28} />}
            title="Nenhum documento emitido"
            description="Receitas, atestados, declarações e termos aparecem aqui."
          />
        ) : (
          <ul className="divide-y divide-line">
            {visible.map((d) => {
              const busy = busyId === d.id;
              const voided = Boolean(d.voidedAt);
              const wa = whatsappFor(d);
              const issuable = ISSUABLE.includes(d.type as DocumentTypeCode) && d.printable;
              return (
                <li key={d.id} className={`flex flex-col gap-1.5 py-3 ${voided ? "opacity-70" : ""}`}>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={`min-w-0 flex-1 truncate font-medium ${voided ? "text-ink-muted line-through" : "text-ink"}`}>
                      {d.title}
                    </span>
                    <Badge>{d.typeLabel}</Badge>
                    {d.controlled ? <Badge tone="warning">2 vias</Badge> : null}
                    {voided ? <Badge tone="danger">Anulado</Badge> : null}
                    {!d.shared && !voided ? <Badge tone="neutral">Interno</Badge> : null}
                  </div>
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-soft">
                    <span>{dateTimeFmt.format(new Date(d.createdAt))}</span>
                    {d.authorName ? <span>por {d.authorName}</span> : null}
                    {d.appointment ? (
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays size={12} />
                        Consulta {dateFmt.format(new Date(d.appointment.startsAt))} · {d.appointment.serviceName}
                      </span>
                    ) : null}
                    {d.replacesId ? <span>Correção de documento anulado</span> : null}
                  </p>
                  {voided && d.voidReason ? (
                    <p className="text-xs text-danger">Motivo da anulação: {d.voidReason}</p>
                  ) : null}
                  <div className="-ml-2 flex flex-wrap items-center gap-0.5">
                    {busy ? <Loader2 size={14} className="mx-2 animate-spin text-ink-muted" /> : null}
                    {d.printable ? (
                      <a
                        href={documentPrintPath(d.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${iconBtn} text-primary hover:text-primary-hover`}
                      >
                        <Printer size={13} />
                        {voided ? "Ver" : "Imprimir"}
                      </a>
                    ) : null}
                    {issuable ? (
                      <button type="button" className={iconBtn} disabled={busy} onClick={() => startFrom(d, "repeat")}>
                        <Copy size={13} />
                        Repetir
                      </button>
                    ) : null}
                    {issuable && !voided && canManage(d) ? (
                      <button type="button" className={iconBtn} disabled={busy} onClick={() => startFrom(d, "correct")}>
                        <PencilLine size={13} />
                        Corrigir
                      </button>
                    ) : null}
                    {!voided && (d.authorUserId === user?.id || isClinical) ? (
                      <button type="button" className={iconBtn} disabled={busy} onClick={() => toggleShare(d)}>
                        {d.shared ? <EyeOff size={13} /> : <Eye size={13} />}
                        {d.shared ? "Ocultar do paciente" : "Liberar ao paciente"}
                      </button>
                    ) : null}
                    {wa ? (
                      <a href={wa} target="_blank" rel="noreferrer" className={`${iconBtn} text-success hover:text-success`}>
                        <MessageCircle size={13} />
                        WhatsApp
                      </a>
                    ) : null}
                    {!voided && canManage(d) ? (
                      <button
                        type="button"
                        className={`${iconBtn} hover:text-danger`}
                        disabled={busy}
                        onClick={() => {
                          setVoiding(d);
                          setVoidReason("");
                        }}
                      >
                        <Ban size={13} />
                        Anular
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <IssueDocumentDialog
        open={issueOpen}
        onClose={() => {
          setIssueOpen(false);
          setSeed(null);
        }}
        patientProfileId={patientProfileId}
        appointments={appointments}
        allergies={allergies}
        seed={seed}
        onIssued={onIssued}
      />

      <Dialog
        open={voiding !== null}
        onClose={() => setVoiding(null)}
        title="Anular documento?"
        subtitle="O documento continua no histórico e na verificação pública, marcado como sem validade. Não dá para desfazer."
        icon={<Ban size={18} />}
        wide
        footer={
          <>
            <button type="button" className={btn.ghost} onClick={() => setVoiding(null)}>
              Voltar
            </button>
            <button
              type="button"
              className={btn.danger}
              disabled={voidReason.trim().length < 5 || busyId !== null}
              onClick={confirmVoid}
            >
              {busyId ? <Loader2 size={16} className="animate-spin" /> : <Ban size={16} />}
              Anular
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-3 pb-5">
          <p className="text-sm font-medium text-ink">{voiding?.title}</p>
          <Field label="Motivo" hint="Mínimo de 5 caracteres. Para trocar o conteúdo, prefira “Corrigir”.">
            <Textarea
              autoFocus
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Ex.: emitido para o paciente errado"
              maxLength={300}
            />
          </Field>
        </div>
      </Dialog>
    </div>
  );
}
