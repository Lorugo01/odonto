import { PaymentMethod } from "@prisma/client";
import {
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
} from "class-validator";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CENTS = 1_000_000_00;

/** Lança um valor a receber, à vista ou parcelado. */
export class CreateReceivableDto {
  @IsString()
  patientProfileId!: string;

  @IsOptional()
  @IsString()
  treatmentPlanId?: string;

  @IsString()
  @MinLength(2, { message: "Descreva a cobrança" })
  @MaxLength(120)
  description!: string;

  @IsInt({ message: "Informe o valor em centavos" })
  @Min(1, { message: "Informe um valor maior que zero" })
  @Max(MAX_CENTS)
  totalCents!: number;

  @IsInt()
  @Min(1)
  @Max(24, { message: "No máximo 24 parcelas" })
  installments!: number;

  @Matches(DATE, { message: "Vencimento inválido" })
  firstDueDate!: string;

  /** Recebe a primeira parcela na hora (pagamento à vista ou entrada). */
  @IsOptional()
  @IsEnum(PaymentMethod)
  payFirstWith?: PaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class PayReceivableDto {
  @IsEnum(PaymentMethod, { message: "Escolha a forma de pagamento" })
  method!: PaymentMethod;

  /** Dia do recebimento; padrão hoje. */
  @IsOptional()
  @Matches(DATE, { message: "Data inválida" })
  paidOn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class UpdateReceivableDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_CENTS)
  amountCents?: number;

  @IsOptional()
  @Matches(DATE, { message: "Vencimento inválido" })
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class ListReceivablesDto {
  @IsOptional()
  @IsIn(["PENDING", "PAID", "CANCELLED", "OVERDUE"])
  status?: "PENDING" | "PAID" | "CANCELLED" | "OVERDUE";

  @IsOptional()
  @IsString()
  patientProfileId?: string;

  @IsOptional()
  @Matches(DATE)
  from?: string;

  @IsOptional()
  @Matches(DATE)
  to?: string;
}
