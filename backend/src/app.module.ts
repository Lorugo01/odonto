import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { APP_GUARD } from "@nestjs/core";
import { PrismaModule } from "./prisma/prisma.module";
import { MailModule } from "./modules/mail/mail.module";
import { AuthModule } from "./modules/auth/auth.module";
import { AppointmentsModule } from "./modules/appointments/appointments.module";
import { AvailabilityModule } from "./modules/availability/availability.module";
import { PatientsModule } from "./modules/patients/patients.module";
import { ClinicalNotesModule } from "./modules/clinical-notes/clinical-notes.module";
import { DocumentsModule } from "./modules/documents/documents.module";
import { DashboardModule } from "./modules/dashboard/dashboard.module";
import { CatalogModule } from "./modules/catalog/catalog.module";
import { TreatmentsModule } from "./modules/treatments/treatments.module";
import { TreatmentPlansModule } from "./modules/treatment-plans/treatment-plans.module";
import { TeamModule } from "./modules/team/team.module";
import { ClinicModule } from "./modules/clinic/clinic.module";
import { PlatformModule } from "./modules/platform/platform.module";
import { AuditModule } from "./modules/audit/audit.module";
import { FinanceModule } from "./modules/finance/finance.module";
import { ScheduleBlocksModule } from "./modules/schedule-blocks/schedule-blocks.module";
import { RemindersModule } from "./modules/reminders/reminders.module";
import { PatientFilesModule } from "./modules/patient-files/patient-files.module";
import { BillingModule } from "./modules/billing/billing.module";
import { HealthController } from "./common/health.controller";
import { validateEnv } from "./config/env.validation";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ThrottlerModule.forRoot([{ name: "global", ttl: 60000, limit: 200 }]),
    PrismaModule,
    MailModule,
    AuthModule,
    AppointmentsModule,
    AvailabilityModule,
    PatientsModule,
    ClinicalNotesModule,
    DocumentsModule,
    DashboardModule,
    CatalogModule,
    TreatmentsModule,
    TreatmentPlansModule,
    TeamModule,
    ClinicModule,
    PlatformModule,
    AuditModule,
    FinanceModule,
    ScheduleBlocksModule,
    RemindersModule,
    PatientFilesModule,
    BillingModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
