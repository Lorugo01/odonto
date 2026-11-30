import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarDays, ExternalLink, FilePlus2, FileText, Printer, Search, UserRound } from "lucide-react";
import { api } from "../services/api";
import { btn } from "../utils/buttonStyles";
import { safeHttpUrl } from "../utils/url";
import { documentPrintPath } from "../utils/documents";
import { toLocalISODate, addDays } from "../utils/date";
import { DOCUMENT_TYPE_FILTERS } from "../components/paciente/documentos/document-types";
import { DocumentSummary } from "../components/documentos/types";
import {
  Badge,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Select,
  SkeletonRows,
} from "../components/ui";

type Period = "30" | "90" | "365" | "all";
type Status = "valid" | "voided" | "all";
type PatientOption = { id: string; name: string; email: string | null; cpf?: string | null };

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });

function normalize(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Escolhe o paciente e abre a ficha já com o painel de emissão. */
function PickPatientDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [patients, setPatients] = useState<PatientOption[] | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open || patients) return;
    api
      .get<PatientOption[]>("/patients")
      .then(({ data }) => setPatients(data))
      .catch(() => setPatients([]));
  }, [open, patients]);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    const digits = query.replace(/\D/g, "");
    return (patients ?? [])
      .filter(
        (p) =>
          !q ||
          normalize(p.name).includes(q) ||
          (p.email ?? "").toLowerCase().includes(q) ||
          (digits.length >= 3 && (p.cpf ?? "").includes(digits)),
      )
      .slice(0, 30);
  }, [patients, query]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      title="Emitir documento"
      subtitle="Escolha o paciente. A ficha abre com o painel de emissão."
      icon={<FilePlus2 size={18} />}
    >
      <div className="flex flex-col gap-3 pb-5">
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nome, e-mail ou CPF"
          aria-label="Buscar paciente"
        />
        {!patients ? (
          <SkeletonRows rows={4} />
        ) : filtered.length === 0 ? (
          <p className="py-4 text-center text-sm text-ink-muted">Nenhum paciente encontrado.</p>
        ) : (
          <ul className="max-h-[50vh] divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {filtered.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => navigate(`/pacientes/${p.id}?aba=documentos&emitir=1`)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-canvas"
                >
                  <UserRound size={15} className="shrink-0 text-ink-soft" />
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">{p.name}</span>
                  <span className="hidden truncate text-xs text-ink-muted sm:block">{p.email}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

export default function Documentos() {
  const [items, setItems] = useState<DocumentSummary[]>([]);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [period, setPeriod] = useState<Period>("90");
  const [status, setStatus] = useState<Status>("valid");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams({ status });
    if (type) params.set("type", type);
    if (period !== "all") params.set("from", toLocalISODate(addDays(new Date(), -Number(period))));
    setLoading(true);
    setError("");
    api
      .get<DocumentSummary[]>(`/documents?${params.toString()}`)
      .then((r) => setItems(r.data))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar documentos"))
      .finally(() => setLoading(false));
  }, [type, period, status]);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return items;
    return items.filter(
      (d) =>
        normalize(d.title).includes(q) ||
        normalize(d.patientName ?? "").includes(q) ||
        normalize(d.authorName ?? "").includes(q),
    );
  }, [items, query]);

  return (
    <div className="flex flex-col gap-4">
      {error ? <ErrorState message={error} /> : null}

      <Card className="flex flex-wrap items-end gap-3">
        <Field label="Buscar" className="min-w-[14rem] flex-1">
          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Paciente, título ou profissional"
              className="pl-9"
            />
          </div>
        </Field>
        <Field label="Tipo">
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Todos</option>
            {DOCUMENT_TYPE_FILTERS.map((t) => (
              <option key={t.code} value={t.code}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Período">
          <Select value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            <option value="30">Últimos 30 dias</option>
            <option value="90">Últimos 90 dias</option>
            <option value="365">Último ano</option>
            <option value="all">Tudo</option>
          </Select>
        </Field>
        <Field label="Situação">
          <Select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            <option value="valid">Válidos</option>
            <option value="voided">Anulados</option>
            <option value="all">Todos</option>
          </Select>
        </Field>
        <button type="button" className={btn.primary} onClick={() => setPicking(true)}>
          <FilePlus2 size={16} />
          Emitir documento
        </button>
      </Card>

      {loading ? (
        <SkeletonRows rows={5} />
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileText size={28} />}
            title={items.length === 0 ? "Nenhum documento no período" : "Nenhum resultado"}
            description={
              items.length === 0
                ? "Receitas, atestados e declarações emitidos aparecem aqui."
                : "Ajuste a busca ou os filtros."
            }
          />
        </Card>
      ) : (
        <Card padded={false}>
          <p className="border-b border-line px-4 py-2.5 text-xs text-ink-muted">
            {filtered.length} documento(s)
          </p>
          <ul className="divide-y divide-line">
            {filtered.map((d) => {
              const href = safeHttpUrl(d.url);
              const voided = Boolean(d.voidedAt);
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`truncate font-medium ${voided ? "text-ink-muted line-through" : "text-ink"}`}>
                        {d.title}
                      </span>
                      <Badge>{d.typeLabel}</Badge>
                      {d.controlled ? <Badge tone="warning">2 vias</Badge> : null}
                      {voided ? <Badge tone="danger">Anulado</Badge> : null}
                      {!d.shared && !voided ? <Badge>Interno</Badge> : null}
                    </div>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-soft">
                      <Link to={`/pacientes/${d.patientProfileId}?aba=documentos`} className="font-medium text-ink-muted hover:text-primary">
                        {d.patientName}
                      </Link>
                      <span>{dateFmt.format(new Date(d.createdAt))}</span>
                      {d.authorName ? <span>por {d.authorName}</span> : null}
                      {d.appointment ? (
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays size={12} />
                          {d.appointment.serviceName}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  {d.printable ? (
                    <a
                      href={documentPrintPath(d.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover"
                    >
                      <Printer size={14} />
                      {voided ? "Ver" : "Imprimir"}
                    </a>
                  ) : href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover"
                    >
                      Abrir
                      <ExternalLink size={14} />
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <PickPatientDialog open={picking} onClose={() => setPicking(false)} />
    </div>
  );
}
