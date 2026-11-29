import { TreatmentPaymentPlan, TreatmentPlanItemStatus } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";

const MAX_PRICE_CENTS = 100_000_00;
const MAX_ITEMS = 40;

/** Linha do orçamento: procedimento + dente/região + valor. */
export class TreatmentPlanItemInputDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  serviceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  tooth?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  region?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  qty?: number;

  @IsOptional()
  @IsInt({ message: "Informe o valor em centavos" })
  @Min(0)
  @Max(MAX_PRICE_CENTS)
  unitCents?: number;
}

export class CreateTreatmentPlanDto {
  @IsString()
  patientProfileId!: string;

  @IsOptional()
  @IsString()
  professionalId?: string;

  @IsOptional()
  @IsEnum(TreatmentPaymentPlan)
  paymentPlan?: TreatmentPaymentPlan;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  insuranceName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_PRICE_CENTS)
  discountCents?: number;

  @IsArray()
  @ArrayMinSize(1, { message: "Inclua pelo menos um procedimento" })
  @ValidateNested({ each: true })
  @Type(() => TreatmentPlanItemInputDto)
  items!: TreatmentPlanItemInputDto[];
}

export class PatchTreatmentPlanDto {
  @IsOptional()
  @IsEnum(TreatmentPaymentPlan)
  paymentPlan?: TreatmentPaymentPlan;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  insuranceName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_PRICE_CENTS)
  discountCents?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: "Inclua pelo menos um procedimento" })
  @ValidateNested({ each: true })
  @Type(() => TreatmentPlanItemInputDto)
  items?: TreatmentPlanItemInputDto[];
}

export class DecideTreatmentPlanDto {
  @IsIn(["APPROVED", "REJECTED"], { message: "Decisão inválida" })
  decision!: "APPROVED" | "REJECTED";

  @ValidateIf((dto: DecideTreatmentPlanDto) => dto.decision === "REJECTED")
  @IsString()
  @MinLength(3, { message: "Informe o motivo da recusa" })
  @MaxLength(500)
  note?: string;
}

export class PatchTreatmentPlanItemDto {
  @IsEnum(TreatmentPlanItemStatus, { message: "Situação do item inválida" })
  status!: TreatmentPlanItemStatus;
}

export { MAX_ITEMS };
