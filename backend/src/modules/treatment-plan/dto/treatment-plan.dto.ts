import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

export const PLAN_STATUSES = ["PLANNED", "APPROVED", "DONE", "CANCELLED"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

export class CreatePlanItemDto {
  @IsOptional()
  @IsString()
  serviceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsOptional()
  @IsInt()
  tooth?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  surfaces?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  priceCents?: number;
}

export class UpdatePlanItemDto {
  @IsOptional()
  @IsIn(PLAN_STATUSES)
  status?: PlanStatus;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsOptional()
  @IsInt()
  tooth?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  surfaces?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  priceCents?: number;
}
