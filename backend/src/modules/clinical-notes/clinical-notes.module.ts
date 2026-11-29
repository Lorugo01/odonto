import { Module } from "@nestjs/common";
import { ClinicalNotesController } from "./clinical-notes.controller";
import { ClinicalNotesService } from "./clinical-notes.service";
import { TreatmentPlansModule } from "../treatment-plans/treatment-plans.module";

@Module({
  imports: [TreatmentPlansModule],
  controllers: [ClinicalNotesController],
  providers: [ClinicalNotesService],
})
export class ClinicalNotesModule {}
