export type DayHours = { weekday: number; enabled: boolean; startMin: number; endMin: number };

export type AgendaPro = {
  id: string;
  userId: string;
  name: string;
  specialty?: string | null;
  hours: DayHours[];
};

export type ScheduleBlock = {
  id: string;
  professionalId: string | null;
  professionalName: string | null;
  startsAt: string;
  endsAt: string;
  reason: string;
};

const hm = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** "12:00–13:00", ou "dia inteiro" quando cobre o dia. */
export function blockRange(b: Pick<ScheduleBlock, "startsAt" | "endsAt">, day?: Date) {
  const start = new Date(b.startsAt);
  const end = new Date(b.endsAt);
  if (day) {
    const dayStart = new Date(day);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    if (start <= dayStart && end >= dayEnd) return "dia inteiro";
  }
  return `${hm.format(start)}–${hm.format(end)}`;
}

/** O bloqueio alcança o dentista (dele ou da clínica toda) e cruza o intervalo. */
export function blockHits(b: ScheduleBlock, professionalId: string | null, from: Date, to: Date) {
  if (b.professionalId && professionalId && b.professionalId !== professionalId) return false;
  return new Date(b.startsAt) < to && new Date(b.endsAt) > from;
}
