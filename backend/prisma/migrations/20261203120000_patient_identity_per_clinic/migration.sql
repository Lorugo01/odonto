-- Confirmação de e-mail e convite sem senha fixa
ALTER TYPE "PasswordTokenPurpose" ADD VALUE 'VERIFY_EMAIL';

ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
ALTER COLUMN "email" DROP NOT NULL;

-- Contas que já existiam são consideradas confirmadas
UPDATE "User" SET "emailVerifiedAt" = "createdAt";

-- Nome, nascimento e celular passam a ser de cada clínica (na ficha)
ALTER TABLE "PatientChart" ADD COLUMN "birthDate" TIMESTAMP(3),
ADD COLUMN "name" TEXT;

UPDATE "PatientChart" pc
SET "name" = u."name",
    "birthDate" = pp."birthDate",
    "phoneMobile" = COALESCE(pc."phoneMobile", pp."phone")
FROM "PatientProfile" pp
JOIN "User" u ON u."id" = pp."userId"
WHERE pp."id" = pc."patientProfileId";
