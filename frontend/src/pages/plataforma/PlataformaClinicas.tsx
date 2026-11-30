import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, Building2, ChevronRight, Loader2, Plus, Search, Users } from "lucide-react";
import { api } from "../../services/api";
import { btn } from "../../utils/buttonStyles";
import {
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  SkeletonRows,
  StatCard,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  useToast,
} from "../../components/ui";
import { ClinicDetail, ClinicRow, ClinicStatusBadge, InviteLinkBox, SubscriptionBadge, slugify, timeAgo } from "./shared";
import { formatCents } from "../../utils/money";
import { Sparkles, Wallet } from "lucide-react";

const emptyForm = {
  name: "",
  slug: "",
  legalName: "",
  cnpj: "",
  phone: "",
  email: "",
  adminName: "",
  adminEmail: "",
};

/** Lista de clínicas-clientes, com uso e situação, e cadastro de novas. */
export default function PlataformaClinicas() {
  const toast = useToast();
  const [rows, setRows] = useState<ClinicRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ clinic: ClinicDetail; inviteLink: string | null; email: string } | null>(
    null,
  );

  async function load() {
    const { data } = await api.get<ClinicRow[]>("/platform/clinics");
    setRows(data);
  }

  useEffect(() => {
    load()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar clínicas"))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((r) => r.name.toLowerCase().includes(q) || r.slug.includes(q)) : rows;
  }, [rows, query]);

  const totals = useMemo(
    () => ({
      active: rows.filter((r) => r.status === "ACTIVE").length,
      suspended: rows.filter((r) => r.status === "SUSPENDED").length,
      mrr: rows.reduce((s, r) => s + (r.billing?.monthlyValueCents ?? 0), 0),
      paying: rows.filter((r) => r.billing?.status === "ACTIVE" || r.billing?.status === "PAST_DUE").length,
      trialing: rows.filter((r) => r.billing?.status === "TRIALING" && r.billing.hasAccess).length,
      patients: rows.reduce((s, r) => s + r.patients, 0),
      appts: rows.reduce((s, r) => s + r.appointments30d, 0),
    }),
    [rows],
  );

  function set<K extends keyof typeof emptyForm>(key: K, value: string) {
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (key === "name" && !slugTouched) next.slug = slugify(value);
      return next;
    });
  }

  function closeDialog() {
    setCreating(false);
    setCreated(null);
    setForm(emptyForm);
    setSlugTouched(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = Object.fromEntries(
        Object.entries(form).filter(([, v]) => v.trim() !== ""),
      );
      const { data } = await api.post<{ clinic: ClinicDetail; inviteLink: string | null }>(
        "/platform/clinics",
        payload,
      );
      setCreated({ ...data, email: form.adminEmail });
      await load();
      toast.success("Clínica criada.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível criar a clínica");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Clínicas</h1>
          <p className="text-sm text-ink-muted">Cada clínica é um cliente da plataforma.</p>
        </div>
        <button type="button" className={btn.primary} onClick={() => setCreating(true)}>
          <Plus size={16} />
          Nova clínica
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Clínicas ativas" value={String(totals.active)} icon={<Building2 size={20} />} />
        <StatCard
          label="Receita mensal"
          value={formatCents(totals.mrr)}
          hint={`${totals.paying} assinantes`}
          icon={<Wallet size={20} />}
          tone="success"
        />
        <StatCard
          label="Em teste grátis"
          value={String(totals.trialing)}
          icon={<Sparkles size={20} />}
          tone="warning"
        />
        <StatCard
          label="Consultas (30 dias)"
          value={String(totals.appts)}
          icon={<Activity size={20} />}
          tone="success"
        />
      </div>

      <div className="relative max-w-sm">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
        <Input
          className="pl-9"
          placeholder="Buscar clínica"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {error ? <ErrorState message={error} /> : null}
      {loading ? (
        <SkeletonRows rows={4} />
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Building2 size={28} />}
            title={rows.length ? "Nenhuma clínica encontrada" : "Nenhuma clínica cadastrada"}
            description="Use Nova clínica para cadastrar o primeiro cliente."
          />
        </Card>
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Clínica</TH>
              <TH>Situação</TH>
              <TH>Assinatura</TH>
              <TH className="hidden md:table-cell">Pacientes</TH>
              <TH className="hidden md:table-cell">Equipe</TH>
              <TH className="hidden lg:table-cell">Consultas 30d</TH>
              <TH className="hidden lg:table-cell">Última atividade</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {filtered.map((c) => (
              <TR key={c.id}>
                <TD>
                  <div className="font-medium text-ink">{c.name}</div>
                  <div className="text-xs text-ink-muted">/{c.slug}</div>
                </TD>
                <TD>
                  <ClinicStatusBadge status={c.status} />
                </TD>
                <TD>
                  <SubscriptionBadge billing={c.billing} />
                </TD>
                <TD className="hidden tabular-nums md:table-cell">{c.patients}</TD>
                <TD className="hidden tabular-nums md:table-cell">{c.staff}</TD>
                <TD className="hidden tabular-nums lg:table-cell">{c.appointments30d}</TD>
                <TD className="hidden text-ink-muted lg:table-cell">{timeAgo(c.lastActivityAt)}</TD>
                <TD className="text-right">
                  <Link
                    to={`/plataforma/clinicas/${c.id}`}
                    className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover"
                  >
                    Gerenciar
                    <ChevronRight size={15} />
                  </Link>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}

      <Dialog
        open={creating}
        wide
        title={created ? "Clínica criada" : "Nova clínica"}
        subtitle={created ? created.clinic.name : "O primeiro administrador recebe um convite para criar a senha."}
        icon={<Building2 size={18} />}
        onClose={closeDialog}
        footer={
          created ? (
            <>
              <button type="button" className={btn.secondary} onClick={closeDialog}>
                Fechar
              </button>
              <Link to={`/plataforma/clinicas/${created.clinic.id}`} className={btn.primary}>
                Abrir clínica
              </Link>
            </>
          ) : (
            <>
              <button type="button" className={btn.secondary} onClick={closeDialog}>
                Voltar
              </button>
              <button type="submit" form="new-clinic" className={btn.primary} disabled={saving}>
                {saving ? <Loader2 size={15} className="animate-spin" /> : null}
                Criar clínica
              </button>
            </>
          )
        }
      >
        {created ? (
          <div className="pb-4">
            <InviteLinkBox link={created.inviteLink} email={created.email} />
          </div>
        ) : (
          <form id="new-clinic" onSubmit={submit} className="flex flex-col gap-3 pb-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Clínica</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Nome" className="sm:col-span-2">
                <Input value={form.name} onChange={(e) => set("name", e.target.value)} required />
              </Field>
              <Field label="Endereço de acesso (login e cadastro de pacientes)" className="sm:col-span-2">
                <Input
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    set("slug", slugify(e.target.value));
                  }}
                  placeholder="clinica-exemplo"
                  required
                />
              </Field>
              <Field label="Razão social">
                <Input value={form.legalName} onChange={(e) => set("legalName", e.target.value)} />
              </Field>
              <Field label="CNPJ">
                <Input value={form.cnpj} onChange={(e) => set("cnpj", e.target.value)} />
              </Field>
              <Field label="Telefone">
                <Input value={form.phone} onChange={(e) => set("phone", e.target.value)} />
              </Field>
              <Field label="E-mail da clínica">
                <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
              </Field>
            </div>
            <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Primeiro administrador
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Nome">
                <Input value={form.adminName} onChange={(e) => set("adminName", e.target.value)} required />
              </Field>
              <Field label="E-mail">
                <Input
                  type="email"
                  value={form.adminEmail}
                  onChange={(e) => set("adminEmail", e.target.value)}
                  required
                />
              </Field>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
