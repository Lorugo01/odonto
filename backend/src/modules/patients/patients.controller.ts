import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { PatientsService } from "./patients.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import { CreatePatientDto, InvitePatientDto, SetPatientStatusDto, UpdatePatientChartDto } from "./dto/patients.dto";

@Controller("patients")
@UseGuards(JwtAuthGuard, RolesGuard)
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  list(@CurrentUser() user: AuthUser, @Query("status") status?: string) {
    return this.patients.list(user, status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE");
  }

  /** LGPD: o próprio paciente baixa os dados que a clínica guarda sobre ele. */
  @Get("me/export")
  @Roles("PATIENT")
  exportMine(@CurrentUser() user: AuthUser) {
    return this.patients.exportData(user, null);
  }

  /** LGPD: atendimento a pedido de acesso feito à clínica. */
  @Get(":id/export")
  @Roles("CLINIC_ADMIN")
  exportPatient(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.patients.exportData(user, id);
  }

  @Get(":id")
  get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.patients.get(user, id);
  }

  @Get(":id/odontogram-history")
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  odontogramHistory(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.patients.odontogramHistory(user, id);
  }

  @Patch(":id/chart")
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  updateChart(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: UpdatePatientChartDto,
  ) {
    return this.patients.updateChart(user, id, dto);
  }

  /** Arquiva ou reativa o paciente na clínica, sem apagar o prontuário. */
  @Patch(":id/status")
  @Roles("CLINIC_ADMIN", "RECEPTION")
  setStatus(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: SetPatientStatusDto,
  ) {
    return this.patients.setStatus(user, id, dto.status);
  }

  /** Convite de acesso ao app (e-mail para criar a senha). */
  @Post(":id/invite")
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  invite(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: InvitePatientDto) {
    return this.patients.invite(user, id, dto);
  }

  @Post()
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePatientDto) {
    return this.patients.create(user, dto);
  }
}
