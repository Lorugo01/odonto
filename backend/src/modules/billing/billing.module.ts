import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { AuthModule } from "../auth/auth.module";
import { AsaasClient } from "./asaas.client";
import { BillingController, PublicBillingController } from "./billing.controller";
import { BillingInterceptor } from "./billing.interceptor";
import { BillingService } from "./billing.service";
import { SignupService } from "./signup.service";

@Module({
  imports: [AuthModule],
  controllers: [BillingController, PublicBillingController],
  providers: [
    AsaasClient,
    BillingService,
    SignupService,
    { provide: APP_INTERCEPTOR, useClass: BillingInterceptor },
  ],
  exports: [BillingService],
})
export class BillingModule {}
