import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, ShieldCheck } from "lucide-react";
import { api } from "../services/api";
import { btn } from "../utils/buttonStyles";
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  Select,
  SkeletonRows,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
} from "../components/ui";

type Entry = {
  id: string;
  createdAt: string;
  action: string;
  entity: string;
  entityId: string | null;
  subject: string | null;
  user: { id: string; name: string } | null;
};

type Page = { items: Entry[]; hasMore: boolean; entities: string[] };

const ENTITY_LABEL: Record<string, string> = {
  Appointment: "Consulta",
  Patient: "Paciente",
  TreatmentPlanItem: "Plano de tratamento",
  Service: "Catálogo",
  ClinicalNote: "Evolução clínica",
  Document: "Documento",
  ClinicBranding: "Aparência",
  TeamMember: "Equipe",
  ProfessionalService: "Tratamentos do dentista",
};

const ACTION_LABEL: Record<string, string> = {
  CREATE: "Criou",
  UPDATE: "Alterou",
  DELETE: "Excluiu",
  REQUEST: "Solicitou",
  SIGN: "Assinou",
  ISSUE: "Emitiu",
  ARCHIVE: "Arquivou",
  REACTIVATE: "Reativou",
  UPDATE_CHART: "Alterou a ficha",
  UPDATE_CHART_ODONTOGRAM: "Alterou ficha e odontograma",
  STATUS_REQUESTED: "Marcou como solicitada",
  STATUS_SCHEDULED: "Agendou",
  STATUS_CONFIRMED: "Confirmou",
  STATUS_CANCELLED: "Cancelou",
  STATUS_COMPLETED: "Concluiu",
  STATUS_NO_SHOW: "Registrou falta",
  STATUS_PLANNED: "Reabriu",
  STATUS_APPROVED: "Aprovou",
  STATUS_DONE: "Registrou como realizado",
};

const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium" });

/** Trilha de auditoria: quem fez o quê e quando, para o administrador. */
export default function Auditoria() {
  const [items, setItems] = useState<Entry[]>([]);
  const [entities, setEntities] = useState<string[]>([]);
  const [entity, setEntity] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  async function fetchPage(before?: string) {
    const params = new URLSearchParams();
    if (entity) params.set("entity", entity);
    if (before) params.set("before", before);
    const { data } = await api.get<Page>(`/audit?${params.toString()}`);
    setEntities(data.entities);
    setHasMore(data.hasMore);
    return data.items;
  }

  useEffect(() => {
    setLoading(true);
    setError("");
    fetchPage()
      .then(setItems)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar auditoria"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity]);

  async function more() {
    const last = items[items.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const next = await fetchPage(last.createdAt);
      setItems((list) => [...list, ...next]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Erro ao carregar auditoria");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader
          title="Registro de atividades"
          subtitle="Alterações em consultas, fichas, planos de tratamento e catálogo. Os registros não podem ser editados."
          icon={<ShieldCheck size={18} />}
        />
        <Field label="Área" className="max-w-xs">
          <Select value={entity} onChange={(e) => setEntity(e.target.value)}>
            <option value="">Todas</option>
            {entities.map((e) => (
              <option key={e} value={e}>
                {ENTITY_LABEL[e] ?? e}
              </option>
            ))}
          </Select>
        </Field>
      </Card>

      {error ? <ErrorState message={error} /> : null}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon={<ShieldCheck size={28} />} title="Nenhuma atividade registrada" />
        </Card>
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Quando</TH>
                <TH>Quem</TH>
                <TH>Ação</TH>
                <TH className="hidden sm:table-cell">Área</TH>
              </TR>
            </THead>
            <TBody>
              {items.map((e) => (
                <TR key={e.id}>
                  <TD className="whitespace-nowrap tabular-nums text-ink-muted">
                    {fmt.format(new Date(e.createdAt))}
                  </TD>
                  <TD className="font-medium">{e.user?.name ?? "Sistema"}</TD>
                  <TD>
                    {ACTION_LABEL[e.action] ?? e.action}
                    {e.subject && e.entityId ? (
                      <>
                        {" · "}
                        <Link to={`/pacientes/${e.entityId}`} className="text-primary hover:underline">
                          {e.subject}
                        </Link>
                      </>
                    ) : null}
                  </TD>
                  <TD className="hidden text-ink-muted sm:table-cell">{ENTITY_LABEL[e.entity] ?? e.entity}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
          {hasMore ? (
            <div className="flex justify-center">
              <button type="button" className={btn.secondary} onClick={more} disabled={loadingMore}>
                {loadingMore ? <Loader2 size={16} className="animate-spin" /> : null}
                Carregar mais
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
