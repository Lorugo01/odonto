-- Documentos: cidade no timbre, compartilhamento com o paciente, anulação,
-- correção, código de verificação e modelos de receita.
-- AlterTable
ALTER TABLE "Clinic" ADD COLUMN     "city" TEXT;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "replacesId" TEXT,
ADD COLUMN     "sharedWithPatient" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "verifyCode" TEXT,
ADD COLUMN     "voidReason" TEXT,
ADD COLUMN     "voidedAt" TIMESTAMP(3),
ADD COLUMN     "voidedByUserId" TEXT;

-- CreateTable
CREATE TABLE "PrescriptionTemplate" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "authorUserId" TEXT,
    "name" TEXT NOT NULL,
    "medications" JSONB NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrescriptionTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PrescriptionTemplate_clinicId_idx" ON "PrescriptionTemplate"("clinicId");

-- CreateIndex
CREATE UNIQUE INDEX "Document_verifyCode_key" ON "Document"("verifyCode");

-- CreateIndex
CREATE INDEX "Document_replacesId_idx" ON "Document"("replacesId");

-- AddForeignKey
ALTER TABLE "PrescriptionTemplate" ADD CONSTRAINT "PrescriptionTemplate_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionTemplate" ADD CONSTRAINT "PrescriptionTemplate_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Anotações e termos são internos: deixam de aparecer no app do paciente.
UPDATE "Document" SET "sharedWithPatient" = false WHERE type = 'ANOTACAO';
