import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Cake,
  CalendarCheck,
  CalendarX2,
  Clock,
  Inbox,
  MessageCircle,
  Stethoscope,
  TrendingUp,
  UserPlus,
  Wallet,
} from "lucide-react";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";
import { Appointment } from "../types";
import { formatCents } from "../utils/money";
import { whatsappUrl } from "../utils/patient";
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Skeleton,
  SkeletonRows,
  StatCard,
  StatusBadge,
} from "../components/ui";

type Summary = {
  todayCount: number;
  noShowCount: number;
  /** null quando nenhum dentista tem expediente hoje. */
  occupancyPercent: number | null;
  weekCounts: Array<{ day: string; count: number }>;
  pendingRequests: number;
  newPatientsMonth: number;
  noShowRate30d: number;
  topServicesMonth: Array<{ name: string; count: number }>;
  birthdaysToday: Array<{ id: string; name: string; phone: string | null; age: number }>;
  /** Só vem para o administrador. */
  finance: {
    revenueMonthCents: number;
    approvedOpenCents: number;
    awaitingApprovalCents: number;
  } | null;
};

const hourFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

export default function Dashboard() {
  const [data, setData] = useState<Summary | null>(null);
  const [today, setToday] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const brandColor = useAuthStore((s) => s.user?.clinic?.primaryColor) || "#0D9488";

  useEffect(() => {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date();
    to.setHours(23, 59, 59, 999);
    Promise.all([
      api.get<Summary>("/dashboard/summary"),
      api.get<Appointment[]>(`/appointments?from=${from.toISOString()}&to=${to.toISOString()}`),
    ])
      .then(([s, a]) => {
        setData(s.data);
        setToday(a.data);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar"))
      .finally(() => setLoading(false));
  }, []);

  const chartData = (data?.weekCounts ?? []).map((w) => ({
    ...w,
    label: new Date(`${w.day}T00:00:00`).toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
    }),
  }));
  const topMax = Math.max(1, ...(data?.topServicesMonth ?? []).map((s) => s.count));

  return (
    <div className="flex flex-col gap-4">
      {error ? <ErrorState message={error} /> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[86px]" />)
        ) : (
          <>
            <StatCard
              label="Consultas hoje"
              value={String(data?.todayCount ?? 0)}
              icon={<CalendarCheck size={20} />}
              hint={data?.noShowCount ? `${data.noShowCount} falta(s) hoje` : undefined}
            />
            <StatCard
              label="Ocupação hoje"
              value={data?.occupancyPercent == null ? "—" : `${data.occupancyPercent}%`}
              icon={<TrendingUp size={20} />}
              tone="success"
              hint={
                data && data.occupancyPercent == null
                  ? "Sem expediente cadastrado para hoje"
                  : "Horas marcadas / expediente dos dentistas"
              }
            />
            <Link to="/agenda" className="block">
              <StatCard
                label="Solicitações pendentes"
                value={String(data?.pendingRequests ?? 0)}
                icon={<Inbox size={20} />}
                tone="warning"
                hint={data?.pendingRequests ? "Aguardando aprovação na agenda" : "Nenhum pedido em aberto"}
              />
            </Link>
            <StatCard
              label="Taxa de faltas (30 dias)"
              value={`${data?.noShowRate30d ?? 0}%`}
              icon={<CalendarX2 size={20} />}
              tone="warning"
              hint={`${data?.newPatientsMonth ?? 0} paciente(s) novo(s) no mês`}
            />
          </>
        )}
      </div>

      {data?.finance ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            label="Produção do mês"
            value={formatCents(data.finance.revenueMonthCents)}
            icon={<Wallet size={20} />}
            tone="success"
            hint="Procedimentos realizados no plano de tratamento"
          />
          <StatCard
            label="Aprovado a realizar"
            value={formatCents(data.finance.approvedOpenCents)}
            icon={<Stethoscope size={20} />}
            hint="Orçamentos aprovados ainda não executados"
          />
          <StatCard
            label="Orçamentos em aberto"
            value={formatCents(data.finance.awaitingApprovalCents)}
            icon={<UserPlus size={20} />}
            tone="warning"
            hint="Propostos e aguardando o paciente aprovar"
          />
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Volume da semana"
            subtitle="Consultas ativas por dia nos últimos 7 dias"
            icon={<TrendingUp size={18} />}
          />
          <div className="h-60">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
                  <CartesianGrid stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#94A3B8"
                    fontSize={12}
                    tickLine={false}
                    axisLine={{ stroke: "#E2E8F0" }}
                  />
                  <YAxis
                    allowDecimals={false}
                    stroke="#94A3B8"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "#F1F5F9" }}
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid #E2E8F0",
                      borderRadius: 8,
                      fontSize: 12,
                      color: "#0F172A",
                    }}
                    labelStyle={{ color: "#64748B" }}
                    formatter={(value: number) => [String(value), "Consultas"]}
                  />
                  <Bar dataKey="count" fill={brandColor} radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Tratamentos do mês"
            subtitle="Mais agendados"
            icon={<Stethoscope size={18} />}
          />
          {loading ? (
            <SkeletonRows rows={4} />
          ) : (data?.topServicesMonth ?? []).length === 0 ? (
            <p className="text-sm text-ink-muted">Nenhuma consulta no mês ainda.</p>
          ) : (
            <ul className="space-y-2.5">
              {data!.topServicesMonth.map((s) => (
                <li key={s.name} className="text-sm">
                  <div className="mb-1 flex justify-between gap-2">
                    <span className="truncate text-ink">{s.name}</span>
                    <span className="font-semibold tabular-nums text-ink">{s.count}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-canvas">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.round((s.count / topMax) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Agenda de hoje"
            subtitle={loading ? undefined : `${today.length} consulta(s)`}
            icon={<Clock size={18} />}
          />
          {loading ? (
            <SkeletonRows rows={3} />
          ) : today.length === 0 ? (
            <EmptyState
              icon={<Clock size={28} />}
              title="Nenhuma consulta hoje"
              description="Os agendamentos do dia aparecem aqui."
            />
          ) : (
            <ul className="divide-y divide-line">
              {today.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                  <span className="font-semibold tabular-nums text-ink">
                    {hourFmt.format(new Date(a.startsAt))}
                  </span>
                  {a.patient ? (
                    <Link to={`/pacientes/${a.patient.id}`} className="font-medium text-ink hover:text-primary">
                      {a.patient.name}
                    </Link>
                  ) : null}
                  <span className="text-ink-muted">{a.service.name}</span>
                  <span className="text-ink-soft">{a.professional.name}</span>
                  <StatusBadge status={a.status} className="ml-auto" />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Aniversariantes de hoje" icon={<Cake size={18} />} />
          {loading ? (
            <SkeletonRows rows={2} />
          ) : (data?.birthdaysToday ?? []).length === 0 ? (
            <p className="text-sm text-ink-muted">Nenhum paciente faz aniversário hoje.</p>
          ) : (
            <ul className="divide-y divide-line">
              {data!.birthdaysToday.map((b) => {
                const wa = whatsappUrl(b.phone);
                return (
                  <li key={b.id} className="flex items-center gap-2 py-2 text-sm">
                    <Link to={`/pacientes/${b.id}`} className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary">
                      {b.name}
                    </Link>
                    <span className="text-xs text-ink-muted">{b.age} anos</span>
                    {wa ? (
                      <a
                        href={wa}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-md p-1 text-success hover:bg-success-soft"
                        aria-label={`WhatsApp de ${b.name}`}
                      >
                        <MessageCircle size={15} />
                      </a>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
