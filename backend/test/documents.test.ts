import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { UserClinicRoleType } from "@prisma/client";
import { DocumentsService } from "../src/modules/documents/documents.service";
import { AuthUser } from "../src/common/decorators/current-user.decorator";
import { disconnect, makeClinic, prisma, rejectsWith } from "./helpers";

const receita = (name: string) => ({
  medications: [{ name, quantity: "21 cápsulas", instructions: "1 a cada 8 horas por 7 dias", route: "INTERNO" }],
});

describe("documentos", () => {
  let c: Awaited<ReturnType<typeof makeClinic>>;
  let docs: DocumentsService;
  /** Administrador que não é dentista (sem CRO). */
  let manager: AuthUser;

  before(async () => {
    c = await makeClinic();
    docs = new DocumentsService(prisma());
    const db = prisma();
    const user = await db.user.create({
      data: { email: `gestor-${c.clinic.id}@teste.test`, name: "Gestor", passwordHash: "!" },
    });
    await db.userClinicRole.create({ data: { userId: user.id, clinicId: c.clinic.id, role: "CLINIC_ADMIN" } });
    manager = {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: "CLINIC_ADMIN",
      roles: ["CLINIC_ADMIN"] as UserClinicRoleType[],
      clinicId: c.clinic.id,
      clinicName: c.clinic.name,
      isPlatformAdmin: false,
    };
  });
  after(disconnect);

  test("receita e atestado exigem dentista com CRO", async () => {
    await rejectsWith(
      docs.issue(manager, { patientProfileId: c.ana.profile.id, type: "RECEITA", fields: receita("Dipirona 500 mg") }),
      403,
      /CRO/,
    );
    const types = await docs.types(manager);
    assert.equal(types.find((t) => t.code === "RECEITA")?.allowed, false);
    assert.equal(types.find((t) => t.code === "DECLARACAO")?.allowed, true);
  });

  test("declaração da recepção não assina como dentista", async () => {
    const doc = await docs.issue(c.reception, {
      patientProfileId: c.ana.profile.id,
      type: "DECLARACAO",
      fields: { date: "2030-01-10", startTime: "14:00", endTime: "15:00" },
    });
    assert.match(doc.letterhead.authorTitle ?? "", /^Recepção/);
    assert.equal(doc.patientSignature, false);
    assert.match(doc.title, /^Declaração de comparecimento — /);
    assert.match(doc.verifyCode ?? "", /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });

  test("antibiótico: 2 vias e exige endereço da clínica", async () => {
    await rejectsWith(
      docs.issue(c.dentist, { patientProfileId: c.ana.profile.id, type: "RECEITA", fields: receita("Amoxicilina 500 mg") }),
      400,
      /endereço/,
    );
    await prisma().clinic.update({ where: { id: c.clinic.id }, data: { address: "Rua A, 1 — Centro", city: "Campinas" } });
    const doc = await docs.issue(c.dentist, {
      patientProfileId: c.ana.profile.id,
      type: "RECEITA",
      fields: {
        medications: [
          ...receita("Amoxicilina 500 mg").medications,
          { name: "Clorexidina 0,12%", instructions: "Bochecho 2x ao dia", route: "EXTERNO" },
        ],
      },
    });
    assert.equal(doc.copies, 2);
    assert.equal(doc.controlled, true);
    assert.match(doc.content ?? "", /USO INTERNO[\s\S]*USO EXTERNO/);
    assert.equal(doc.letterhead.city, "Campinas");
    assert.equal(doc.title, "Receita — Amoxicilina 500 mg +1");
  });

  test("CID só com autorização do paciente", async () => {
    await rejectsWith(
      docs.issue(c.dentist, {
        patientProfileId: c.ana.profile.id,
        type: "ATESTADO",
        fields: { days: 2, startDate: "2030-01-10", cid: "K08.1" },
      }),
      400,
      /autorização/,
    );
    const horario = await docs.issue(c.dentist, {
      patientProfileId: c.ana.profile.id,
      type: "ATESTADO",
      fields: { mode: "HORARIO", date: "2030-01-10", startTime: "09:00", endTime: "11:00" },
    });
    assert.match(horario.content ?? "", /das 09:00 às 11:00/);
  });

  test("paciente não vê termo interno nem documento anulado", async () => {
    const termo = await docs.issue(c.reception, {
      patientProfileId: c.ana.profile.id,
      type: "ANOTACAO",
      fields: { title: "Termo interno", body: "Uso da equipe." },
    });
    assert.equal(termo.shared, false);
    assert.equal(termo.patientSignature, true);
    const mine = await docs.list(c.ana.auth);
    assert.ok(!mine.some((d) => d.id === termo.id));
    await rejectsWith(docs.get(c.ana.auth, termo.id), 403);
  });

  test("corrigir anula o original e a verificação pública mostra a situação", async () => {
    const original = await docs.issue(c.dentist, {
      patientProfileId: c.ana.profile.id,
      type: "ENCAMINHAMENTO",
      fields: { specialty: "Endodontia", reason: "Dor espontânea no 36" },
    });
    // Outro dentista não anula documento que não emitiu.
    await rejectsWith(docs.void(c.reception, original.id, "Teste de permissão"), 403);

    const fixed = await docs.issue(c.dentist, {
      patientProfileId: c.ana.profile.id,
      type: "ENCAMINHAMENTO",
      fields: { specialty: "Periodontia", reason: "Bolsa periodontal" },
      replacesId: original.id,
    });
    assert.equal(fixed.replacesId, original.id);

    const old = await docs.get(c.dentist, original.id);
    assert.ok(old.voided);
    assert.equal(old.replacedBy?.id, fixed.id);
    await rejectsWith(docs.void(c.dentist, original.id, "De novo"), 400);

    const check = await docs.verify(original.verifyCode!.replace("-", "").toLowerCase());
    assert.equal(check.valid, false);
    assert.equal(check.patientInitials, "A.");
    assert.equal((await docs.verify(fixed.verifyCode!)).valid, true);

    const mine = await docs.list(c.ana.auth);
    assert.ok(mine.some((d) => d.id === fixed.id));
    assert.ok(!mine.some((d) => d.id === original.id));
  });

  test("outra clínica não emite para o paciente", async () => {
    const other = await makeClinic();
    await rejectsWith(
      docs.issue(other.reception, {
        patientProfileId: c.ana.profile.id,
        type: "DECLARACAO",
        fields: { date: "2030-01-10" },
      }),
      404,
    );
  });
});
