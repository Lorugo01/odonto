import {
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import { PlatformService } from "./platform.service";
import { AddAdminDto, BillingActionDto, CreateClinicDto, UpdateClinicDto, UpdatePlanDto } from "./dto/platform.dto";

/** Só o administrador geral do SaaS (User.isPlatformAdmin). */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest().user as AuthUser | undefined;
    if (!user?.isPlatformAdmin) throw new ForbiddenException("Área restrita à administração da plataforma");
    return true;
  }
}

@Controller("platform")
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get("clinics")
  list() {
    return this.platform.listClinics();
  }

  @Get("clinics/:id")
  get(@Param("id") id: string) {
    return this.platform.getClinic(id);
  }

  @Post("clinics")
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateClinicDto) {
    return this.platform.createClinic(user, dto);
  }

  @Patch("clinics/:id")
  update(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: UpdateClinicDto) {
    return this.platform.updateClinic(user, id, dto);
  }

  @Post("clinics/:id/admins")
  addAdmin(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: AddAdminDto) {
    return this.platform.addAdmin(user, id, dto);
  }

  @Post("clinics/:id/users/:userId/invite")
  resend(@CurrentUser() user: AuthUser, @Param("id") id: string, @Param("userId") userId: string) {
    return this.platform.resendInvite(user, id, userId);
  }

  @Delete("clinics/:id/admins/:userId")
  removeAdmin(@CurrentUser() user: AuthUser, @Param("id") id: string, @Param("userId") userId: string) {
    return this.platform.removeAdmin(user, id, userId);
  }

  @Post("clinics/:id/billing")
  billing(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: BillingActionDto) {
    return this.platform.billingAction(user, id, dto);
  }

  @Get("plans")
  plans() {
    return this.platform.listPlans();
  }

  @Patch("plans/:code")
  updatePlan(@CurrentUser() user: AuthUser, @Param("code") code: string, @Body() dto: UpdatePlanDto) {
    return this.platform.updatePlan(user, code, dto);
  }
}
