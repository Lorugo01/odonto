import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "crypto";
import { assertStorageFor, storageQuota, TRIAL_STORAGE_MB } from "../src/modules/billing/billing.rules";
import { disconnect, makeClinic, prisma, rejectsWith } from "./helpers";

const MB = 1024 * 1024;

describe("espaço de arquivos por plano", () => {
  let c: Awaited<ReturnType<typeof makeClinic>>;

  async function addFile(sizeBytes: number, deleted = false) {
    await prisma().patientFile.create({
      data: {
        clinicId: c.clinic.id,
        patientProfileId: c.ana.profile.id,
        category: "XRAY",
        title: "raio-x",
        originalName: "rx.jpg",
        mimeType: "image/jpeg",
        sizeBytes,
        storageKey: `${c.clinic.id}/${randomBytes(8).toString("hex")}`,
        deletedAt: deleted ? new Date() : null,
      },
    });
  }

  before(async () => {
    c = await makeClinic();
  });
  after(disconnect);

  test("teste grátis tem 1 GB e arquivo removido não conta", async () => {
    await addFile(600 * MB);
    await addFile(900 * MB, true);
    const quota = await storageQuota(prisma(), c.clinic.id);
    assert.equal(quota.source, "trial");
    assert.equal(quota.limitBytes, TRIAL_STORAGE_MB * MB);
    assert.equal(quota.usedBytes, 600 * MB);
    await assertStorageFor(prisma(), c.clinic.id, 400 * MB);
    await rejectsWith(assertStorageFor(prisma(), c.clinic.id, 500 * MB), 400, /Assine um plano/);
  });

  test("plano define o espaço e o gestor pode ajustar por clínica", async () => {
    const plan = await prisma().plan.create({
      data: { code: `p-${c.clinic.id}`, name: "Pequeno", monthlyCents: 100, yearlyCents: 1000, storageMb: 700 },
    });
    await prisma().subscription.create({ data: { clinicId: c.clinic.id, status: "ACTIVE", planId: plan.id } });
    assert.equal((await storageQuota(prisma(), c.clinic.id)).limitBytes, 700 * MB);
    await rejectsWith(assertStorageFor(prisma(), c.clinic.id, 200 * MB), 400, /plano maior/);

    await prisma().clinic.update({ where: { id: c.clinic.id }, data: { storageLimitMb: 2048 } });
    const quota = await storageQuota(prisma(), c.clinic.id);
    assert.equal(quota.source, "clinic");
    await assertStorageFor(prisma(), c.clinic.id, 200 * MB);

    // Plano sem limite e sem ajuste: ilimitado.
    await prisma().clinic.update({ where: { id: c.clinic.id }, data: { storageLimitMb: null } });
    await prisma().plan.update({ where: { id: plan.id }, data: { storageMb: null } });
    assert.equal((await storageQuota(prisma(), c.clinic.id)).limitBytes, null);
  });
});
