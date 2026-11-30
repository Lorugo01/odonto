import { SetMetadata } from "@nestjs/common";

export const ALLOW_UNPAID = "allowUnpaid";

/** Rota que continua funcionando com a assinatura da clínica vencida (ex.: pagar, sair). */
export const AllowUnpaid = () => SetMetadata(ALLOW_UNPAID, true);
