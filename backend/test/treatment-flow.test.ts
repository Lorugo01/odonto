import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { TreatmentPlansService } from "../src/modules/treatment-plans/treatment-plans.service";
import { FinanceService } from "../src/modules/finance/finance.service";
import { disconnect, makeClinic, prisma, rejectsWith } from "./helpers";

describe("fluxo orçamento → aprovação → tratamento → cobrança", () => {
  let c: Awaited<ReturnType<typeof makeClinic>>;
  let plans: TreatmentPlansService;
  let finance: FinanceService;
  let planId = "";
  let itemId = "";

  before(async () => {
    c = await makeClinic();
    plans = new TreatmentPlansService(prisma());
    finance = new FinanceService(prisma());
  });
  after(disconnect);

  test("recepção não monta orçamento", async () => {
    await rejectsWith(
      plans.create(c.reception, {
        patientProfileId: c.ana.profile.id,
        items: [{ serviceId: c.service.id, tooth: "16" }],
      }),
      403,
    );
  });

  test("dentista monta e envia; total vem do catálogo", async () => {
    const plan = await plans.create(c.dentist, {
      patientProfileId: c.ana.profile.id,
      items: [
        { serviceId: c.service.id, tooth: "16" },
        { name: "Restauração", tooth: "26", unitCents: 15000 },
      ],
    });
    planId = plan.id;
    itemId = plan.items[0].id;
    assert.equal(plan.status, "DRAFT");
    assert.equal(plan.totalCents, 35000);
    const sent = await plans.send(c.dentist, planId);
    assert.equal(sent.status, "SENT");
    // Sem o aceite do paciente, nada é executado nem editado.
    await rejectsWith(plans.patchItem(c.dentist, planId, itemId, { status: "DONE" }), 400);
    await rejectsWith(plans.start(c.dentist, planId), 400);
  });

  test("não cobra orçamento ainda não aprovado", async () => {
    await rejectsWith(
      finance.create(c.reception, {
        patientProfileId: c.ana.profile.id,
        treatmentPlanId: planId,
        description: "Antes da aprovação",
        totalCents: 1000,
        installments: 1,
        firstDueDate: "2030-01-10",
      }),
      400,
      /aprovado/,
    );
  });

  test("só o próprio paciente aprova", async () => {
    await rejectsWith(plans.decide(c.dentist, planId, { decision: "APPROVED" }), 403);
    await rejectsWith(plans.decide(c.bia.auth, planId, { decision: "APPROVED" }), 403);
    const approved = await plans.decide(c.ana.auth, planId, { decision: "APPROVED" });
    assert.equal(approved.status, "APPROVED");
  });

  test("concluir um procedimento inicia o tratamento; depois conclui o plano", async () => {
    await rejectsWith(plans.complete(c.dentist, planId), 400);
    const started = await plans.patchItem(c.dentist, planId, itemId, { status: "DONE" });
    assert.equal(started.status, "IN_PROGRESS");
    const done = await plans.complete(c.dentist, planId);
    assert.equal(done.status, "COMPLETED");
  });

  test("cobrança respeita o saldo do orçamento", async () => {
    await rejectsWith(
      finance.create(c.reception, {
        patientProfileId: c.ana.profile.id,
        treatmentPlanId: planId,
        description: "Acima",
        totalCents: 35001,
        installments: 2,
        firstDueDate: "2030-01-10",
      }),
      400,
      /saldo/,
    );
    const rows = await finance.create(c.reception, {
      patientProfileId: c.ana.profile.id,
      treatmentPlanId: planId,
      description: "Tratamento",
      totalCents: 35000,
      installments: 2,
      firstDueDate: "2030-01-10",
      payFirstWith: "PIX",
    });
    assert.deepEqual(rows.map((r) => r.amountCents), [17500, 17500]);
    assert.equal(rows[0].status, "PAID");
    const summary = await finance.patientSummary(c.reception, c.ana.profile.id);
    assert.equal(summary.plans[0].toLaunchCents, 0);
    assert.equal(summary.totals.paidCents, 17500);
    assert.equal(summary.totals.openCents, 17500);
  });

  test("cancelar parcela devolve o saldo do orçamento; estorno só pelo admin", async () => {
    const summary = await finance.patientSummary(c.reception, c.ana.profile.id);
    const open = summary.receivables.find((r) => r.status === "PENDING")!;
    const paid = summary.receivables.find((r) => r.status === "PAID")!;
    await finance.cancel(c.reception, open.id);
    const after1 = await finance.patientSummary(c.reception, c.ana.profile.id);
    assert.equal(after1.plans[0].toLaunchCents, 17500);
    await rejectsWith(finance.reopen(c.reception, paid.id), 403);
    const reopened = await finance.reopen(c.admin, paid.id);
    assert.equal(reopened.status, "PENDING");
  });

  test("outra clínica não enxerga o paciente", async () => {
    const other = await makeClinic();
    await rejectsWith(finance.patientSummary(other.reception, c.ana.profile.id), 404);
  });
});
