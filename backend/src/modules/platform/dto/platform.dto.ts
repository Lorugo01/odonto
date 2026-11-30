import { ClinicStatus } from "@prisma/client";
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from "class-validator";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MSG = "Endereço só com letras minúsculas, números e hífen (ex.: clinica-sorriso)";

export class CreateClinicDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsString()
  @Matches(SLUG, { message: SLUG_MSG })
  @MaxLength(60)
  slug!: string;

  @IsOptional() @IsString() @MaxLength(160) legalName?: string;
  @IsOptional() @IsString() @MaxLength(20) cnpj?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsEmail({}, { message: "E-mail da clínica inválido" }) email?: string;

  /** Primeiro administrador: recebe o convite por e-mail para criar a senha. */
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  adminName!: string;

  @IsEmail({}, { message: "E-mail do administrador inválido" })
  adminEmail!: string;
}

export class UpdateClinicDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @IsString() @Matches(SLUG, { message: SLUG_MSG }) @MaxLength(60) slug?: string;
  @IsOptional() @IsString() @MaxLength(160) legalName?: string;
  @IsOptional() @IsString() @MaxLength(20) cnpj?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsEnum(ClinicStatus, { message: "Situação inválida" }) status?: ClinicStatus;
  /** Espaço de arquivos da clínica em MB; null volta a valer o do plano. */
  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsInt() @Min(100) @Max(10_000_000) storageLimitMb?: number | null;
}

export class AddAdminDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEmail({}, { message: "E-mail inválido" })
  email!: string;
}

export class BillingActionDto {
  @IsIn(["extend_trial", "complimentary", "end_complimentary"])
  action!: "extend_trial" | "complimentary" | "end_complimentary";

  @IsOptional() @IsInt() @Min(1) @Max(90) days?: number;
}

export class UpdatePlanDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(40) name?: string;
  @IsOptional() @IsString() @MaxLength(160) description?: string;
  /** null = ilimitado */
  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsInt() @Min(1) @Max(500) maxProfessionals?: number | null;
  /** MB; null = ilimitado */
  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsInt() @Min(100) @Max(10_000_000) storageMb?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) monthlyCents?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100_000_000) yearlyCents?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}
