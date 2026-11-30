import { Body, Controller, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { IsBoolean, IsIn } from "class-validator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { RemindersService } from "./reminders.service";

class RemindDto {
  @IsIn(["email", "whatsapp"])
  channel!: "email" | "whatsapp";
}

class AnswerDto {
  @IsIn(["confirm", "cancel"])
  action!: "confirm" | "cancel";
}

class ReminderSettingsDto {
  @IsBoolean()
  enabled!: boolean;
}

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class RemindersController {
  constructor(
    private readonly reminders: RemindersService,
    private readonly prisma: PrismaService,
  ) {}

  @Post("appointments/:id/remind")
  @Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
  remind(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: RemindDto) {
    return this.reminders.sendNow(user, id, dto.channel);
  }

  @Get("clinic/reminders")
  @Roles("CLINIC_ADMIN")
  async settings(@CurrentUser() user: AuthUser) {
    const clinic = await this.prisma.clinic.findUniqueOrThrow({
      where: { id: user.clinicId },
      select: { remindersEnabled: true },
    });
    return { enabled: clinic.remindersEnabled };
  }

  @Patch("clinic/reminders")
  @Roles("CLINIC_ADMIN")
  async update(@CurrentUser() user: AuthUser, @Body() dto: ReminderSettingsDto) {
    await this.prisma.clinic.update({
      where: { id: user.clinicId },
      data: { remindersEnabled: dto.enabled },
    });
    await this.prisma.auditLog.create({
      data: {
        clinicId: user.clinicId,
        userId: user.userId,
        action: "UPDATE",
        entity: "Clinic",
        entityId: user.clinicId,
      },
    });
    return { enabled: dto.enabled };
  }
}

/** Página pública do link enviado no lembrete: sem login, só com o token. */
@Controller("public/appointments")
@Throttle({ global: { ttl: 60_000, limit: 20 } })
export class PublicConfirmController {
  constructor(private readonly reminders: RemindersService) {}

  @Get(":token")
  describe(@Param("token") token: string) {
    return this.reminders.describe(token);
  }

  @Post(":token")
  answer(@Param("token") token: string, @Body() dto: AnswerDto) {
    return this.reminders.answer(token, dto.action);
  }
}
