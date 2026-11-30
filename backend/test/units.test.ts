import { test } from "node:test";
import assert from "node:assert/strict";
import { splitInstallments } from "../src/modules/finance/finance.service";
import { addMonths } from "../src/common/utils/date.util";
import { detectMime } from "../src/modules/patient-files/patient-files.service";
import { whatsappNumber } from "../src/modules/reminders/reminders.service";
import { can, isPatientOnly } from "../src/common/utils/permissions.util";
import { RolesGuard } from "../src/common/guards/roles.guard";
import { AuthUser } from "../src/common/decorators/current-user.decorator";

test("parcelas: somam o total e o resto fica na primeira", () => {
  assert.deepEqual(splitInstallments(100000, 3), [33334, 33333, 33333]);
  assert.deepEqual(splitInstallments(5000, 1), [5000]);
  for (const [total, n] of [[99999, 7], [1, 1], [123456, 24]] as const) {
    const parts = splitInstallments(total, n);
    assert.equal(parts.length, n);
    assert.equal(parts.reduce((a, b) => a + b, 0), total);
  }
});

test("vencimento mensal: 31/jan cai no último dia de fevereiro", () => {
  const jan31 = new Date(2027, 0, 31);
  assert.equal(addMonths(jan31, 1).getDate(), 28);
  assert.equal(addMonths(jan31, 2).getDate(), 31);
  assert.equal(addMonths(new Date(2028, 0, 31), 1).getDate(), 29);
});

test("arquivo: tipo vem do conteúdo, não do nome", () => {
  const png = Buffer.from("89504E470D0A1A0A0000000D49484452", "hex");
  assert.equal(detectMime(png), "image/png");
  assert.equal(detectMime(Buffer.from("%PDF-1.7 qualquer coisa")), "application/pdf");
  assert.equal(detectMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), "image/jpeg");
  assert.equal(detectMime(Buffer.from("<html><script>alert(1)</script>")), null);
});

test("whatsapp: acrescenta o 55 e recusa número curto", () => {
  assert.equal(whatsappNumber("(11) 98765-4321"), "5511987654321");
  assert.equal(whatsappNumber("5511987654321"), "5511987654321");
  assert.equal(whatsappNumber("1234"), null);
  assert.equal(whatsappNumber(null), null);
});

function user(roles: AuthUser["roles"], isPlatformAdmin = false): AuthUser {
  return {
    userId: "u",
    email: "u@x.test",
    name: "U",
    role: roles[0] ?? "PATIENT",
    roles,
    clinicId: "c",
    clinicName: "C",
    isPlatformAdmin,
  };
}

test("permissões: papéis acumulados e paciente puro", () => {
  assert.equal(can(user(["RECEPTION"]), "CLINIC_ADMIN"), false);
  assert.equal(can(user(["RECEPTION", "DENTIST"]), "DENTIST"), true);
  assert.equal(can(user([], true), "CLINIC_ADMIN"), true);
  assert.equal(isPatientOnly(user(["PATIENT"])), true);
  // Dentista que também é paciente continua sendo equipe.
  assert.equal(isPatientOnly(user(["PATIENT", "DENTIST"])), false);
});

test("RolesGuard: bloqueia quem não tem o papel exigido", () => {
  const guardFor = (required: AuthUser["roles"] | undefined) =>
    new RolesGuard({ getAllAndOverride: () => required } as never);
  const ctx = (u: AuthUser | undefined) =>
    ({
      getHandler: () => null,
      getClass: () => null,
      switchToHttp: () => ({ getRequest: () => ({ user: u }) }),
    }) as never;

  // Financeiro: administração e recepção.
  const finance = guardFor(["CLINIC_ADMIN", "RECEPTION"]);
  assert.equal(finance.canActivate(ctx(user(["RECEPTION"]))), true);
  assert.throws(() => finance.canActivate(ctx(user(["DENTIST"]))), /Sem permissão/);
  assert.throws(() => finance.canActivate(ctx(user(["PATIENT"]))), /Sem permissão/);
  assert.throws(() => finance.canActivate(ctx(undefined)));
  // Rota sem @Roles: liberada para qualquer usuário autenticado.
  assert.equal(guardFor(undefined).canActivate(ctx(user(["PATIENT"]))), true);
});
