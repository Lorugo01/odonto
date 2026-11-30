import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  Ban,
  Building2,
  FileText,
  LogIn,
  Loader2,
  MailPlus,
  RotateCcw,
  Save,
  Stethoscope,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import { Usuario } from "../../types";
import { ACTION_LABEL, ENTITY_LABEL } from "../../utils/auditLabels";
import { btn } from "../../utils/buttonStyles";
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
  StatCard,
  useToast,
} from "../../components/ui";
import { ClinicDetail, ClinicStatusBadge, InviteLinkBox, ROLE_TEXT, slugify } from "./shared";
import { SubscriptionCard } from "./SubscriptionCard";
import { StorageCard } from "./StorageCard";

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

type InviteResult = { link: string | null; email: string } | null;

/** Detalhe de uma clínica-cliente: dados, situação, acessos e uso. */
export default function PlataformaClinica() {
  const { id } = useParams();
  const toast = useToast();
  const [clinic, setClinic] = useState<ClinicDetail | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", slug: "", legalName: "", cnpj: "", phone: "", email: "" });
  const [saving, setSaving] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [admin, setAdmin] = useState({ name: "", email: "" });
  const [invite, setInvite] = useState<InviteResult>(null);
  const [entering, setEntering] = useState(false);
  const [removing, setRemoving] = useState<ClinicDetail["team"][number] | null>(null);

  function apply(data: ClinicDetail) {
    setClinic(data);
    setForm({
      name: data.name,
      slug: data.slug,
      legalName: data.legalName ?? "",
      cnpj: data.cnpj ?? "",
      phone: data.phone ?? "",
      email: data.email ?? "",
    });
  }

  useEffect(() => {
    api
      .get<ClinicDetail>(`/platform/clinics/${id}`)
      .then((r) => apply(r.data))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar a clínica"));
  }, [id]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.patch<ClinicDetail>(`/platform/clinics/${id}`, form);
      apply(data);
      toast.success("Dados salvos.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus() {
    if (!clinic) return;
    setBusy(true);
    try {
      const status = clinic.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
      const { data } = await api.patch<ClinicDetail>(`/platform/clinics/${id}`, { status });
      apply(data);
      toast.success(status === "SUSPENDED" ? "Clínica suspensa." : "Clínica reativada.");
      setStatusOpen(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível alterar a situação");
    } finally {
      setBusy(false);
    }
  }

  async function addAdmin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post<{ clinic: ClinicDetail; inviteLink: string | null }>(
        `/platform/clinics/${id}/admins`,
        admin,
      );
      apply(data.clinic);
      setInvite({ link: data.inviteLink, email: admin.email });
      setAdmin({ name: "", email: "" });
      toast.success("Administrador adicionado.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível adicionar");
    } finally {
      setBusy(false);
    }
  }

  async function resend(person: ClinicDetail["team"][number]) {
    try {
      const { data } = await api.post<{ inviteLink: string | null }>(
        `/platform/clinics/${id}/users/${person.id}/invite`,
      );
      setInvite({ link: data.inviteLink, email: person.email });
      setAdminOpen(true);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível reenviar");
    }
  }

  async function removeAdmin() {
    if (!removing) return;
    setBusy(true);
    try {
      const { data } = await api.delete<ClinicDetail>(`/platform/clinics/${id}/admins/${removing.id}`);
      apply(data);
      toast.success("Administrador removido.");
      setRemoving(null);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível remover");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorState message={error} />;
  if (!clinic) return <SkeletonRows rows={6} />;

  const suspended = clinic.status === "SUSPENDED";

  /** Entra no sistema da clínica com acesso total (fica na auditoria dela). */
  async function enterClinic() {
    if (!clinic) return;
    setEntering(true);
    try {
      const { data } = await api.post<{ token: string; user: Usuario }>("/auth/switch-clinic", { clinicId: clinic.id });
      const store = useAuthStore.getState();
      store.setToken(data.token);
      store.setUser(data.user);
      window.location.assign("/dashboard");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Não foi possível acessar a clínica");
      setEntering(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Link to="/plataforma" className="inline-flex items-center gap-1 text-sm font-medium text-primary">
        <ArrowLeft size={15} />
        Clínicas
      </Link>

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">{clinic.name}</h1>
            <ClinicStatusBadge status={clinic.status} />
          </div>
          <p className="text-xs text-ink-muted">
            /{clinic.slug} · cliente desde {new Date(clinic.createdAt).toLocaleDateString("pt-BR")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btn.primary}
            onClick={() => void enterClinic()}
            disabled={entering}
            title="Abre agenda, pacientes, financeiro e assinatura da clínica com acesso de administrador"
          >
            {entering ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />}
            Acessar clínica
          </button>
          <button
            type="button"
            className={suspended ? btn.success : btn.danger}
            onClick={() => setStatusOpen(true)}
          >
            {suspended ? <RotateCcw size={15} /> : <Ban size={15} />}
            {suspended ? "Reativar clínica" : "Suspender clínica"}
          </button>
        </div>
      </Card>

      {suspended ? (
        <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
          Clínica suspensa: equipe e pacientes não conseguem entrar. Os dados continuam guardados.
        </p>
      ) : null}

      <SubscriptionCard clinic={clinic} onChanged={apply} />
      <StorageCard clinic={clinic} onChanged={apply} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Pacientes" value={String(clinic.usage.patients)} icon={<Users size={20} />} />
        <StatCard
          label="Consultas 30d"
          value={String(clinic.usage.appointments30d)}
          icon={<Activity size={20} />}
          tone="success"
        />
        <StatCard
          label="Orçamentos"
          value={String(clinic.usage.treatmentPlans)}
          icon={<Stethoscope size={20} />}
          tone="success"
        />
        <StatCard label="Documentos" value={String(clinic.usage.documents)} icon={<FileText size={20} />} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Dados da clínica" icon={<Building2 size={18} />} />
          <form onSubmit={save} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Nome" className="sm:col-span-2">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </Field>
            <Field label="Endereço de acesso" className="sm:col-span-2">
              <Input
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: slugify(e.target.value) })}
                required
              />
            </Field>
            <Field label="Razão social">
              <Input value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} />
            </Field>
            <Field label="CNPJ">
              <Input value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} />
            </Field>
            <Field label="Telefone">
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="E-mail">
              <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <div className="flex justify-end sm:col-span-2">
              <button type="submit" className={btn.primary} disabled={saving}>
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Salvar
              </button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader
            title="Equipe e acessos"
            subtitle="Pacientes não aparecem aqui."
            icon={<Users size={18} />}
            actions={
              <button
                type="button"
                className={btn.secondarySm}
                onClick={() => {
                  setInvite(null);
                  setAdminOpen(true);
                }}
              >
                <UserPlus size={14} />
                Administrador
              </button>
            }
          />
          <ul className="divide-y divide-line">
            {clinic.team.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium text-ink">{p.name}</span>
                    {p.roles.map((r) => (
                      <Badge key={r} tone={r === "CLINIC_ADMIN" ? "primary" : "neutral"}>
                        {ROLE_TEXT[r] ?? r}
                      </Badge>
                    ))}
                    {p.invitePending ? <Badge tone="warning">Convite pendente</Badge> : null}
                  </div>
                  <div className="text-xs text-ink-muted">{p.email}</div>
                </div>
                <button type="button" className={btn.ghostSm} onClick={() => resend(p)} title="Enviar link de acesso">
                  <MailPlus size={14} />
                  Enviar acesso
                </button>
                {p.roles.includes("CLINIC_ADMIN") ? (
                  <button
                    type="button"
                    className={btn.ghostSm}
                    onClick={() => setRemoving(p)}
                    title="Remover papel de administrador"
                  >
                    <Trash2 size={14} />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <CardHeader title="Atividade recente" icon={<Activity size={18} />} />
        {clinic.recentActivity.length === 0 ? (
          <p className="text-sm text-ink-soft">Nenhuma atividade registrada ainda.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {clinic.recentActivity.map((a, i) => (
              <li key={i} className="flex flex-wrap gap-x-3 py-2">
                <span className="tabular-nums text-ink-muted">{dateFmt.format(new Date(a.createdAt))}</span>
                <span className="text-ink">{a.userName ?? "Sistema"}</span>
                <span className="text-ink-muted">
                  {ACTION_LABEL[a.action] ?? a.action} · {ENTITY_LABEL[a.entity] ?? a.entity}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={statusOpen}
        tone={suspended ? "primary" : "danger"}
        title={suspended ? "Reativar clínica?" : "Suspender clínica?"}
        description={
          suspended
            ? "A equipe e os pacientes voltam a conseguir entrar."
            : "Ninguém da clínica consegue entrar enquanto estiver suspensa (ex.: falta de pagamento). Os dados não são apagados."
        }
        confirmLabel={suspended ? "Reativar" : "Suspender"}
        busy={busy}
        onCancel={() => setStatusOpen(false)}
        onConfirm={() => void toggleStatus()}
      />

      <ConfirmDialog
        open={removing !== null}
        title="Remover administrador?"
        description={removing ? `${removing.name} deixa de administrar ${clinic.name}.` : undefined}
        confirmLabel="Remover"
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={() => void removeAdmin()}
      />

      <Dialog
        open={adminOpen}
        title={invite ? "Acesso enviado" : "Adicionar administrador"}
        icon={<UserPlus size={18} />}
        onClose={() => {
          setAdminOpen(false);
          setInvite(null);
        }}
      >
        {invite ? (
          <div className="pb-5">
            <InviteLinkBox link={invite.link} email={invite.email} />
          </div>
        ) : (
          <form onSubmit={addAdmin} className="flex flex-col gap-3 pb-5">
            <Field label="Nome">
              <Input value={admin.name} onChange={(e) => setAdmin({ ...admin, name: e.target.value })} required />
            </Field>
            <Field label="E-mail">
              <Input
                type="email"
                value={admin.email}
                onChange={(e) => setAdmin({ ...admin, email: e.target.value })}
                required
              />
            </Field>
            <p className="text-xs text-ink-muted">
              Quem já tem conta só ganha o acesso de administrador. Pessoa nova recebe um convite para criar a senha.
            </p>
            <button type="submit" className={`${btn.primary} w-full`} disabled={busy}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : null}
              Adicionar
            </button>
          </form>
        )}
      </Dialog>
    </div>
  );
}
