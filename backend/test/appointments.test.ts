import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { AppointmentsService } from "../src/modules/appointments/appointments.service";
import { ScheduleBlocksService } from "../src/modules/schedule-blocks/schedule-blocks.service";
import { disconnect, future, makeClinic, prisma, rejectsWith } from "./helpers";

describe("agenda: choque de horário e bloqueios", () => {
  let c: Awaited<ReturnType<typeof makeClinic>>;
  let appointments: AppointmentsService;
  let blocks: ScheduleBlocksService;

  before(async () => {
    c = await makeClinic();
    appointments = new AppointmentsService(prisma());
    blocks = new ScheduleBlocksService(prisma());
  });
  after(disconnect);

  const book = (startsAt: Date, patient: string, professionalId: string) =>
    appointments.create(c.reception, {
      patientProfileId: patient,
      professionalId,
      serviceId: c.service.id,
      startsAt: startsAt.toISOString(),
    });

  test("mesmo dentista, horário sobreposto: recusa", async () => {
    await book(future(3, 10), c.ana.profile.id, c.dentistPro.id);
    await rejectsWith(book(future(3, 10, 15), c.bia.profile.id, c.dentistPro.id), 400, /dentista/);
  });

  test("encostado (termina 10:30, começa 10:30): aceita", async () => {
    const a = await book(future(3, 10, 30), c.bia.profile.id, c.dentistPro.id);
    assert.equal(a.status, "SCHEDULED");
  });

  test("mesmo paciente com outro dentista no mesmo horário: recusa", async () => {
    await rejectsWith(book(future(3, 10), c.ana.profile.id, c.adminPro.id), 400, /paciente/);
  });

  test("cancelar libera o horário", async () => {
    const a = await book(future(4, 9), c.ana.profile.id, c.dentistPro.id);
    await appointments.patch(c.reception, a.id, { status: "CANCELLED" });
    const again = await book(future(4, 9), c.bia.profile.id, c.dentistPro.id);
    assert.equal(again.status, "SCHEDULED");
  });

  test("situação final não volta atrás", async () => {
    const a = await book(future(4, 14), c.ana.profile.id, c.dentistPro.id);
    await appointments.patch(c.reception, a.id, { status: "NO_SHOW" });
    await rejectsWith(appointments.patch(c.reception, a.id, { status: "SCHEDULED" }), 400);
  });

  test("bloqueio do dentista impede marcar e remarcar para o período", async () => {
    await blocks.create(c.reception, {
      professionalId: c.dentistPro.id,
      startsAt: future(5, 12).toISOString(),
      endsAt: future(5, 13).toISOString(),
      reason: "Almoço",
    });
    await rejectsWith(book(future(5, 12, 30), c.ana.profile.id, c.dentistPro.id), 400, /bloqueado/);
    // Outro dentista continua livre.
    await book(future(5, 12, 30), c.ana.profile.id, c.adminPro.id);
    const other = await book(future(5, 15), c.bia.profile.id, c.dentistPro.id);
    await rejectsWith(
      appointments.patch(c.reception, other.id, { startsAt: future(5, 12).toISOString() }),
      400,
      /bloqueado/,
    );
  });

  test("feriado da clínica toda bloqueia todos os dentistas", async () => {
    const start = future(6, 0);
    const end = future(7, 0);
    const res = await blocks.create(c.admin, { startsAt: start.toISOString(), endsAt: end.toISOString(), reason: "Feriado" });
    assert.equal(res.block.professionalId, null);
    await rejectsWith(book(future(6, 9), c.ana.profile.id, c.adminPro.id), 400, /Feriado/);
    await rejectsWith(book(future(6, 9), c.bia.profile.id, c.dentistPro.id), 400, /Feriado/);
  });

  test("dentista só bloqueia a própria agenda", async () => {
    await rejectsWith(
      blocks.create(c.dentist, {
        professionalId: c.adminPro.id,
        startsAt: future(8, 8).toISOString(),
        endsAt: future(8, 9).toISOString(),
        reason: "Curso",
      }),
      403,
    );
  });

  test("paciente só pede (REQUESTED) e não remarca", async () => {
    const req = await appointments.create(c.ana.auth, {
      professionalId: c.dentistPro.id,
      serviceId: c.service.id,
      startsAt: future(9, 11).toISOString(),
    });
    assert.equal(req.status, "REQUESTED");
    await rejectsWith(
      appointments.patch(c.ana.auth, req.id, { startsAt: future(9, 15).toISOString() }),
      403,
    );
    // O pedido já reserva o horário.
    await rejectsWith(book(future(9, 11), c.bia.profile.id, c.dentistPro.id), 400);
  });

  test("dentista sem papel administrativo vê só a própria agenda", async () => {
    const from = future(2, 0).toISOString();
    const to = future(10, 23).toISOString();
    const mine = await appointments.list(c.dentist, from, to);
    assert.ok(mine.length > 0);
    assert.ok(mine.every((a) => a.professional.id === c.dentistPro.id));
    const all = await appointments.list(c.reception, from, to);
    assert.ok(all.some((a) => a.professional.id === c.adminPro.id));
  });
});
