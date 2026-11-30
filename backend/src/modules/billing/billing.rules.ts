import { BadRequestException } from "@nestjs/common";
import { BillingCycle, Prisma, SubscriptionStatus } from "@prisma/client";

/** Dias de teste grátis para clínica que se cadastra pelo site. */
export const TRIAL_DAYS = 14;
/** Tolerância depois do vencimento antes de bloquear o acesso. */
export const GRACE_DAYS = 5;

export type SubscriptionLike = {
  status: SubscriptionStatus;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
};

const DAY = 86_400_000;

/**
 * A clínica pode usar o sistema? Clínica sem assinatura (criada antes da
 * cobrança existir) continua liberada.
 */
export function hasAccess(sub: SubscriptionLike | null | undefined, now = new Date()): boolean {
  if (!sub) return true;
  switch (sub.status) {
    case "COMPLIMENTARY":
      return true;
    case "TRIALING":
      return !!sub.trialEndsAt && sub.trialEndsAt > now;
    case "ACTIVE":
    case "PAST_DUE":
      return !!sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() + GRACE_DAYS * DAY > now.getTime();
    case "CANCELED":
      // Cancelou: usa até o fim do que já pagou (ou do teste).
      return (
        (!!sub.currentPeriodEnd && sub.currentPeriodEnd > now) ||
        (!!sub.trialEndsAt && sub.trialEndsAt > now)
      );
    default:
      return false;
  }
}

/** Dias inteiros que faltam até a data (0 quando já passou). */
export function daysLeft(until: Date | null | undefined, now = new Date()) {
  if (!until) return null;
  return Math.max(0, Math.ceil((until.getTime() - now.getTime()) / DAY));
}

/** Fim do novo período pago: soma o ciclo a partir do que vier depois (hoje, teste ou período atual). */
export function nextPeriodEnd(sub: SubscriptionLike, cycle: BillingCycle, now = new Date()) {
  const candidates = [now, sub.currentPeriodEnd, sub.trialEndsAt].filter(
    (d): d is Date => !!d && d.getTime() >= now.getTime(),
  );
  const base = new Date(Math.max(...candidates.map((d) => d.getTime())));
  const end = new Date(base);
  if (cycle === "YEARLY") end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);
  return end;
}

/** Dentistas ativos na clínica (o que o plano limita). */
export function countDentists(db: Prisma.TransactionClient, clinicId: string, exceptUserId?: string) {
  return db.userClinicRole.count({
    where: { clinicId, role: "DENTIST", ...(exceptUserId ? { userId: { not: exceptUserId } } : {}) },
  });
}

/**
 * Antes de dar o papel de dentista a mais alguém: respeita o limite do plano.
 * Durante o teste não há limite (a clínica escolhe o plano ao assinar).
 */
export async function assertDentistSlot(db: Prisma.TransactionClient, clinicId: string, userId: string) {
  const already = await db.userClinicRole.findFirst({ where: { clinicId, userId, role: "DENTIST" } });
  if (already) return;
  const sub = await db.subscription.findUnique({ where: { clinicId }, include: { plan: true } });
  const max = sub?.status === "TRIALING" || sub?.status === "COMPLIMENTARY" ? null : sub?.plan?.maxProfessionals;
  if (max == null) return;
  const current = await countDentists(db, clinicId);
  if (current >= max) {
    throw new BadRequestException(
      `Seu plano ${sub?.plan?.name ?? ""} permite ${max} ${max === 1 ? "dentista" : "dentistas"}. Troque de plano em Assinatura para adicionar mais.`,
    );
  }
}
