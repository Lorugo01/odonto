import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { PatientFileCategory } from "@prisma/client";
import { IsBoolean, IsEnum, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import type { Response } from "express";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import { MAX_FILE_BYTES, PatientFilesService, UploadedFile as Upload } from "./patient-files.service";

class UploadFileDto {
  @IsString()
  patientProfileId!: string;

  @IsEnum(PatientFileCategory, { message: "Escolha o tipo do arquivo" })
  category!: PatientFileCategory;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  /** Campos de formulário chegam como texto. */
  @IsOptional()
  @IsIn(["true", "false"])
  sharedWithPatient?: string;
}

class UpdateFileDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsEnum(PatientFileCategory)
  category?: PatientFileCategory;

  @IsOptional()
  @IsBoolean()
  sharedWithPatient?: boolean;
}

@Controller("files")
@UseGuards(JwtAuthGuard, RolesGuard)
export class PatientFilesController {
  constructor(private readonly files: PatientFilesService) {}

  @Get()
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  list(@CurrentUser() user: AuthUser, @Query("patientProfileId") patientProfileId: string) {
    return this.files.list(user, patientProfileId);
  }

  /** Espaço usado e limite da clínica (barra na aba Arquivos). */
  @Get("storage")
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  storage(@CurrentUser() user: AuthUser) {
    return this.files.storage(user);
  }

  @Get("mine")
  mine(@CurrentUser() user: AuthUser) {
    return this.files.mine(user);
  }

  @Post()
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }))
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Upload | undefined,
    @Body() dto: UploadFileDto,
  ) {
    return this.files.upload(user, file, dto);
  }

  @Get(":id/content")
  async content(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Query("download") download: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { row, stream } = await this.files.open(user, id);
    const disposition = download === "1" ? "attachment" : "inline";
    res.set({
      "Content-Type": row.mimeType,
      "Content-Length": String(row.sizeBytes),
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(row.originalName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    });
    return new StreamableFile(stream);
  }

  @Patch(":id")
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  update(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: UpdateFileDto) {
    return this.files.update(user, id, dto);
  }

  @Delete(":id")
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.files.remove(user, id);
  }
}
