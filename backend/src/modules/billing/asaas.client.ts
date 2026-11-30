import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export type AsaasCycle = "MONTHLY" | "YEARLY";

export type AsaasPayment = {
  id: string;
  subscription?: string | null;
  customer?: string;
  value: number;
  status: string;
  billingType?: string;
  dueDate: string;
  paymentDate?: string | null;
  clientPaymentDate?: string | null;
  confirmedDate?: string | null;
  invoiceUrl?: string | null;
  description?: string | null;
  externalReference?: string | null;
};

/**
 * Cliente mínimo da API v3 do Asaas (cobrança recorrente).
 * Sandbox: https://api-sandbox.asaas.com/v3 · Produção: https://api.asaas.com/v3
 * A chave fica só no servidor; dados de cartão nunca passam pelo MeuOdonto:
 * o cliente paga na página de fatura do próprio Asaas (Pix, boleto ou cartão).
 */
@Injectable()
export class AsaasClient {
  private readonly logger = new Logger("Asaas");
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>("ASAAS_API_KEY") || undefined;
    this.baseUrl = (config.get<string>("ASAAS_API_URL") ?? "https://api-sandbox.asaas.com/v3").replace(/\/+$/, "");
  }

  get configured() {
    return !!this.apiKey;
  }

  async createCustomer(input: { name: string; cpfCnpj: string; email: string; mobilePhone?: string; externalReference: string }) {
    return this.request<{ id: string }>("POST", "/customers", { ...input, notificationDisabled: false });
  }

  async updateCustomer(id: string, input: { name?: string; cpfCnpj?: string; email?: string }) {
    return this.request<{ id: string }>("PUT", `/customers/${id}`, input);
  }

  async createSubscription(input: {
    customer: string;
    value: number;
    cycle: AsaasCycle;
    nextDueDate: string;
    description: string;
    externalReference: string;
  }) {
    // UNDEFINED: o cliente escolhe Pix, boleto ou cartão na página da fatura.
    return this.request<{ id: string }>("POST", "/subscriptions", { ...input, billingType: "UNDEFINED" });
  }

  async updateSubscription(id: string, input: { value: number; cycle: AsaasCycle; description: string }) {
    return this.request<{ id: string }>("PUT", `/subscriptions/${id}`, {
      ...input,
      updatePendingPayments: true,
    });
  }

  async cancelSubscription(id: string) {
    return this.request<{ deleted: boolean }>("DELETE", `/subscriptions/${id}`);
  }

  async subscriptionPayments(id: string) {
    const res = await this.request<{ data: AsaasPayment[] }>("GET", `/subscriptions/${id}/payments`);
    return res.data;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (!this.apiKey) throw new ServiceUnavailableException("Pagamento ainda não configurado");
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "MeuOdonto",
        access_token: this.apiKey,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) {
      const description = (data?.errors as Array<{ description?: string }> | undefined)?.[0]?.description;
      this.logger.error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`);
      // 400: dado recusado (ex.: CPF/CNPJ inválido) — a mensagem do Asaas ajuda o cliente.
      if (res.status === 400 && description) throw new BadRequestException(description);
      throw new ServiceUnavailableException(description ?? "Falha ao falar com o serviço de pagamento");
    }
    return data as T;
  }
}
