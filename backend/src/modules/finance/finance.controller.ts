import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import { FinanceService } from "./finance.service";
import {
  CreateReceivableDto,
  ListReceivablesDto,
  PayReceivableDto,
  UpdateReceivableDto,
} from "./dto/finance.dto";

/** Financeiro da clínica: administração e recepção. */
@Controller("finance")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("CLINIC_ADMIN", "RECEPTION")
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get("cash")
  cash(@CurrentUser() user: AuthUser, @Query("date") date?: string) {
    return this.finance.cash(user, date);
  }

  @Get("receivables")
  list(@CurrentUser() user: AuthUser, @Query() q: ListReceivablesDto) {
    return this.finance.list(user, q);
  }

  @Get("patients/:id")
  patient(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.finance.patientSummary(user, id);
  }

  @Post("receivables")
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReceivableDto) {
    return this.finance.create(user, dto);
  }

  @Patch("receivables/:id")
  update(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: UpdateReceivableDto) {
    return this.finance.update(user, id, dto);
  }

  @Post("receivables/:id/pay")
  pay(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: PayReceivableDto) {
    return this.finance.pay(user, id, dto);
  }

  @Post("receivables/:id/reopen")
  reopen(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.finance.reopen(user, id);
  }

  @Post("receivables/:id/cancel")
  cancel(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.finance.cancel(user, id);
  }
}
