import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export class CreatePatientDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  /** Opcional: sem e-mail o paciente não tem acesso ao app, só a ficha. */
  @IsOptional()
  @IsEmail({}, { message: "E-mail inválido" })
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  cpf?: string;

  @IsOptional()
  @IsString()
  birthDate?: string;

  /** Responsável legal (menores de idade). */
  @IsOptional()
  @IsString()
  @MaxLength(160)
  guardianName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  guardianPhone?: string;
}

export class InvitePatientDto {
  /** Para quem foi cadastrado sem e-mail (ou para corrigir antes do 1º acesso). */
  @IsOptional()
  @IsEmail({}, { message: "E-mail inválido" })
  email?: string;
}

export const PATIENT_STATUSES = ["ACTIVE", "ARCHIVED"] as const;

export class SetPatientStatusDto {
  @IsIn(PATIENT_STATUSES)
  status!: (typeof PATIENT_STATUSES)[number];
}

export class UpdatePatientChartDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  birthDate?: string | null;

  @IsOptional()
  @IsString()
  chartNumber?: string | null;

  @IsOptional()
  @IsString()
  cpf?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  gender?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  occupation?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  guardianName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  guardianPhone?: string | null;

  @IsOptional()
  @IsString()
  maritalStatus?: string | null;

  @IsOptional()
  @IsString()
  phoneHome?: string | null;

  @IsOptional()
  @IsString()
  phoneWork?: string | null;

  @IsOptional()
  @IsString()
  phoneMobile?: string | null;

  @IsOptional()
  @IsString()
  address?: string | null;

  @IsOptional()
  @IsString()
  insurance?: string | null;

  @IsOptional()
  @IsString()
  referredBy?: string | null;

  @IsOptional()
  @IsBoolean()
  allergyAntibiotic?: boolean;

  @IsOptional()
  @IsBoolean()
  allergyAnesthetic?: boolean;

  @IsOptional()
  @IsString()
  allergyDetails?: string | null;

  @IsOptional()
  @IsBoolean()
  medSensitivity?: boolean | null;

  @IsOptional()
  @IsString()
  medSensitivityDetails?: string | null;

  @IsOptional()
  @IsBoolean()
  highBloodPressure?: boolean | null;

  @IsOptional()
  @IsString()
  highBloodPressureDetails?: string | null;

  @IsOptional()
  @IsBoolean()
  takingMedication?: boolean | null;

  @IsOptional()
  @IsString()
  takingMedicationDetails?: string | null;

  @IsOptional()
  @IsBoolean()
  healthProblems?: boolean | null;

  @IsOptional()
  @IsString()
  healthProblemsDetails?: string | null;

  @IsOptional()
  @IsString()
  observations?: string | null;

  @IsOptional()
  @IsObject()
  /** Odontograma no formato `{ version, teeth }` ou legado FDI→status */
  odontogram?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  treatmentPlan?: string | null;

  @IsOptional()
  @IsString()
  planDate?: string | null;
}
