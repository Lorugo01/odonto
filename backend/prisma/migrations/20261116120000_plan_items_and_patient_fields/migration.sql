-- Dados cadastrais extras do paciente
ALTER TABLE "PatientChart" ADD COLUMN "cpf" TEXT;
ALTER TABLE "PatientChart" ADD COLUMN "gender" TEXT;
ALTER TABLE "PatientChart" ADD COLUMN "occupation" TEXT;
ALTER TABLE "PatientChart" ADD COLUMN "guardianName" TEXT;
ALTER TABLE "PatientChart" ADD COLUMN "guardianPhone" TEXT;

-- CreateEnum
CREATE TYPE "TreatmentPlanItemStatus" AS ENUM ('PLANNED', 'APPROVED', 'DONE', 'CANCELLED');

-- CreateTable: plano de tratamento / orçamento
CREATE TABLE "TreatmentPlanItem" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientProfileId" TEXT NOT NULL,
    "serviceId" TEXT,
    "description" TEXT NOT NULL,
    "tooth" INTEGER,
    "surfaces" TEXT,
    "priceCents" INTEGER NOT NULL,
    "status" "TreatmentPlanItemStatus" NOT NULL DEFAULT 'PLANNED',
    "createdById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TreatmentPlanItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable: histórico do odontograma
CREATE TABLE "OdontogramSnapshot" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientProfileId" TEXT NOT NULL,
    "authorUserId" TEXT,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OdontogramSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TreatmentPlanItem_clinicId_patientProfileId_idx" ON "TreatmentPlanItem"("clinicId", "patientProfileId");
CREATE INDEX "TreatmentPlanItem_clinicId_status_doneAt_idx" ON "TreatmentPlanItem"("clinicId", "status", "doneAt");
CREATE INDEX "OdontogramSnapshot_clinicId_patientProfileId_createdAt_idx" ON "OdontogramSnapshot"("clinicId", "patientProfileId", "createdAt");

-- AddForeignKey
ALTER TABLE "TreatmentPlanItem" ADD CONSTRAINT "TreatmentPlanItem_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreatmentPlanItem" ADD CONSTRAINT "TreatmentPlanItem_patientProfileId_fkey" FOREIGN KEY ("patientProfileId") REFERENCES "PatientProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreatmentPlanItem" ADD CONSTRAINT "TreatmentPlanItem_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TreatmentPlanItem" ADD CONSTRAINT "TreatmentPlanItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OdontogramSnapshot" ADD CONSTRAINT "OdontogramSnapshot_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OdontogramSnapshot" ADD CONSTRAINT "OdontogramSnapshot_patientProfileId_fkey" FOREIGN KEY ("patientProfileId") REFERENCES "PatientProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OdontogramSnapshot" ADD CONSTRAINT "OdontogramSnapshot_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
