import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcrypt";
import { AuthService } from "../src/modules/auth/auth.service";
import { MailService } from "../src/modules/mail/mail.service";
import { PatientsService } from "../src/modules/patients/patients.service";
import { disconnect, makeClinic, prisma, rejectsWith } from "./helpers";

function tokenFrom(link: string | null) {
  assert.ok(link, "sem SMTP o link volta na resposta");
  return new URL(link).searchParams.get("token")!;
}

describe("paciente em duas clínicas e cadastros", () => {
  let a: Awaited<ReturnType<typeof makeClinic>>;
  let b: Awaited<ReturnType<typeof makeClinic>>;
  let auth: AuthService;
  let patients: PatientsService;

  before(async () => {
    a = await makeClinic();
    b = await makeClinic();
    const config = new ConfigService({});
    auth = new AuthService(prisma(), new JwtService({ secret: "teste" }), new MailService(config), config);
    patients = new PatientsService(prisma(), auth);
    // Ana já usa o app da clínica A, com senha própria.
    await prisma().user.update({
      where: { id: a.ana.user.id },
      data: { emailVerifiedAt: new Date(), passwordHash: await bcrypt.hash("senha-da-ana", 10) },
    });
    await prisma().patientChart.create({
      data: { clinicId: a.clinic.id, patientProfileId: a.ana.profile.id, name: "Ana Souza (A)", phoneMobile: "11911110000" },
    });
  });
  after(disconnect);

  test("cadastro pela equipe não tem senha fixa: sem e-mail fica só a ficha", async () => {
    const semEmail = await patients.create(a.reception, { name: "Caio Sem Email", phone: "11900000001" });
    assert.equal(semEmail.access, "NO_EMAIL");
    assert.equal(semEmail.inviteLink, null);
    const comEmail = await patients.create(a.reception, {
      name: "Duda Menor",
      email: `duda-${a.clinic.id}@teste.test`,
      guardianName: "Mãe da Duda",
      guardianPhone: "11900000002",
    });
    assert.equal(comEmail.access, "INVITED");
    const user = await prisma().user.findUniqueOrThrow({ where: { email: `duda-${a.clinic.id}@teste.test` } });
    assert.equal(await bcrypt.compare("senha123", user.passwordHash), false);
    const chart = await prisma().patientChart.findFirstOrThrow({ where: { patientProfileId: comEmail.id } });
    assert.equal(chart.guardianName, "Mãe da Duda");

    // Convite aceito: cria a senha, confirma o e-mail e entra.
    await auth.resetPassword({ token: tokenFrom(comEmail.inviteLink), senha: "senha-nova-1" });
    const session = await auth.login({ email: user.email!, senha: "senha-nova-1" });
    assert.equal(session.user.clinicId, a.clinic.id);

    // Quem não tinha e-mail ganha o convite depois, pela ficha.
    const invited = await patients.invite(a.reception, semEmail.id, { email: `caio-${a.clinic.id}@teste.test` });
    assert.equal(invited.access, "INVITED");
    assert.ok(invited.inviteLink);
  });

  test("clínica B vincula conta existente sem ver os dados da clínica A", async () => {
    const created = await patients.create(b.reception, {
      name: "Ana S. (B)",
      email: a.ana.user.email!,
      birthDate: "1990-05-01",
    });
    assert.equal(created.linkedExisting, true);
    assert.equal(created.name, "Ana S. (B)");
    assert.equal(created.phone, null, "o telefone que a clínica A cadastrou não aparece para B");

    const inB = await patients.get(b.reception, created.id);
    assert.equal(inB.patient.name, "Ana S. (B)");
    assert.equal(inB.chart.phoneMobile, null);

    await patients.updateChart(b.reception, created.id, { name: "Ana Souza B", phoneMobile: "21922220000" });
    const inA = await patients.get(a.reception, a.ana.profile.id);
    assert.equal(inA.patient.name, "Ana Souza (A)", "editar em B não muda a ficha de A");
    assert.equal(inA.chart.phoneMobile, "11911110000");

    await rejectsWith(patients.create(b.reception, { name: "De novo", email: a.ana.user.email! }), 409);
  });

  test("autocadastro com conta existente: senha certa só cria o vínculo", async () => {
    const c = await makeClinic();
    await rejectsWith(
      auth.registerPatient({ email: a.ana.user.email!, senha: "senha-errada", clinicSlug: c.clinic.slug, consent: true }),
      409,
    );
    const session = await auth.registerPatient({
      email: a.ana.user.email!,
      senha: "senha-da-ana",
      clinicSlug: c.clinic.slug,
      consent: true,
      phone: "31933330000",
    });
    assert.ok("token" in session);
    assert.equal(session.user.clinicId, c.clinic.id, "entra direto na clínica do link");
    assert.equal(session.user.memberships.length, 3);
    const chart = await prisma().patientChart.findFirstOrThrow({
      where: { clinicId: c.clinic.id, patientProfileId: a.ana.profile.id },
    });
    assert.equal(chart.phoneMobile, "31933330000");
  });

  test("autocadastro novo exige confirmar o e-mail", async () => {
    const email = `nova-${a.clinic.id}@teste.test`;
    const result = await auth.registerPatient({
      email,
      senha: "senha-forte-1",
      name: "Nova Paciente",
      clinicSlug: a.clinic.slug,
      consent: true,
    });
    assert.ok("verificationRequired" in result);
    await rejectsWith(auth.login({ email, senha: "senha-forte-1" }), 403);
    const session = await auth.verifyEmail({ token: tokenFrom(result.verifyLink) });
    assert.equal(session.user.clinicId, a.clinic.id);
    assert.ok(await auth.login({ email, senha: "senha-forte-1" }));
  });

  test("troca de clínica e renovação mantêm a escolha", async () => {
    const login = await auth.login({ email: a.ana.user.email!, senha: "senha-da-ana", clinicSlug: b.clinic.slug });
    assert.equal(login.user.clinicId, b.clinic.id);
    const switched = await auth.switchClinic(a.ana.user.id, a.clinic.id);
    assert.equal(switched.user.clinicId, a.clinic.id);
    const renewed = await auth.refresh({ refreshToken: login.refreshToken, clinicId: a.clinic.id });
    assert.equal(renewed.user.clinicId, a.clinic.id);
    const outsider = await makeClinic();
    await rejectsWith(auth.switchClinic(a.ana.user.id, outsider.clinic.id), 403);
  });

  test("gestor da plataforma entra em qualquer clínica, sem bloqueio, e fica na auditoria", async () => {
    const gestor = await prisma().user.create({
      data: {
        email: `gestor-${b.clinic.id}@teste.test`,
        name: "Gestor",
        passwordHash: "!",
        emailVerifiedAt: new Date(),
        isPlatformAdmin: true,
      },
    });
    // Clínica com teste vencido: para a equipe estaria bloqueada.
    await prisma().subscription.create({
      data: { clinicId: b.clinic.id, status: "TRIALING", trialEndsAt: new Date(Date.now() - 86_400_000) },
    });
    const inside = await auth.switchClinic(gestor.id, b.clinic.id);
    assert.equal(inside.user.clinicId, b.clinic.id);
    assert.deepEqual(inside.user.roles, ["CLINIC_ADMIN"]);
    assert.equal(inside.user.platformAccess, true);
    assert.equal(inside.user.billing?.blocked, false);
    const log = await prisma().auditLog.findFirst({
      where: { clinicId: b.clinic.id, userId: gestor.id, action: "PLATFORM_ACCESS" },
    });
    assert.ok(log, "acesso registrado na auditoria da clínica");
    const renewed = await auth.me(gestor.id, b.clinic.id);
    assert.equal(renewed.clinicId, b.clinic.id);
  });
});
