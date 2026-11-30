/**
 * Validação das variáveis de ambiente na subida da API.
 * Em produção, configuração insegura ou incompleta impede o servidor de subir,
 * em vez de rodar com valores padrão previsíveis.
 */
const WEAK_SECRETS = new Set(["change-me", "default-secret", "secret", "dev-secret"]);

/** Segredo usado só fora de produção, quando o .env não define um. */
export const DEV_JWT_SECRET = "dev-secret";

export function validateEnv(raw: Record<string, unknown>): Record<string, unknown> {
  const env = { ...raw } as Record<string, string | undefined>;
  const production = env.NODE_ENV === "production";
  const errors: string[] = [];

  if (!env.DATABASE_URL) errors.push("DATABASE_URL é obrigatória");

  const secret = env.JWT_SECRET?.trim();
  if (production) {
    if (!secret) errors.push("JWT_SECRET é obrigatória em produção");
    else if (secret.length < 32 || WEAK_SECRETS.has(secret)) {
      errors.push("JWT_SECRET precisa ter 32+ caracteres aleatórios (ex.: openssl rand -hex 32)");
    }
    if (!env.APP_URL) errors.push("APP_URL (endereço público do front) é obrigatória em produção");
    if (!env.CORS_ORIGINS) errors.push("CORS_ORIGINS é obrigatória em produção");
    if (!env.SMTP_HOST) errors.push("SMTP_HOST é obrigatória em produção (envio de e-mails)");
    if (env.ASAAS_API_KEY && !env.ASAAS_WEBHOOK_TOKEN) {
      errors.push("ASAAS_WEBHOOK_TOKEN é obrigatória junto com ASAAS_API_KEY (confirma os pagamentos)");
    }
    if (!env.ASAAS_API_KEY) {
      console.warn("[config] ASAAS_API_KEY ausente: as clínicas não conseguirão assinar.");
    }
  } else if (!secret) {
    env.JWT_SECRET = DEV_JWT_SECRET;
    console.warn("[config] JWT_SECRET ausente: usando segredo de desenvolvimento.");
  }

  if (errors.length > 0) {
    throw new Error(`Configuração inválida:\n- ${errors.join("\n- ")}`);
  }

  env.APP_URL = (env.APP_URL ?? "http://localhost:5173").replace(/\/+$/, "");
  return env;
}
