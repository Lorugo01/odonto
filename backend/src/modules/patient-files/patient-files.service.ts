import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PatientFileCategory, Prisma } from "@prisma/client";
import { randomBytes } from "crypto";
import { createReadStream } from "fs";
import { mkdir, writeFile } from "fs/promises";
import { join, resolve } from "path";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthUser } from "../../common/decorators/current-user.decorator";
import { can, isPatientOnly } from "../../common/utils/permissions.util";
import { assertStorageFor, storageQuota } from "../billing/billing.rules";

export const MAX_FILE_BYTES = 15 * 1024 * 1024;

/** Raio-X, fotos e exames são dados clínicos: só administrador e dentista. */
export const CLINICAL_CATEGORIES: PatientFileCategory[] = ["XRAY", "PHOTO", "EXAM"];

export type UploadedFile = { buffer: Buffer; originalname: string; size: number };

/**
 * Tipo real pelo conteúdo (não pelo nome nem pelo que o navegador declarou):
 * evita que um HTML ou script disfarçado de imagem seja servido.
 */
export function detectMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  if (buf.toString("ascii", 0, 5) === "%PDF-") return "application/pdf";
  return null;
}

const include = { uploadedBy: { select: { name: true } } } as const;
type Row = Prisma.PatientFileGetPayload<{ include: typeof include }>;

@Injectable()
export class PatientFilesService {
  private readonly root: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.root = resolve(config.get<string>("UPLOAD_DIR") ?? "uploads");
  }

  async list(user: AuthUser, patientProfileId: string) {
    await this.assertPatient(user, patientProfileId);
    const where: Prisma.PatientFileWhereInput = {
      clinicId: user.clinicId,
      patientProfileId,
      deletedAt: null,
    };
    if (!can(user, "CLINIC_ADMIN", "DENTIST")) where.category = { notIn: CLINICAL_CATEGORIES };
    const rows = await this.prisma.patientFile.findMany({
      where,
      include,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(map);
  }

  storage(user: AuthUser) {
    return storageQuota(this.prisma, user.clinicId);
  }

  /** Arquivos que a clínica liberou para o próprio paciente. */
  async mine(user: AuthUser) {
    const profile = await this.prisma.patientProfile.findUnique({ where: { userId: user.userId } });
    if (!profile) return [];
    const rows = await this.prisma.patientFile.findMany({
      where: {
        clinicId: user.clinicId,
        patientProfileId: profile.id,
        deletedAt: null,
        sharedWithPatient: true,
      },
      include,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(map);
  }

  async upload(
    user: AuthUser,
    file: UploadedFile | undefined,
    body: { patientProfileId: string; category: PatientFileCategory; title?: string; sharedWithPatient?: string },
  ) {
    if (!file) throw new BadRequestException("Escolha um arquivo");
    if (file.size > MAX_FILE_BYTES) throw new BadRequestException("Arquivo maior que 15 MB");
    this.assertCategory(user, body.category);
    await this.assertPatient(user, body.patientProfileId);

    const mimeType = detectMime(file.buffer);
    if (!mimeType) throw new BadRequestException("Envie uma imagem (JPG, PNG, WEBP) ou um PDF");
    await assertStorageFor(this.prisma, user.clinicId, file.size);

    const storageKey = `${user.clinicId}/${randomBytes(16).toString("hex")}`;
    const path = this.pathOf(storageKey);
    await mkdir(join(this.root, user.clinicId), { recursive: true });
    await writeFile(path, file.buffer, { flag: "wx" });

    const originalName = safeName(file.originalname);
    const created = await this.prisma.patientFile.create({
      data: {
        clinicId: user.clinicId,
        patientProfileId: body.patientProfileId,
        uploadedByUserId: user.userId,
        category: body.category,
        title: body.title?.trim() || originalName.replace(/\.[^.]+$/, ""),
        originalName,
        mimeType,
        sizeBytes: file.size,
        storageKey,
        sharedWithPatient: body.sharedWithPatient === "true",
      },
      include,
    });
    await this.audit(user, "UPLOAD", created.id);
    return map(created);
  }

  async update(
    user: AuthUser,
    id: string,
    dto: { title?: string; category?: PatientFileCategory; sharedWithPatient?: boolean },
  ) {
    const row = await this.findForStaff(user, id);
    if (dto.category) this.assertCategory(user, dto.category);
    const updated = await this.prisma.patientFile.update({
      where: { id: row.id },
      data: {
        title: dto.title?.trim() || undefined,
        category: dto.category,
        sharedWithPatient: dto.sharedWithPatient,
      },
      include,
    });
    await this.audit(user, "UPDATE", id);
    return map(updated);
  }

  /**
   * Tira o arquivo da ficha. O conteúdo continua guardado no disco: o
   * prontuário (e seus anexos) tem guarda obrigatória de 20 anos.
   */
  async remove(user: AuthUser, id: string) {
    const row = await this.findForStaff(user, id);
    if (!can(user, "CLINIC_ADMIN", "DENTIST") && row.uploadedByUserId !== user.userId) {
      throw new ForbiddenException("Só quem enviou ou o corpo clínico pode remover");
    }
    await this.prisma.patientFile.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit(user, "DELETE", id);
    return { ok: true };
  }

  /** Abre o arquivo para quem pode vê-lo. */
  async open(user: AuthUser, id: string) {
    const row = await this.prisma.patientFile.findFirst({
      where: { id, clinicId: user.clinicId, deletedAt: null },
    });
    if (!row) throw new NotFoundException("Arquivo não encontrado");
    if (isPatientOnly(user)) {
      const profile = await this.prisma.patientProfile.findUnique({ where: { userId: user.userId } });
      if (!profile || profile.id !== row.patientProfileId || !row.sharedWithPatient) {
        throw new NotFoundException("Arquivo não encontrado");
      }
    } else if (CLINICAL_CATEGORIES.includes(row.category) && !can(user, "CLINIC_ADMIN", "DENTIST")) {
      throw new ForbiddenException("Arquivo clínico restrito ao corpo clínico");
    }
    return { row, stream: createReadStream(this.pathOf(row.storageKey)) };
  }

  private pathOf(storageKey: string) {
    if (!/^[\w-]+\/[a-f0-9]{32}$/.test(storageKey)) throw new BadRequestException("Arquivo inválido");
    return join(this.root, storageKey);
  }

  private assertCategory(user: AuthUser, category: PatientFileCategory) {
    if (CLINICAL_CATEGORIES.includes(category) && !can(user, "CLINIC_ADMIN", "DENTIST")) {
      throw new ForbiddenException("Raio-X, fotos e exames são enviados pelo corpo clínico");
    }
  }

  private async findForStaff(user: AuthUser, id: string) {
    const row = await this.prisma.patientFile.findFirst({
      where: { id, clinicId: user.clinicId, deletedAt: null },
    });
    if (!row) throw new NotFoundException("Arquivo não encontrado");
    if (CLINICAL_CATEGORIES.includes(row.category) && !can(user, "CLINIC_ADMIN", "DENTIST")) {
      throw new ForbiddenException("Arquivo clínico restrito ao corpo clínico");
    }
    return row;
  }

  private async assertPatient(user: AuthUser, patientProfileId: string) {
    const link = await this.prisma.clinicPatient.findUnique({
      where: { clinicId_patientProfileId: { clinicId: user.clinicId, patientProfileId } },
    });
    if (!link || link.deletedAt) throw new NotFoundException("Paciente não encontrado");
  }

  private audit(user: AuthUser, action: string, entityId: string) {
    return this.prisma.auditLog.create({
      data: { clinicId: user.clinicId, userId: user.userId, action, entity: "PatientFile", entityId },
    });
  }
}

function safeName(name: string) {
  // Multer entrega o nome em latin1; converte para UTF-8 e limpa caracteres de controle.
  const utf8 = Buffer.from(name ?? "arquivo", "latin1").toString("utf8");
  return utf8.replace(/[\u0000-\u001f\\/:*?"<>|]/g, "_").slice(0, 120) || "arquivo";
}

function map(r: Row) {
  return {
    id: r.id,
    patientProfileId: r.patientProfileId,
    category: r.category,
    title: r.title,
    originalName: r.originalName,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    sharedWithPatient: r.sharedWithPatient,
    uploadedBy: r.uploadedBy?.name ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}
