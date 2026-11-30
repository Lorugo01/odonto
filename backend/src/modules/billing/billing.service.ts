import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { BillingCycle, Prisma } from "@prisma/client";
import { randomBytes, timingSafeEqual } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { localDateKey } from "../../common/utils/date.util";
import { AsaasClient, AsaasPayment } from "./asaas.client";
import { storageQuota, countDentists, daysLeft, hasAccess, nextPeriodEnd } from "./billing.rules";

const PAID = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);

export type SubscribeInput = {
  planCode: string;
  cycle: BillingCycle;
  document: string;
  email?: string;
};

type AsaasWebhook = {
  id?: string;
  event?: string;
  payment?: AsaasPayment;
  subscription?: { id: string };
};

/**
 * Assinatura das clínicas: plano, cobrança recorrente no Asaas e liberação
 * do acesso a cada pagamento confirmado (webhook).
 *
 * Sem ASAAS_API_KEY, fora de produção, funciona em modo simulado: a fatura
 * aponta para a própria tela de assinatura, onde dá para "pagar" de mentira.
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger("Billing");

  constructor(
    private readonly prisma: PrismaService,
    private readonly asaas: AsaasClient,
    private readonly config: ConfigService,
  ) {}

  get mode(): "asaas" | "simulated" | "off" {
    if (this.asaas.configured) return "asaas";
    return this.config.get<string>("NODE_ENV") === "production" ? "off" : "simulated";
  }

  async plans() {
    const rows = await this.prisma.plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
    return rows.map(mapPlan);
  }

  async summary(user: AuthUser) {
    const [sub, payments, dentists, plans, storage] = await Promise.all([
      this.prisma.subscription.findUnique({ where: { clinicId: user.clinicId }, include: { plan: true } }),
      this.prisma.billingPayment.findMany({
        where: { clinicId: user.clinicId },
        orderBy: { dueDate: "desc" },
        take: 24,
      }),
      countDentists(this.prisma, user.clinicId),
      this.plans(),
      storageQuota(this.prisma, user.clinicId),
    ]);
    return {
      mode: this.mode,
      dentists,
      storage,
      plans,
      subscription: sub
        ? {
            status: sub.status,
            cycle: sub.cycle,
            plan: sub.plan ? mapPlan(sub.plan) : null,
            trialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
            trialDaysLeft: sub.status === "TRIALING" ? daysLeft(sub.trialEndsAt) : null,
            currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
            canceledAt: sub.canceledAt?.toISOString() ?? null,
            billingDocument: sub.billingDocument,
            billingEmail: sub.billingEmail,
            hasAccess: hasAccess(sub),
            hasRecurring: !!sub.asaasSubscriptionId && sub.status !== "CANCELED",
          }
        : null,
      payments: payments.map((p) => ({
        id: p.id,
        valueCents: p.valueCents,
        status: p.status,
        billingType: p.billingType,
        dueDate: localDateKey(p.dueDate),
        paidAt: p.paidAt?.toISOString() ?? null,
        invoiceUrl: p.invoiceUrl,
        description: p.description,
        simulated: p.externalId.startsWith("sim_"),
      })),
    };
  }

  /**
   * Assina (ou troca de plano). Cria a cobrança recorrente e devolve o link da
   * primeira fatura; o acesso é renovado quando o pagamento for confirmado.
   */
  async subscribe(user: AuthUser, input: SubscribeInput) {
    if (this.mode === "off") throw new ServiceUnavailableException("Pagamento ainda não configurado");
    const plan = await this.prisma.plan.findFirst({ where: { code: input.planCode, active: true } });
    if (!plan) throw new NotFoundException("Plano não encontrado");
    const dentists = await countDentists(this.prisma, user.clinicId);
    if (plan.maxProfessionals != null && dentists > plan.maxProfessionals) {
      throw new BadRequestException(
        `A clínica tem ${dentists} dentistas e o plano ${plan.name} permite ${plan.maxProfessionals}. Escolha um plano maior.`,
      );
    }
    // Plano menor que os arquivos já guardados: a clínica ficaria sem poder enviar nada.
    const { usedBytes } = await storageQuota(this.prisma, user.clinicId);
    if (plan.storageMb != null && usedBytes > plan.storageMb * 1024 * 1024) {
      throw new BadRequestException(
        `A clínica já usa ${(usedBytes / 1024 ** 3).toFixed(1).replace(".", ",")} GB em arquivos e o plano ${plan.name} tem ${Math.round(plan.storageMb / 1024)} GB. Escolha um plano maior.`,
      );
    }
    const document = input.document.replace(/\D/g, "");
    if (document.length !== 11 && document.length !== 14) {
      throw new BadRequestException("Informe um CPF ou CNPJ válido");
    }

    const clinic = await this.prisma.clinic.findUniqueOrThrow({ where: { id: user.clinicId } });
    let sub = await this.prisma.subscription.findUnique({ where: { clinicId: clinic.id } });
    if (!sub) {
      sub = await this.prisma.subscription.create({ data: { clinicId: clinic.id, status: "TRIALING" } });
    }
    if (sub.status === "COMPLIMENTARY") {
      throw new BadRequestException("Sua clínica está liberada pela MeuOdonto, sem cobrança.");
    }

    const valueCents = input.cycle === "YEARLY" ? plan.yearlyCents : plan.monthlyCents;
    const email = (input.email || sub.billingEmail || clinic.email || user.email || "").toLowerCase();
    const description = `MeuOdonto ${plan.name} (${input.cycle === "YEARLY" ? "anual" : "mensal"})`;
    const reactivating = sub.status === "CANCELED" || !sub.asaasSubscriptionId;

    let externalSubscription = reactivating ? null : sub.asaasSubscriptionId;
    let customerId = sub.asaasCustomerId;

    if (this.mode === "asaas") {
      if (!customerId) {
        const customer = await this.asaas.createCustomer({
          name: clinic.legalName || clinic.name,
          cpfCnpj: document,
          email,
          mobilePhone: clinic.phone?.replace(/\D/g, "") || undefined,
          externalReference: clinic.id,
        });
        customerId = customer.id;
      } else if (document !== sub.billingDocument || email !== sub.billingEmail) {
        await this.asaas.updateCustomer(customerId, { cpfCnpj: document, email });
      }
      if (externalSubscription) {
        await this.asaas.updateSubscription(externalSubscription, {
          value: valueCents / 100,
          cycle: input.cycle,
          description,
        });
      } else {
        const created = await this.asaas.createSubscription({
          customer: customerId,
          value: valueCents / 100,
          cycle: input.cycle,
          nextDueDate: localDateKey(new Date()),
          description,
          externalReference: clinic.id,
        });
        externalSubscription = created.id;
      }
    } else if (!externalSubscription) {
      externalSubscription = `sim_sub_${randomBytes(8).toString("hex")}`;
    }

    sub = await this.prisma.subscription.update({
      where: { id: sub.id },
      data: {
        planId: plan.id,
        cycle: input.cycle,
        billingDocument: document,
        billingEmail: email,
        asaasCustomerId: customerId,
        asaasSubscriptionId: externalSubscription,
        cancelAtPeriodEnd: false,
        canceledAt: null,
        // Volta a contar a partir do pagamento; o acesso segue o que já tinha.
        status: sub.status === "CANCELED" ? (sub.currentPeriodEnd ? "ACTIVE" : "TRIALING") : sub.status,
      },
    });

    // Primeira fatura em aberto (para o cliente pagar agora).
    let invoice: { invoiceUrl: string | null; valueCents: number; dueDate: string } | null = null;
    if (this.mode === "asaas") {
      const payments = await this.asaas.subscriptionPayments(externalSubscription);
      for (const p of payments) await this.upsertPayment(clinic.id, p);
      const open = payments.find((p) => !PAID.has(p.status) && p.status !== "REFUNDED");
      if (open) invoice = { invoiceUrl: open.invoiceUrl ?? null, valueCents: Math.round(open.value * 100), dueDate: open.dueDate };
    } else {
      const pending = await this.prisma.billingPayment.findFirst({
        where: { clinicId: clinic.id, status: "PENDING" },
      });
      const externalId = pending?.externalId ?? `sim_pay_${randomBytes(8).toString("hex")}`;
      const appUrl = this.config.get<string>("APP_URL") ?? "http://localhost:5173";
      const row = await this.prisma.billingPayment.upsert({
        where: { externalId },
        create: {
          clinicId: clinic.id,
          externalId,
          valueCents,
          status: "PENDING",
          billingType: "UNDEFINED",
          dueDate: new Date(),
          description,
          invoiceUrl: `${appUrl}/assinatura?simular=${externalId}`,
        },
        update: { valueCents, description },
      });
      invoice = { invoiceUrl: row.invoiceUrl, valueCents, dueDate: localDateKey(row.dueDate) };
    }

    await this.audit(user, "SUBSCRIBE", sub.id);
    return { invoice, summary: await this.summary(user) };
  }

  /** Cancela a renovação. O acesso continua até o fim do período já pago. */
  async cancel(user: AuthUser) {
    const sub = await this.prisma.subscription.findUnique({ where: { clinicId: user.clinicId } });
    if (!sub || !sub.asaasSubscriptionId || sub.status === "CANCELED") {
      throw new BadRequestException("Não há assinatura ativa para cancelar");
    }
    if (this.mode === "asaas" && !sub.asaasSubscriptionId.startsWith("sim_")) {
      await this.asaas.cancelSubscription(sub.asaasSubscriptionId);
    }
    await this.prisma.subscription.update({
      where: { id: sub.id },
      data: { status: "CANCELED", cancelAtPeriodEnd: true, canceledAt: new Date() },
    });
    await this.audit(user, "CANCEL", sub.id);
    return this.summary(user);
  }

  /** Modo simulado: marca a fatura como paga, como faria o webhook do Asaas. */
  async simulatePayment(user: AuthUser, externalId: string) {
    if (this.mode !== "simulated") throw new ForbiddenException("Disponível só no modo de teste");
    const payment = await this.prisma.billingPayment.findFirst({
      where: { externalId, clinicId: user.clinicId },
    });
    if (!payment || !externalId.startsWith("sim_")) throw new NotFoundException("Fatura não encontrada");
    const sub = await this.prisma.subscription.findUniqueOrThrow({ where: { clinicId: user.clinicId } });
    await this.handleEvent({
      id: `sim_evt_${randomBytes(6).toString("hex")}`,
      event: "PAYMENT_RECEIVED",
      payment: {
        id: externalId,
        subscription: sub.asaasSubscriptionId,
        value: payment.valueCents / 100,
        status: "RECEIVED",
        billingType: "PIX",
        dueDate: localDateKey(payment.dueDate),
        paymentDate: localDateKey(new Date()),
        invoiceUrl: payment.invoiceUrl,
        description: payment.description,
      },
    });
    return this.summary(user);
  }

  /** Webhook do Asaas. Autenticado pelo token configurado no painel do Asaas. */
  async webhook(token: string | undefined, body: AsaasWebhook) {
    const expected = this.config.get<string>("ASAAS_WEBHOOK_TOKEN");
    if (!expected || !token || !safeEqual(token, expected)) throw new UnauthorizedException();
    await this.handleEvent(body);
    return { received: true };
  }

  async handleEvent(body: AsaasWebhook) {
    if (!body?.event) return;
    if (body.id) {
      // O Asaas reenvia eventos até receber 200: processa cada um uma vez só.
      try {
        await this.prisma.billingEvent.create({ data: { id: body.id, type: body.event } });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return;
        throw e;
      }
    }

    if (body.event.startsWith("SUBSCRIPTION_") && body.subscription?.id) {
      if (body.event === "SUBSCRIPTION_DELETED" || body.event === "SUBSCRIPTION_INACTIVATED") {
        await this.prisma.subscription.updateMany({
          where: { asaasSubscriptionId: body.subscription.id, status: { not: "CANCELED" } },
          data: { status: "CANCELED", canceledAt: new Date() },
        });
      }
      return;
    }

    const payment = body.payment;
    if (!payment?.subscription) return;
    const sub = await this.prisma.subscription.findUnique({
      where: { asaasSubscriptionId: payment.subscription },
    });
    if (!sub) {
      this.logger.warn(`Evento ${body.event} para assinatura desconhecida ${payment.subscription}`);
      return;
    }

    const before = await this.prisma.billingPayment.findUnique({ where: { externalId: payment.id } });
    await this.upsertPayment(sub.clinicId, payment);

    switch (body.event) {
      case "PAYMENT_RECEIVED":
      case "PAYMENT_CONFIRMED": {
        if (before?.paidAt) return; // já contado (CONFIRMED seguido de RECEIVED)
        await this.prisma.subscription.update({
          where: { id: sub.id },
          data: {
            status: sub.status === "CANCELED" ? "CANCELED" : "ACTIVE",
            currentPeriodEnd: nextPeriodEnd(sub, sub.cycle),
          },
        });
        await this.prisma.auditLog.create({
          data: { clinicId: sub.clinicId, action: "PAYMENT_RECEIVED", entity: "Subscription", entityId: sub.id },
        });
        return;
      }
      case "PAYMENT_OVERDUE":
        if (sub.status === "ACTIVE") {
          await this.prisma.subscription.update({ where: { id: sub.id }, data: { status: "PAST_DUE" } });
        }
        return;
      default:
        return;
    }
  }

  private async upsertPayment(clinicId: string, p: AsaasPayment) {
    const paidOn = p.clientPaymentDate ?? p.paymentDate ?? p.confirmedDate ?? null;
    const data = {
      valueCents: Math.round(p.value * 100),
      status: p.status,
      billingType: p.billingType ?? null,
      dueDate: new Date(`${p.dueDate}T12:00:00`),
      paidAt: PAID.has(p.status) ? (paidOn ? new Date(`${paidOn}T12:00:00`) : new Date()) : null,
      invoiceUrl: p.invoiceUrl ?? null,
      description: p.description ?? null,
    };
    await this.prisma.billingPayment.upsert({
      where: { externalId: p.id },
      create: { clinicId, externalId: p.id, ...data },
      update: data,
    });
  }

  private audit(user: AuthUser, action: string, entityId: string) {
    return this.prisma.auditLog.create({
      data: { clinicId: user.clinicId, userId: user.userId, action, entity: "Subscription", entityId },
    });
  }
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function mapPlan(p: {
  code: string;
  name: string;
  description: string | null;
  maxProfessionals: number | null;
  storageMb: number | null;
  monthlyCents: number;
  yearlyCents: number;
}) {
  return {
    code: p.code,
    name: p.name,
    description: p.description,
    maxProfessionals: p.maxProfessionals,
    storageMb: p.storageMb,
    monthlyCents: p.monthlyCents,
    yearlyCents: p.yearlyCents,
  };
}
