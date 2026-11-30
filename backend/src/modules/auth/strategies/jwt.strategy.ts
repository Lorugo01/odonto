import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { PrismaService } from "../../../prisma/prisma.service";
import { AuthUser } from "../../../common/decorators/current-user.decorator";
import { PLATFORM_ROLES, primaryRole } from "../../../common/utils/permissions.util";
import { hasAccess } from "../../billing/billing.rules";

type JwtPayload = {
  sub: string;
  clinicId: string;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>("JWT_SECRET"),
      passReqToCallback: true,
    });
  }

  async validate(req: { headers: Record<string, string | string[] | undefined> }, payload: JwtPayload): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        roles: { include: { clinic: { include: { subscription: true } } }, orderBy: { createdAt: "asc" } },
      },
    });
    if (!user) {
      throw new UnauthorizedException("Acesso não autorizado");
    }

    const header = req.headers["x-clinic-id"];
    const requested = Array.isArray(header) ? header[0] : header;
    // Clínica suspensa pela plataforma deixa de dar acesso imediatamente.
    const usable = user.roles.filter((r) => r.clinic.status === "ACTIVE");

    // Gestor da plataforma: entra em qualquer clínica (mesmo sem vínculo) com
    // acesso de administrador e sem bloqueio de assinatura.
    const target = requested || payload.clinicId;
    if (user.isPlatformAdmin && target && !usable.some((r) => r.clinicId === target)) {
      const clinic = await this.prisma.clinic.findUnique({ where: { id: target }, select: { id: true, name: true } });
      if (clinic) {
        return {
          userId: user.id,
          email: user.email,
          name: user.name,
          role: "CLINIC_ADMIN",
          roles: [...PLATFORM_ROLES],
          clinicId: clinic.id,
          clinicName: clinic.name,
          isPlatformAdmin: true,
          billingBlocked: false,
        };
      }
    }

    const membership =
      usable.find((r) => r.clinicId === requested) ??
      usable.find((r) => r.clinicId === payload.clinicId) ??
      usable[0];

    if (!membership && !user.isPlatformAdmin) {
      throw new UnauthorizedException("Acesso não autorizado");
    }

    // Papéis são acumuláveis: carrega todos os vínculos do usuário na clínica
    // ativa (ex.: administrador que também atende como dentista).
    const clinicId = membership?.clinicId ?? payload.clinicId;
    const roles = usable.filter((r) => r.clinicId === clinicId).map((r) => r.role);

    return {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: primaryRole(roles),
      roles,
      clinicId,
      clinicName: membership?.clinic.name ?? "",
      isPlatformAdmin: user.isPlatformAdmin,
      billingBlocked: membership ? !hasAccess(membership.clinic.subscription) : false,
    };
  }
}
