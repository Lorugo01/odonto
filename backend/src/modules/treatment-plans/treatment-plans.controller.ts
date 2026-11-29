import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import { TreatmentPlansService } from "./treatment-plans.service";
import {
  CreateTreatmentPlanDto,
  DecideTreatmentPlanDto,
  PatchTreatmentPlanDto,
  PatchTreatmentPlanItemDto,
} from "./dto/treatment-plans.dto";

@Controller("treatment-plans")
@UseGuards(JwtAuthGuard, RolesGuard)
export class TreatmentPlansController {
  constructor(private readonly plans: TreatmentPlansService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query("patientProfileId") patientProfileId?: string) {
    return this.plans.list(user, patientProfileId);
  }

  @Get(":id")
  get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.plans.get(user, id);
  }

  @Post()
  @Roles("CLINIC_ADMIN", "DENTIST")
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTreatmentPlanDto) {
    return this.plans.create(user, dto);
  }

  @Patch(":id")
  @Roles("CLINIC_ADMIN", "DENTIST")
  patch(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: PatchTreatmentPlanDto) {
    return this.plans.patch(user, id, dto);
  }

  @Post(":id/send")
  @Roles("CLINIC_ADMIN", "DENTIST")
  send(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.plans.send(user, id);
  }

  @Post(":id/decide")
  @Roles("PATIENT")
  decide(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: DecideTreatmentPlanDto) {
    return this.plans.decide(user, id, dto);
  }

  @Post(":id/start")
  @Roles("CLINIC_ADMIN", "DENTIST")
  start(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.plans.start(user, id);
  }

  @Post(":id/complete")
  @Roles("CLINIC_ADMIN", "DENTIST")
  complete(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.plans.complete(user, id);
  }

  @Patch(":id/items/:itemId")
  @Roles("CLINIC_ADMIN", "DENTIST")
  patchItem(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Param("itemId") itemId: string,
    @Body() dto: PatchTreatmentPlanItemDto,
  ) {
    return this.plans.patchItem(user, id, itemId, dto);
  }
}
