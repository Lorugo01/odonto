import { ClinicStatus } from "@prisma/client";
import { IsEmail, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";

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
}

export class AddAdminDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEmail({}, { message: "E-mail inválido" })
  email!: string;
}
