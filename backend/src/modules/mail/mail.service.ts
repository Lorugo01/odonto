import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as nodemailer from "nodemailer";

type Mail = { to: string; subject: string; text: string; html?: string };

/**
 * Envio de e-mail por SMTP (funciona com Resend, Amazon SES, Brevo, Gmail...).
 * Sem SMTP_HOST, fora de produção, o e-mail é só impresso no log da API —
 * assim o fluxo de "esqueci a senha" pode ser testado localmente.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger("Mail");
  private readonly transport: nodemailer.Transporter | null;
  private readonly from: string;

  constructor(config: ConfigService) {
    const host = config.get<string>("SMTP_HOST");
    this.from = config.get<string>("MAIL_FROM") ?? "Odonto <no-reply@localhost>";
    this.transport = host
      ? nodemailer.createTransport({
          host,
          port: Number(config.get<string>("SMTP_PORT") ?? 587),
          secure: config.get<string>("SMTP_SECURE") === "true",
          auth: config.get<string>("SMTP_USER")
            ? { user: config.get<string>("SMTP_USER"), pass: config.get<string>("SMTP_PASS") }
            : undefined,
        })
      : null;
  }

  /** Há SMTP configurado (em produção, sempre). */
  get configured() {
    return this.transport !== null;
  }

  async send(mail: Mail) {
    if (!this.transport) {
      this.logger.log(`(sem SMTP) Para: ${mail.to} | ${mail.subject}\n${mail.text}`);
      return;
    }
    await this.transport.sendMail({ from: this.from, ...mail });
  }
}
