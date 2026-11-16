import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import { TreatmentPlanService } from "./treatment-plan.service";
import { CreatePlanItemDto, UpdatePlanItemDto } from "./dto/treatment-plan.dto";

/** Plano de tratamento / orçamento do paciente. */
@Controller("patients/:patientId/plan")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
export class TreatmentPlanController {
  constructor(private readonly plan: TreatmentPlanService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Param("patientId") patientId: string) {
    return this.plan.list(user, patientId);
  }

  @Post()
  @Roles("CLINIC_ADMIN", "DENTIST")
  create(
    @CurrentUser() user: AuthUser,
    @Param("patientId") patientId: string,
    @Body() dto: CreatePlanItemDto,
  ) {
    return this.plan.create(user, patientId, dto);
  }

  @Patch(":itemId")
  update(
    @CurrentUser() user: AuthUser,
    @Param("patientId") patientId: string,
    @Param("itemId") itemId: string,
    @Body() dto: UpdatePlanItemDto,
  ) {
    return this.plan.update(user, patientId, itemId, dto);
  }

  @Delete(":itemId")
  @Roles("CLINIC_ADMIN", "DENTIST")
  remove(
    @CurrentUser() user: AuthUser,
    @Param("patientId") patientId: string,
    @Param("itemId") itemId: string,
  ) {
    return this.plan.remove(user, patientId, itemId);
  }
}
