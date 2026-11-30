import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { AllowUnpaid } from "../billing/allow-unpaid.decorator";
import { AuthService } from "./auth.service";
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterPatientDto,
  ResetPasswordDto,
  SwitchClinicDto,
  TokenDto,
} from "./dto/auth.dto";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";

/** Limite mais curto nas rotas que aceitam senha ou disparam e-mail. */
const STRICT = { global: { ttl: 60_000, limit: 10 } };

@Controller("auth")
@AllowUnpaid()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("login")
  @Throttle(STRICT)
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Post("register-patient")
  @Throttle(STRICT)
  register(@Body() dto: RegisterPatientDto) {
    return this.auth.registerPatient(dto);
  }

  @Post("refresh")
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto);
  }

  @Post("logout")
  logout(@Body() dto: RefreshDto) {
    return this.auth.logout(dto);
  }

  @Post("forgot-password")
  @Throttle({ global: { ttl: 60_000, limit: 5 } })
  forgot(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto);
  }

  @Post("reset-password")
  @Throttle(STRICT)
  reset(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto);
  }

  @Post("verify-email")
  @Throttle(STRICT)
  verifyEmail(@Body() dto: TokenDto) {
    return this.auth.verifyEmail(dto);
  }

  @Post("resend-verification")
  @Throttle({ global: { ttl: 60_000, limit: 5 } })
  resendVerification(@Body() dto: ForgotPasswordDto) {
    return this.auth.resendVerification(dto);
  }

  @Post("switch-clinic")
  @UseGuards(JwtAuthGuard)
  switchClinic(@CurrentUser() user: AuthUser, @Body() dto: SwitchClinicDto) {
    return this.auth.switchClinic(user.userId, dto.clinicId);
  }

  @Post("change-password")
  @UseGuards(JwtAuthGuard)
  @Throttle(STRICT)
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user.userId, dto);
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    // Mantém a clínica ativa da sessão (cabeçalho x-clinic-id / token).
    return this.auth.me(user.userId, user.clinicId);
  }
}
