import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { DocumentsService } from "./documents.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { AuthUser, CurrentUser } from "../../common/decorators/current-user.decorator";
import {
  CreateDocumentDto,
  CreatePrescriptionTemplateDto,
  IssueDocumentDto,
  ListDocumentsQuery,
  ShareDocumentDto,
  VoidDocumentDto,
} from "./dto/documents.dto";

const STAFF = ["CLINIC_ADMIN", "DENTIST", "RECEPTION"] as const;

@Controller("documents")
@UseGuards(JwtAuthGuard, RolesGuard)
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListDocumentsQuery) {
    return this.documents.list(user, query);
  }

  /** Modelos que o usuário pode emitir (com o motivo quando não pode). */
  @Get("types")
  @Roles(...STAFF)
  types(@CurrentUser() user: AuthUser) {
    return this.documents.types(user);
  }

  @Get("prescription-templates")
  @Roles("CLINIC_ADMIN", "DENTIST")
  prescriptionTemplates(@CurrentUser() user: AuthUser) {
    return this.documents.listPrescriptionTemplates(user);
  }

  @Post("prescription-templates")
  @Roles("CLINIC_ADMIN", "DENTIST")
  createPrescriptionTemplate(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePrescriptionTemplateDto,
  ) {
    return this.documents.createPrescriptionTemplate(user, dto);
  }

  @Delete("prescription-templates/:id")
  @Roles("CLINIC_ADMIN", "DENTIST")
  removePrescriptionTemplate(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.documents.removePrescriptionTemplate(user, id);
  }

  /** Folha renderizada sem gravar, para conferir antes de emitir. */
  @Post("preview")
  @Roles(...STAFF)
  preview(@CurrentUser() user: AuthUser, @Body() dto: IssueDocumentDto) {
    return this.documents.preview(user, dto);
  }

  /** Emissão por modelo. A restrição por tipo e por CRO é aplicada no serviço. */
  @Post("issue")
  @Roles(...STAFF)
  issue(@CurrentUser() user: AuthUser, @Body() dto: IssueDocumentDto) {
    return this.documents.issue(user, dto);
  }

  @Post()
  @Roles(...STAFF)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDocumentDto) {
    return this.documents.create(user, dto);
  }

  @Post(":id/void")
  @Roles(...STAFF)
  void(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: VoidDocumentDto) {
    return this.documents.void(user, id, dto.reason);
  }

  @Patch(":id/share")
  @Roles(...STAFF)
  share(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: ShareDocumentDto) {
    return this.documents.share(user, id, dto.shared);
  }

  /** O paciente só acessa os próprios documentos liberados (validado no serviço). */
  @Get(":id")
  get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.documents.get(user, id);
  }
}

/** Conferência pública da autenticidade pelo código impresso na folha. */
@Controller("public/documents")
export class PublicDocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get("verify/:code")
  @Throttle({ global: { ttl: 60_000, limit: 20 } })
  verify(@Param("code") code: string) {
    return this.documents.verify(code);
  }
}
