import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { RemindersService } from "../src/modules/reminders/reminders.service";
import { disconnect, makeClinic, prisma, rejectsWith } from "./helpers";

describe("lembrete de consulta", () => {
  let c: Awaited<ReturnType<typeof makeClinic>>;
  const sent: Array<{ to: string; text: string }> = [];
  let reminders: RemindersService;

  before(async () => {
    c = await makeClinic();
    const mail = { configured: true, send: async (m: { to: string; text: string }) => void sent.push(m) };
    const config = { get: (key: string) => (key === "APP_URL" ? "https://app.test" : undefined) };
    reminders = new RemindersService(prisma(), mail as never, config as never);
  });
  after(disconnect);

  async function appointmentIn(hours: number, patient = c.ana) {
    const startsAt = new Date(Date.now() + hours * 3_600_000);
    return prisma().appointment.create({
      data: {
        clinicId: c.clinic.id,
        professionalId: c.dentistPro.id,
        patientProfileId: patient.profile.id,
        serviceId: c.service.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
        status: "SCHEDULED",
      },
    });
  }

  test("envia uma vez só para quem está nas próximas 24 h", async () => {
    const soon = await appointmentIn(5);
    await appointmentIn(40, c.bia); // longe demais
    await reminders.runOnce();
    const mine = sent.filter((m) => m.to === c.ana.user.email);
    assert.equal(mine.length, 1);
    assert.match(mine[0].text, /https:\/\/app\.test\/confirmar\?token=[a-f0-9]{48}/);
    assert.equal(sent.filter((m) => m.to === c.bia.user.email).length, 0);

    await reminders.runOnce();
    assert.equal(sent.filter((m) => m.to === c.ana.user.email).length, 1, "não reenvia");
    const row = await prisma().appointment.findUniqueOrThrow({ where: { id: soon.id } });
    assert.ok(row.reminderSentAt);
  });

  test("link confirma; depois de desmarcar não aceita mais resposta", async () => {
    const text = sent.find((m) => m.to === c.ana.user.email)!.text;
    const token = /token=([a-f0-9]{48})/.exec(text)![1];
    const info = await reminders.answer(token, "confirm");
    assert.equal(info.status, "CONFIRMED");
    const cancelled = await reminders.answer(token, "cancel");
    assert.equal(cancelled.status, "CANCELLED");
    await rejectsWith(reminders.answer(token, "confirm"), 400);
  });

  test("clínica com lembrete desligado não recebe", async () => {
    await prisma().clinic.update({ where: { id: c.clinic.id }, data: { remindersEnabled: false } });
    const before = sent.length;
    await appointmentIn(6, c.bia);
    await reminders.runOnce();
    assert.equal(sent.length, before);
  });

  test("token inexistente não revela nada", async () => {
    await rejectsWith(reminders.describe("f".repeat(48)), 404);
    await rejectsWith(reminders.describe("../etc"), 404);
  });
});
