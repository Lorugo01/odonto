import { readFileSync } from "fs";
import { join } from "path";
import { randomBytes } from "crypto";
import { PrismaClient, UserClinicRoleType } from "@prisma/client";
import { AuthUser } from "../src/common/decorators/current-user.decorator";
import { PrismaService } from "../src/prisma/prisma.service";

/** Banco de teste: TEST_DATABASE_URL ou o DATABASE_URL do .env com o nome trocado para *_test. */
export function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  let url = process.env.DATABASE_URL;
  if (!url) {
    const env = readFileSync(join(__dirname, "..", ".env"), "utf8");
    const line = env.split(/\r?\n/).find((l) => l.startsWith("DATABASE_URL="));
    url = line?.slice("DATABASE_URL=".length).trim().replace(/^['"]|['"]$/g, "");
  }
  if (!url) throw new Error("Defina DATABASE_URL ou TEST_DATABASE_URL");
  const parsed = new URL(url);
  const db = parsed.pathname.slice(1);
  parsed.pathname = `/${db.endsWith("_test") ? db : `${db}_test`}`;
  return parsed.toString();
}

/** Recusa rodar em um banco que não seja de teste (os testes criam e apagam dados). */
export function assertTestDb(url: string) {
  const db = new URL(url).pathname.slice(1);
  if (!db.endsWith("_test")) throw new Error(`Banco "${db}" não parece de teste (precisa terminar em _test)`);
}

let client: PrismaClient | null = null;

export function prisma(): PrismaService {
  if (!client) {
    const url = testDatabaseUrl();
    assertTestDb(url);
    client = new PrismaClient({ datasources: { db: { url } } });
  }
  return client as unknown as PrismaService;
}

export async function disconnect() {
  await client?.$disconnect();
  client = null;
}

function authUser(
  user: { id: string; email: string | null; name: string },
  clinic: { id: string; name: string },
  roles: UserClinicRoleType[],
): AuthUser {
  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: roles[0],
    roles,
    clinicId: clinic.id,
    clinicName: clinic.name,
    isPlatformAdmin: false,
  };
}

/**
 * Clínica isolada para um teste: administrador-dentista, segundo dentista,
 * recepção, dois pacientes e um tratamento de 30 min.
 */
export async function makeClinic() {
  const db = prisma();
  const tag = randomBytes(5).toString("hex");
  const clinic = await db.clinic.create({ data: { name: `Clínica ${tag}`, slug: `t-${tag}` } });

  async function person(name: string, roles: UserClinicRoleType[]) {
    const user = await db.user.create({
      data: { email: `${name.toLowerCase()}-${tag}@teste.test`, name, passwordHash: "!" },
    });
    for (const role of roles) {
      await db.userClinicRole.create({ data: { userId: user.id, clinicId: clinic.id, role } });
    }
    return user;
  }

  const adminUser = await person("Admin", ["CLINIC_ADMIN", "DENTIST"]);
  const dentistUser = await person("Dentista", ["DENTIST"]);
  const receptionUser = await person("Recepcao", ["RECEPTION"]);

  const adminPro = await db.professional.create({ data: { clinicId: clinic.id, userId: adminUser.id, cro: "1" } });
  const dentistPro = await db.professional.create({ data: { clinicId: clinic.id, userId: dentistUser.id, cro: "2" } });
  const service = await db.service.create({
    data: { clinicId: clinic.id, name: "Limpeza", durationMin: 30, priceCents: 20000 },
  });

  async function patient(name: string) {
    const user = await person(name, ["PATIENT"]);
    const profile = await db.patientProfile.create({ data: { userId: user.id, phone: "11987654321" } });
    await db.clinicPatient.create({ data: { clinicId: clinic.id, patientProfileId: profile.id } });
    return { user, profile, auth: authUser(user, clinic, ["PATIENT"]) };
  }

  const ana = await patient("Ana");
  const bia = await patient("Bia");

  return {
    clinic,
    service,
    adminPro,
    dentistPro,
    admin: authUser(adminUser, clinic, ["CLINIC_ADMIN", "DENTIST"]),
    dentist: authUser(dentistUser, clinic, ["DENTIST"]),
    reception: authUser(receptionUser, clinic, ["RECEPTION"]),
    ana,
    bia,
  };
}

/** Daqui a `days` dias, no horário local informado. */
export function future(days: number, hour: number, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d;
}

/** Espera que a promessa falhe com uma exceção HTTP do status informado. */
export async function rejectsWith(promise: Promise<unknown>, status: number, text?: RegExp) {
  try {
    await promise;
  } catch (e) {
    const err = e as { getStatus?: () => number; message: string };
    const got = err.getStatus?.();
    if (got !== status) throw new Error(`Esperava ${status}, veio ${got ?? "erro"}: ${err.message}`);
    if (text && !text.test(err.message)) throw new Error(`Mensagem inesperada: ${err.message}`);
    return;
  }
  throw new Error(`Esperava erro ${status}, mas a operação passou`);
}
