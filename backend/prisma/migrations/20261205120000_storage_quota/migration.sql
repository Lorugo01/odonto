-- Espaço para arquivos dos pacientes: cota por plano e ajuste por clínica.
ALTER TABLE "Clinic" ADD COLUMN "storageLimitMb" INTEGER;
ALTER TABLE "Plan" ADD COLUMN "storageMb" INTEGER;

UPDATE "Plan" SET "storageMb" = 5120 WHERE code = 'essencial';
UPDATE "Plan" SET "storageMb" = 20480 WHERE code = 'clinica';
UPDATE "Plan" SET "storageMb" = 51200 WHERE code = 'ilimitado';
