import {
  CallHandler,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { ALLOW_UNPAID } from "./allow-unpaid.decorator";

/**
 * Clínica com teste vencido ou assinatura em atraso (além da tolerância):
 * a API responde 402 em tudo, menos nas rotas de assinatura e de sessão.
 * Os dados ficam guardados; ao pagar, o acesso volta na hora.
 */
@Injectable()
export class BillingInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const user = context.switchToHttp().getRequest().user as (AuthUser & { billingBlocked?: boolean }) | undefined;
    if (user?.billingBlocked && !user.isPlatformAdmin) {
      const allowed = this.reflector.getAllAndOverride<boolean>(ALLOW_UNPAID, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (!allowed) {
        throw new HttpException(
          {
            statusCode: HttpStatus.PAYMENT_REQUIRED,
            code: "BILLING_REQUIRED",
            message: user.roles.includes("CLINIC_ADMIN")
              ? "O acesso da clínica está pausado. Escolha um plano em Assinatura para continuar."
              : "O acesso da clínica está pausado. Fale com o administrador da clínica.",
          },
          HttpStatus.PAYMENT_REQUIRED,
        );
      }
    }
    return next.handle();
  }
}
