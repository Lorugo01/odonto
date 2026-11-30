import { Body, Controller, Get, Headers, HttpCode, Param, Post, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { BillingCycle } from "@prisma/client";
import { IsEmail, IsEnum, IsOptional, IsString, MaxLength } from "class-validator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import { AllowUnpaid } from "./allow-unpaid.decorator";
import { BillingService } from "./billing.service";
import { SignupDto, SignupService } from "./signup.service";

class SubscribeDto {
  @IsString()
  @MaxLength(40)
  planCode!: string;

  @IsEnum(BillingCycle)
  cycle!: BillingCycle;

  @IsString()
  @MaxLength(20)
  document!: string;

  @IsOptional()
  @IsEmail({}, { message: "E-mail de cobrança inválido" })
  email?: string;
}

/** Assinatura da clínica: só o administrador. Liberado mesmo com acesso bloqueado. */
@Controller("billing")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("CLINIC_ADMIN")
@AllowUnpaid()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  summary(@CurrentUser() user: AuthUser) {
    return this.billing.summary(user);
  }

  @Post("subscribe")
  subscribe(@CurrentUser() user: AuthUser, @Body() dto: SubscribeDto) {
    return this.billing.subscribe(user, dto);
  }

  @Post("cancel")
  cancel(@CurrentUser() user: AuthUser) {
    return this.billing.cancel(user);
  }

  @Post("simulate/:paymentId")
  simulate(@CurrentUser() user: AuthUser, @Param("paymentId") paymentId: string) {
    return this.billing.simulatePayment(user, paymentId);
  }
}

/** Rotas públicas do site: planos, cadastro com teste grátis e webhook do Asaas. */
@Controller("public")
export class PublicBillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly signups: SignupService,
  ) {}

  @Get("plans")
  plans() {
    return this.billing.plans();
  }

  @Post("signup")
  @Throttle({ global: { ttl: 60_000, limit: 5 } })
  signup(@Body() dto: SignupDto) {
    return this.signups.signup(dto);
  }

  @Post("asaas/webhook")
  @HttpCode(200)
  @Throttle({ global: { ttl: 60_000, limit: 600 } })
  webhook(@Headers("asaas-access-token") token: string | undefined, @Body() body: Record<string, unknown>) {
    return this.billing.webhook(token, body);
  }
}
