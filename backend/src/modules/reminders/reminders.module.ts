import { Module } from "@nestjs/common";
import { PublicConfirmController, RemindersController } from "./reminders.controller";
import { RemindersService } from "./reminders.service";

@Module({
  controllers: [RemindersController, PublicConfirmController],
  providers: [RemindersService],
  exports: [RemindersService],
})
export class RemindersModule {}
