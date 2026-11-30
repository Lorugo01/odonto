import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import { CreateScheduleBlockDto, ScheduleBlocksService } from "./schedule-blocks.service";

@Controller("schedule-blocks")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("CLINIC_ADMIN", "DENTIST", "RECEPTION")
export class ScheduleBlocksController {
  constructor(private readonly blocks: ScheduleBlocksService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query("from") from: string, @Query("to") to: string) {
    return this.blocks.list(user, from, to);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateScheduleBlockDto) {
    return this.blocks.create(user, dto);
  }

  @Delete(":id")
  remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.blocks.remove(user, id);
  }
}
