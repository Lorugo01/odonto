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

/** Espaço para arquivos durante o teste grátis (antes de escolher o plano). */
export const TRIAL_STORAGE_MB = 1024;
const MB = 1024 * 1024;

export type StorageQuota = {
  usedBytes: number;
  /** null = sem limite */
  limitBytes: number | null;
  /** De onde vem o limite: ajuste do gestor, plano ou teste grátis. */
  source: "clinic" | "plan" | "trial" | "unlimited";
};

/**
 * Espaço dos arquivos dos pacientes. Ordem: ajuste feito pelo gestor na
 * clínica; plano assinado; teste grátis. Cortesia sem plano não tem limite.
 */
export async function storageQuota(db: Prisma.TransactionClient, clinicId: string): Promise<StorageQuota> {
  const [clinic, used] = await Promise.all([
    db.clinic.findUnique({
      where: { id: clinicId },
      select: { storageLimitMb: true, subscription: { select: { status: true, plan: { select: { storageMb: true } } } } },
    }),
    db.patientFile.aggregate({ where: { clinicId, deletedAt: null }, _sum: { sizeBytes: true } }),
  ]);
  const usedBytes = used._sum.sizeBytes ?? 0;
  if (clinic?.storageLimitMb != null) return { usedBytes, limitBytes: clinic.storageLimitMb * MB, source: "clinic" };
  const sub = clinic?.subscription;
  if (sub?.plan) {
    return sub.plan.storageMb == null
      ? { usedBytes, limitBytes: null, source: "unlimited" }
      : { usedBytes, limitBytes: sub.plan.storageMb * MB, source: "plan" };
  }
  if (sub?.status === "COMPLIMENTARY") return { usedBytes, limitBytes: null, source: "unlimited" };
  return { usedBytes, limitBytes: TRIAL_STORAGE_MB * MB, source: "trial" };
}

/** Recusa o envio que passaria do espaço da clínica. */
export async function assertStorageFor(db: Prisma.TransactionClient, clinicId: string, incomingBytes: number) {
  const quota = await storageQuota(db, clinicId);
  if (quota.limitBytes == null || quota.usedBytes + incomingBytes <= quota.limitBytes) return;
  const fmt = (b: number) => `${(b / 1024 ** 3).toFixed(b >= 1024 ** 3 ? 1 : 2).replace(".", ",")} GB`;
  throw new BadRequestException(
    `Espaço de arquivos esgotado (${fmt(quota.usedBytes)} de ${fmt(quota.limitBytes)}). ` +
      (quota.source === "trial"
        ? "Assine um plano em Assinatura para ter mais espaço."
        : "Troque para um plano maior em Assinatura ou remova arquivos que não precisa mais."),
  );
}
