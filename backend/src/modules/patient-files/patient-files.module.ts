import { Module } from "@nestjs/common";
import { PatientFilesController } from "./patient-files.controller";
import { PatientFilesService } from "./patient-files.service";

@Module({
  controllers: [PatientFilesController],
  providers: [PatientFilesService],
})
export class PatientFilesModule {}
