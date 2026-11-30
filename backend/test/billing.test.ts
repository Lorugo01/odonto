import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { HttpException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { of } from "rxjs";
import { BillingService } from "../src/modules/billing/billing.service";
import { BillingInterceptor } from "../src/modules/billing/billing.interceptor";
import { SignupService } from "../src/modules/billing/signup.service";
import { assertDentistSlot, hasAccess, nextPeriodEnd } from "../src/modules/billing/billing.rules";
import { AsaasClient } from "../src/modules/billing/asaas.client";
import { AuthUser } from "../src/common/decorators/current-user.decorator";
import { disconnect, makeClinic, prisma, rejectsWith } from "./helpers";

const DAY = 86_400_000;
const config = (env: Record<string, string> = {}) =>
  ({ get: (k: string) => env[k] ?? (k === "NODE_ENV" ? "test" : undefined) }) as never;

describe("regras de acesso da assinatura", () => {
  const now = new Date("2027-03-10T12:00:00");
  const days = (n: number) => new Date(now.getTime() + n * DAY);

  test("teste grátis vale até o fim; depois bloqueia", () => {
    assert.equal(hasAccess({ status: "TRIALING", trialEndsAt: days(1), currentPeriodEnd: null }, now), true);
    assert.equal(hasAccess({ status: "TRIALING", trialEndsAt: days(-1), currentPeriodEnd: null }, now), false);
  });

  test("pago: tolerância de 5 dias depois do vencimento", () => {
    assert.equal(hasAccess({ status: "PAST_DUE", trialEndsAt: null, currentPeriodEnd: days(-4) }, now), true);
    assert.equal(hasAccess({ status: "PAST_DUE", trialEndsAt: null, currentPeriodEnd: days(-6) }, now), false);
  });

  test("cancelada usa até o fim do período; cortesia e clínica antiga sempre liberadas", () => {
    assert.equal(hasAccess({ status: "CANCELED", trialEndsAt: null, currentPeriodEnd: days(3) }, now), true);
    assert.equal(hasAccess({ status: "CANCELED", trialEndsAt: null, currentPeriodEnd: days(-1) }, now), false);
    assert.equal(hasAccess({ status: "COMPLIMENTARY", trialEndsAt: null, currentPeriodEnd: null }, now), true);
    assert.equal(hasAccess(null, now), true);
  });

  test("pagamento soma o ciclo a partir do que vier depois (dias de teste não se perdem)", () => {
    const trial = { status: "TRIALING" as const, trialEndsAt: days(5), currentPeriodEnd: null };
    const end = nextPeriodEnd(trial, "MONTHLY", now);
    assert.equal(end.toDateString(), new Date(2027, 3, 15).toDateString());
    const expired = { status: "PAST_DUE" as const, trialEndsAt: null, currentPeriodEnd: days(-10) };
    assert.equal(nextPeriodEnd(expired, "YEARLY", now).getFullYear(), 2028);
  });
});

describe("cadastro, assinatura e webhook", () => {
  let c: Awaited<ReturnType<typeof makeClinic>>;
  let billing: BillingService;

  before(async () => {
    c = await makeClinic();
    billing = new BillingService(prisma(), new AsaasClient(config()), config({ APP_URL: "https://app.test" }));
  });
  after(disconnect);

  test("cadastro pelo site cria clínica em teste com catálogo e entra logado", async () => {
    const sessions: string[] = [];
    const auth = { sessionFor: async (id: string) => (sessions.push(id), { token: "t", userId: id }) };
    const mail = { send: async () => undefined };
    const signup = new SignupService(prisma(), auth as never, mail as never);
    const email = `dono-${Date.now()}@teste.test`;
    await signup.signup({
      clinicName: "Clínica Nova Teste",
      name: "Dra. Dona",
      email,
      senha: "senha-forte",
      isDentist: true,
      acceptTerms: true,
    });
    const user = await prisma().user.findUniqueOrThrow({
      where: { email },
      include: { roles: { include: { clinic: { include: { subscription: true, services: true } } } } },
    });
    assert.equal(sessions[0], user.id);
    assert.deepEqual(user.roles.map((r) => r.role).sort(), ["CLINIC_ADMIN", "DENTIST"]);
    const clinic = user.roles[0].clinic;
    assert.equal(clinic.subscription?.status, "TRIALING");
    assert.ok(clinic.subscription!.trialEndsAt! > new Date(Date.now() + 13 * DAY));
    assert.ok(clinic.services.length >= 3);
    // Mesmo e-mail com senha errada: recusado.
    await rejectsWith(
      signup.signup({ clinicName: "X", name: "Y", email, senha: "senha-errada", acceptTerms: true }),
      409,
    );
    // Com a senha da conta: segunda clínica na mesma conta, sem duplicar o usuário.
    await signup.signup({ clinicName: "Segunda Clínica", name: "Y", email, senha: "senha-forte", acceptTerms: true });
    const again = await prisma().user.findUniqueOrThrow({ where: { email }, include: { roles: true } });
    assert.equal(sessions[1], user.id);
    assert.equal(new Set(again.roles.map((r) => r.clinicId)).size, 2);
  });

  test("assina em modo simulado, paga e libera; evento repetido não soma de novo", async () => {
    await prisma().subscription.create({
      data: { clinicId: c.clinic.id, status: "TRIALING", trialEndsAt: new Date(Date.now() - DAY) },
    });
    assert.equal((await billing.summary(c.admin)).subscription?.hasAccess, false);

    await rejectsWith(billing.subscribe(c.admin, { planCode: "clinica", cycle: "MONTHLY", document: "123" }), 400, /CPF/);
    const res = await billing.subscribe(c.admin, { planCode: "clinica", cycle: "MONTHLY", document: "52998224725" });
    assert.match(res.invoice?.invoiceUrl ?? "", /\/assinatura\?simular=sim_pay_/);
    const paymentId = new URL(res.invoice!.invoiceUrl!).searchParams.get("simular")!;

    const after1 = await billing.simulatePayment(c.admin, paymentId);
    assert.equal(after1.subscription?.status, "ACTIVE");
    assert.equal(after1.subscription?.hasAccess, true);
    const end1 = after1.subscription!.currentPeriodEnd!;

    const sub = await prisma().subscription.findUniqueOrThrow({ where: { clinicId: c.clinic.id } });
    const event = {
      id: "evt_repetido_1",
      event: "PAYMENT_RECEIVED",
      payment: { id: paymentId, subscription: sub.asaasSubscriptionId, value: 299, status: "RECEIVED", dueDate: "2030-01-01" },
    };
    await billing.handleEvent(event);
    await billing.handleEvent(event);
    const again = await billing.summary(c.admin);
    assert.equal(again.subscription!.currentPeriodEnd, end1, "o mesmo pagamento não estende duas vezes");
  });

  test("plano limita dentistas: Essencial (1) recusa um segundo", async () => {
    const plan = await prisma().plan.findUniqueOrThrow({ where: { code: "essencial" } });
    const other = await makeClinic();
    await prisma().subscription.create({
      data: { clinicId: other.clinic.id, status: "ACTIVE", planId: plan.id, currentPeriodEnd: new Date(Date.now() + 30 * DAY) },
    });
    // makeClinic já tem 2 dentistas: um terceiro passa do limite de 1.
    const extra = await prisma().user.create({ data: { email: `extra-${Date.now()}@t.test`, name: "Extra", passwordHash: "!" } });
    await rejectsWith(assertDentistSlot(prisma(), other.clinic.id, extra.id), 400, /permite 1 dentista/);
    // Quem já é dentista não conta como novo.
    await assertDentistSlot(prisma(), other.clinic.id, other.dentist.userId);
    // E a troca para um plano menor que a equipe é recusada.
    await rejectsWith(
      billing.subscribe(other.admin, { planCode: "essencial", cycle: "YEARLY", document: "52998224725" }),
      400,
      /2 dentistas/,
    );
  });

  test("webhook exige o token configurado", async () => {
    const secured = new BillingService(
      prisma(),
      new AsaasClient(config()),
      config({ ASAAS_WEBHOOK_TOKEN: "segredo-do-webhook" }),
    );
    await rejectsWith(secured.webhook(undefined, { event: "PAYMENT_RECEIVED" }), 401);
    await rejectsWith(secured.webhook("errado", { event: "PAYMENT_RECEIVED" }), 401);
    assert.deepEqual(await secured.webhook("segredo-do-webhook", { event: "PAYMENT_CREATED" }), { received: true });
  });

  test("API responde 402 para clínica bloqueada, menos nas rotas liberadas", () => {
    const interceptor = new BillingInterceptor(new Reflector());
    const ctx = (user: Partial<AuthUser> & { billingBlocked?: boolean }, allow = false) => {
      const handler = () => undefined;
      if (allow) Reflect.defineMetadata("allowUnpaid", true, handler);
      return {
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
        getHandler: () => handler,
        getClass: () => class {},
      } as never;
    };
    const next = { handle: () => of("ok") };
    const blocked = { roles: ["DENTIST"], isPlatformAdmin: false, billingBlocked: true } as never;
    assert.throws(
      () => interceptor.intercept(ctx(blocked), next),
      (e: unknown) => e instanceof HttpException && e.getStatus() === 402,
    );
    assert.doesNotThrow(() => interceptor.intercept(ctx(blocked, true), next));
    assert.doesNotThrow(() =>
      interceptor.intercept(ctx({ roles: [], isPlatformAdmin: true, billingBlocked: true }), next),
    );
  });
});
