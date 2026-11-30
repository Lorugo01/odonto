import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ChevronRight,
  Download,
  Loader2,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";
import { hasRole } from "../types";
import { btn } from "../utils/buttonStyles";
import { ageFrom, formatCpf, maskCpf, maskPhone } from "../utils/patient";
import { AccessBadge, PatientAccess } from "../components/paciente/AccessBadge";
import {
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Select,
  SkeletonRows,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  useToast,
} from "../components/ui";

type Patient = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  access?: PatientAccess;
  cpf: string | null;
  chartNumber: string | null;
  insurance: string | null;
  status: "ACTIVE" | "ARCHIVED";
  alerts: string[];
  lastVisitAt: string | null;
  nextAppointmentAt: string | null;
  createdAt: string;
};

type Sort = "recent" | "name" | "lastVisit";

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });
const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const SIX_MONTHS = 1000 * 60 * 60 * 24 * 182;

const emptyForm = { name: "", email: "", phone: "", cpf: "", birthDate: "", guardianName: "", guardianPhone: "" };

type Created = {
  id: string;
  name: string;
  email: string | null;
  access: PatientAccess;
  linkedExisting: boolean;
  inviteLink: string | null;
};

function normalize(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Exporta a lista atual em CSV (separador ";" para abrir direto no Excel pt-BR). */
function exportCsv(rows: Patient[]) {
  const header = ["Nome", "E-mail", "Celular", "CPF", "Nascimento", "Ficha", "Convênio", "Última visita", "Próxima consulta"];
  const cell = (v: string | null | undefined) => `"${(v ?? "").replace(/"/g, '""')}"`;
  const lines = rows.map((p) =>
    [
      p.name,
      p.email,
      p.phone,
      p.cpf ? maskCpf(p.cpf) : "",
      p.birthDate ? dateFmt.format(new Date(`${p.birthDate}T00:00:00`)) : "",
      p.chartNumber,
      p.insurance,
      p.lastVisitAt ? dateFmt.format(new Date(p.lastVisitAt)) : "",
      p.nextAppointmentAt ? dateTimeFmt.format(new Date(p.nextAppointmentAt)) : "",
    ]
      .map(cell)
      .join(";"),
  );
  const blob = new Blob([`﻿${[header.map(cell).join(";"), ...lines].join("\r\n")}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `pacientes-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Pacientes() {
  const toast = useToast();
  const user = useAuthStore((s) => s.user);
  const canArchive = hasRole(user, "CLINIC_ADMIN", "RECEPTION");
  const [items, setItems] = useState<Patient[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "ARCHIVED">("ACTIVE");
  const [sort, setSort] = useState<Sort>("recent");
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [onlyNoReturn, setOnlyNoReturn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [toggle, setToggle] = useState<Patient | null>(null);
  const [toggling, setToggling] = useState(false);
  const [lastCreated, setLastCreated] = useState<Created | null>(null);
  const formAge = ageFrom(form.birthDate);
  const isMinor = formAge !== null && formAge < 18;

  async function load(which = status) {
    const { data } = await api.get<Patient[]>(`/patients?status=${which}`);
    setItems(data);
  }

  useEffect(() => {
    setLoading(true);
    setError("");
    load(status)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar pacientes"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    const digits = query.replace(/\D/g, "");
    const now = Date.now();
    const list = items.filter((p) => {
      if (onlyAlerts && p.alerts.length === 0) return false;
      // Sem retorno: última visita há mais de 6 meses e nada marcado.
      if (onlyNoReturn) {
        const last = p.lastVisitAt ? new Date(p.lastVisitAt).getTime() : null;
        if (p.nextAppointmentAt || last === null || now - last < SIX_MONTHS) return false;
      }
      if (!q) return true;
      return (
        normalize(p.name).includes(q) ||
        (p.email ?? "").toLowerCase().includes(q) ||
        (p.chartNumber ?? "").toLowerCase() === q ||
        (digits.length >= 3 &&
          ((p.phone ?? "").replace(/\D/g, "").includes(digits) || (p.cpf ?? "").includes(digits)))
      );
    });
    const byName = (a: Patient, b: Patient) => a.name.localeCompare(b.name, "pt-BR");
    if (sort === "name") return [...list].sort(byName);
    if (sort === "lastVisit") {
      return [...list].sort((a, b) => (b.lastVisitAt ?? "").localeCompare(a.lastVisitAt ?? ""));
    }
    return list;
  }, [items, query, sort, onlyAlerts, onlyNoReturn]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      // Não há senha: com e-mail, o paciente recebe o convite para criar a dele.
      const { data } = await api.post<Created>("/patients", {
        name: form.name,
        email: form.email.trim() || undefined,
        phone: form.phone || undefined,
        cpf: form.cpf || undefined,
        birthDate: form.birthDate || undefined,
        guardianName: isMinor ? form.guardianName.trim() || undefined : undefined,
        guardianPhone: isMinor ? form.guardianPhone || undefined : undefined,
      });
      setForm(emptyForm);
      setLastCreated(data);
      if (status === "ACTIVE") await load();
      else setStatus("ACTIVE");
      toast.success(
        data.linkedExisting
          ? "Paciente já usava o app em outra clínica: vínculo criado e aviso enviado por e-mail."
          : data.access === "NO_EMAIL"
            ? "Paciente cadastrado (sem acesso ao app)."
            : `Paciente cadastrado. Convite enviado para ${data.email}.`,
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível cadastrar o paciente");
    } finally {
      setSaving(false);
    }
  }

  async function confirmToggle() {
    if (!toggle) return;
    setToggling(true);
    const next = toggle.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE";
    try {
      await api.patch(`/patients/${toggle.id}/status`, { status: next });
      setItems((list) => list.filter((p) => p.id !== toggle.id));
      toast.success(next === "ARCHIVED" ? "Paciente arquivado." : "Paciente reativado.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível alterar o paciente");
    } finally {
      setToggling(false);
      setToggle(null);
    }
  }

  const alertsCount = items.filter((p) => p.alerts.length > 0).length;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader
          title="Novo paciente"
          subtitle="Com e-mail, o paciente recebe um convite para criar a senha do app. Sem e-mail, o atendimento segue normal."
          icon={<UserPlus size={18} />}
        />
        <form onSubmit={create} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Field label="Nome" className="lg:col-span-2">
            <Input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Nome completo"
              required
              minLength={2}
            />
          </Field>
          <Field label="E-mail (opcional)">
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="paciente@email.com"
            />
          </Field>
          <Field label="Celular">
            <Input
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: maskPhone(e.target.value) }))}
              placeholder="(11) 90000-0000"
            />
          </Field>
          <Field label="CPF">
            <Input
              inputMode="numeric"
              value={form.cpf}
              onChange={(e) => setForm((f) => ({ ...f, cpf: maskCpf(e.target.value) }))}
              placeholder="000.000.000-00"
            />
          </Field>
          <Field label="Nascimento">
            <Input
              type="date"
              value={form.birthDate}
              onChange={(e) => setForm((f) => ({ ...f, birthDate: e.target.value }))}
            />
          </Field>
          {isMinor ? (
            <>
              <Field label="Responsável legal" className="lg:col-span-3" hint={`Paciente com ${formAge} anos.`}>
                <Input
                  value={form.guardianName}
                  onChange={(e) => setForm((f) => ({ ...f, guardianName: e.target.value }))}
                  placeholder="Nome do pai, mãe ou responsável"
                  required
                  minLength={2}
                />
              </Field>
              <Field label="Celular do responsável" className="lg:col-span-3">
                <Input
                  value={form.guardianPhone}
                  onChange={(e) => setForm((f) => ({ ...f, guardianPhone: maskPhone(e.target.value) }))}
                  placeholder="(11) 90000-0000"
                />
              </Field>
            </>
          ) : null}
          <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center justify-end gap-3">
            {lastCreated?.inviteLink ? (
              <p className="mr-auto min-w-0 break-all text-xs text-ink-muted">
                Sem e-mail configurado (teste): link do convite de {lastCreated.name}:{" "}
                <a href={lastCreated.inviteLink} target="_blank" rel="noreferrer" className="text-primary underline">
                  {lastCreated.inviteLink}
                </a>
              </p>
            ) : null}
            <button className={btn.primary} disabled={saving}>
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Salvando...
                </>
              ) : (
                <>
                  <UserPlus size={16} />
                  Cadastrar
                </>
              )}
            </button>
          </div>
        </form>
      </Card>

      {error ? <ErrorState message={error} /> : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[16rem] flex-1 sm:max-w-sm">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nome, e-mail, telefone, CPF ou nº da ficha"
            className="pl-9"
            aria-label="Buscar paciente"
          />
        </div>
        <nav className="flex gap-1 rounded-lg border border-line bg-surface p-1 shadow-card">
          {(
            [
              ["ACTIVE", "Ativos"],
              ["ARCHIVED", "Arquivados"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatus(id)}
              aria-pressed={status === id}
              className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${
                status === id ? "bg-primary text-white" : "text-ink-muted hover:bg-canvas hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
        <Select
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          className="!w-auto"
          aria-label="Ordenar"
        >
          <option value="recent">Cadastro mais recente</option>
          <option value="name">Nome (A–Z)</option>
          <option value="lastVisit">Última visita</option>
        </Select>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-ink-muted">
          <input type="checkbox" checked={onlyAlerts} onChange={(e) => setOnlyAlerts(e.target.checked)} />
          Com alerta clínico ({alertsCount})
        </label>
        <label
          className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-ink-muted"
          title="Última visita há mais de 6 meses e nenhuma consulta marcada"
        >
          <input type="checkbox" checked={onlyNoReturn} onChange={(e) => setOnlyNoReturn(e.target.checked)} />
          Sem retorno há 6 meses
        </label>
        <button
          type="button"
          className={`${btn.secondarySm} ml-auto`}
          onClick={() => exportCsv(filtered)}
          disabled={filtered.length === 0}
        >
          <Download size={14} />
          Exportar CSV
        </button>
      </div>

      {loading ? (
        <SkeletonRows rows={5} />
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users size={28} />}
            title={
              items.length === 0
                ? status === "ACTIVE"
                  ? "Nenhum paciente cadastrado"
                  : "Nenhum paciente arquivado"
                : "Nenhum resultado"
            }
            description={
              items.length === 0
                ? status === "ACTIVE"
                  ? "Use o formulário acima para cadastrar o primeiro paciente."
                  : "Pacientes arquivados saem da lista principal sem perder o prontuário."
                : "Ajuste a busca ou os filtros para encontrar o paciente."
            }
          />
        </Card>
      ) : (
        <>
          <p className="text-xs text-ink-muted">
            {filtered.length} de {items.length} paciente(s)
          </p>
          <Table>
            <THead>
              <TR>
                <TH>Nome</TH>
                <TH className="hidden md:table-cell">Idade</TH>
                <TH className="hidden sm:table-cell">Celular</TH>
                <TH className="hidden lg:table-cell">CPF</TH>
                <TH className="hidden md:table-cell">Última visita</TH>
                <TH className="hidden md:table-cell">Próxima</TH>
                <TH className="w-10" />
              </TR>
            </THead>
            <TBody>
              {filtered.map((p) => {
                const age = ageFrom(p.birthDate);
                return (
                  <TR key={p.id}>
                    <TD>
                      <div className="flex items-center gap-1.5 font-medium">
                        {p.name}
                        {p.alerts.length > 0 ? (
                          <span title={p.alerts.join(", ")} className="text-danger">
                            <AlertTriangle size={14} />
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                        {p.email ? <span>{p.email}</span> : null}
                        <AccessBadge access={p.access} />
                      </div>
                    </TD>
                    <TD className="hidden whitespace-nowrap text-ink-muted md:table-cell">
                      {age === null ? "—" : `${age} anos`}
                    </TD>
                    <TD className="hidden text-ink-muted sm:table-cell">{p.phone ? maskPhone(p.phone) : "—"}</TD>
                    <TD className="hidden tabular-nums text-ink-muted lg:table-cell">{formatCpf(p.cpf)}</TD>
                    <TD className="hidden text-ink-muted md:table-cell">
                      {p.lastVisitAt ? dateFmt.format(new Date(p.lastVisitAt)) : "—"}
                    </TD>
                    <TD className="hidden text-ink-muted md:table-cell">
                      {p.nextAppointmentAt ? dateTimeFmt.format(new Date(p.nextAppointmentAt)) : "—"}
                    </TD>
                    <TD className="whitespace-nowrap text-right">
                      {canArchive ? (
                        <button
                          type="button"
                          className={btn.ghostSm}
                          onClick={() => setToggle(p)}
                          title={p.status === "ACTIVE" ? "Arquivar" : "Reativar"}
                          aria-label={p.status === "ACTIVE" ? "Arquivar" : "Reativar"}
                        >
                          {p.status === "ACTIVE" ? <Archive size={14} /> : <ArchiveRestore size={14} />}
                        </button>
                      ) : null}
                      <Link
                        to={`/pacientes/${p.id}`}
                        className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover"
                      >
                        Abrir
                        <ChevronRight size={15} />
                      </Link>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </>
      )}

      <ConfirmDialog
        open={toggle !== null}
        tone={toggle?.status === "ARCHIVED" ? "primary" : "danger"}
        busy={toggling}
        title={toggle?.status === "ACTIVE" ? "Arquivar paciente?" : "Reativar paciente?"}
        description={
          toggle?.status === "ACTIVE"
            ? `${toggle?.name} sai da lista de ativos. Ficha, prontuário e documentos são mantidos.`
            : `${toggle?.name} volta para a lista de pacientes ativos.`
        }
        confirmLabel={toggle?.status === "ACTIVE" ? "Arquivar" : "Reativar"}
        onConfirm={confirmToggle}
        onCancel={() => setToggle(null)}
      />
    </div>
  );
}
