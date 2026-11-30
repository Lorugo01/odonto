import { Prisma } from "@prisma/client";

/**
 * Nome, nascimento e celular são de cada clínica (ficha). O paciente atendido
 * em duas clínicas pode estar cadastrado de forma diferente em cada uma, e uma
 * clínica não vê o que a outra digitou.
 *
 * Os campos globais (User.name, PatientProfile.phone/birthDate) são da conta:
 * o que o próprio paciente informou ao se cadastrar. Só servem de reserva para
 * ficha antiga ou ainda não preenchida (sem nome).
 */
export function chartIdentityInclude(clinicId: string) {
  return {
    where: { clinicId },
    select: { name: true, birthDate: true, phoneMobile: true },
    take: 1,
  } satisfies Prisma.PatientProfile$chartsArgs;
}

type ChartIdentity = { name: string | null; birthDate: Date | null; phoneMobile: string | null };

export type IdentitySource = {
  phone?: string | null;
  birthDate?: Date | null;
  user: { name: string };
  charts?: ChartIdentity[];
};

export type PatientIdentity = { name: string; birthDate: Date | null; phone: string | null };

export function patientIdentity(p: IdentitySource): PatientIdentity {
  const chart = p.charts?.[0];
  if (chart?.name) {
    return { name: chart.name, birthDate: chart.birthDate, phone: chart.phoneMobile };
  }
  return {
    name: p.user.name,
    birthDate: chart?.birthDate ?? p.birthDate ?? null,
    phone: chart?.phoneMobile ?? p.phone ?? null,
  };
}

/** Versão para quem só precisa do nome exibido. */
export function patientName(p: IdentitySource) {
  return patientIdentity(p).name;
}

/** Dados que a clínica digitou ao vincular o paciente. */
export type LocalPatientData = {
  name: string;
  phone?: string | null;
  birthDate?: Date | null;
  cpf?: string | null;
  guardianName?: string | null;
  guardianPhone?: string | null;
};

/**
 * Vincula a conta à clínica (papel PATIENT, vínculo e ficha). A ficha nasce só
 * com o que esta clínica informou; ficha que já existia só ganha o que faltava.
 */
export async function linkPatientToClinic(
  tx: Prisma.TransactionClient,
  userId: string,
  clinicId: string,
  data: LocalPatientData,
) {
  const profile = await tx.patientProfile.upsert({
    where: { userId },
    create: { userId, phone: data.phone ?? null, birthDate: data.birthDate ?? null },
    update: {},
  });
  await tx.userClinicRole.upsert({
    where: { userId_clinicId_role: { userId, clinicId, role: "PATIENT" } },
    create: { userId, clinicId, role: "PATIENT" },
    update: {},
  });
  await tx.clinicPatient.upsert({
    where: { clinicId_patientProfileId: { clinicId, patientProfileId: profile.id } },
    create: { clinicId, patientProfileId: profile.id },
    update: { deletedAt: null, status: "ACTIVE" },
  });
  const chart = await tx.patientChart.findUnique({
    where: { clinicId_patientProfileId: { clinicId, patientProfileId: profile.id } },
  });
  if (!chart) {
    await tx.patientChart.create({
      data: {
        clinicId,
        patientProfileId: profile.id,
        name: data.name,
        birthDate: data.birthDate ?? null,
        phoneMobile: data.phone ?? null,
        cpf: data.cpf ?? null,
        guardianName: data.guardianName ?? null,
        guardianPhone: data.guardianPhone ?? null,
      },
    });
  } else {
    await tx.patientChart.update({
      where: { id: chart.id },
      data: {
        name: chart.name ?? data.name,
        birthDate: chart.birthDate ?? data.birthDate ?? null,
        phoneMobile: chart.phoneMobile ?? data.phone ?? null,
        cpf: chart.cpf ?? data.cpf ?? null,
        guardianName: chart.guardianName ?? data.guardianName ?? null,
        guardianPhone: chart.guardianPhone ?? data.guardianPhone ?? null,
      },
    });
  }
  return profile;
}

/**
 * Para consultas com include fixo (sem saber a clínica de antemão): traz as
 * fichas de todas as clínicas só com os campos de identidade, e `identityAt`
 * escolhe a da clínica certa.
 */
export const identityCharts = {
  select: { clinicId: true, name: true, birthDate: true, phoneMobile: true },
} as const;

export function identityAt(
  p: Omit<IdentitySource, "charts"> & { charts?: Array<ChartIdentity & { clinicId: string }> },
  clinicId: string,
): PatientIdentity {
  return patientIdentity({ ...p, charts: p.charts?.filter((c) => c.clinicId === clinicId) });
}
