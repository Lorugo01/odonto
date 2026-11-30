import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";
import { DOCUMENT_TYPE_CODES, DocumentTypeCode } from "../documents.templates";

/** Cadastro manual (anotação avulsa / link externo). */
export class CreateDocumentDto {
  @IsString()
  patientProfileId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(150)
  title!: string;

  @IsString()
  @MaxLength(50)
  type!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  url?: string;
}

/** Emissão (ou prévia) a partir de um modelo. */
export class IssueDocumentDto {
  @IsString()
  patientProfileId!: string;

  @IsIn(DOCUMENT_TYPE_CODES, { message: "Tipo de documento inválido" })
  type!: DocumentTypeCode;

  /** Campos específicos do modelo; validados em `documents.templates`. */
  @IsObject()
  fields!: Record<string, unknown>;

  @IsOptional()
  @IsString()
  appointmentId?: string;

  /** Mostrar no app do paciente. Sem valor, segue o padrão do modelo. */
  @IsOptional()
  @IsBoolean()
  shareWithPatient?: boolean;

  /** Documento que esta emissão corrige: é anulado junto. */
  @IsOptional()
  @IsString()
  replacesId?: string;
}

export class VoidDocumentDto {
  @IsString()
  @MinLength(5, { message: "Descreva o motivo da anulação (mínimo 5 caracteres)" })
  @MaxLength(300)
  reason!: string;
}

export class ShareDocumentDto {
  @IsBoolean()
  shared!: boolean;
}

export class ListDocumentsQuery {
  @IsOptional()
  @IsString()
  patientProfileId?: string;

  @IsOptional()
  @IsString()
  type?: string;

  /** AAAA-MM-DD */
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsIn(["valid", "voided", "all"])
  status?: "valid" | "voided" | "all";
}

class TemplateMedicationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  quantity?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  instructions!: string;

  @IsOptional()
  @IsIn(["INTERNO", "EXTERNO"])
  route?: "INTERNO" | "EXTERNO";
}

export class CreatePrescriptionTemplateDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => TemplateMedicationDto)
  medications!: TemplateMedicationDto[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
