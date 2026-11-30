import { BadRequestException } from "@nestjs/common";

/** Converte `YYYY-MM-DD` em meia-noite local (o servidor roda no fuso da clínica, TZ). */
export function parseLocalDate(value: string, label = "Data"): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) {
    throw new BadRequestException(`${label} inválida`);
  }
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) throw new BadRequestException(`${label} inválida`);
  return date;
}

export function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function endOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

/** Mesmo dia nos meses seguintes; em meses mais curtos cai no último dia. */
export function addMonths(d: Date, months: number) {
  const x = new Date(d);
  const day = x.getDate();
  x.setDate(1);
  x.setMonth(x.getMonth() + months);
  const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(day, last));
  return x;
}

/** `YYYY-MM-DD` no fuso local. */
export function localDateKey(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
