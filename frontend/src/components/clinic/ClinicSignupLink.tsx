import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, QrCode } from "lucide-react";
import { btn } from "../../utils/buttonStyles";
import { Card, CardHeader, Input, useToast } from "../ui";

/**
 * Link e QR code de cadastro de pacientes da clínica, para divulgar na
 * recepção, no Instagram ou no WhatsApp.
 */
export function ClinicSignupLink({ slug, clinicName }: { slug: string; clinicName: string }) {
  const toast = useToast();
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState<"signup" | "login" | null>(null);
  const origin = window.location.origin;
  const signupUrl = `${origin}/cadastro?clinica=${encodeURIComponent(slug)}`;
  const loginUrl = `${origin}/login?clinica=${encodeURIComponent(slug)}`;

  useEffect(() => {
    if (!slug) return;
    QRCode.toDataURL(signupUrl, { width: 480, margin: 2, errorCorrectionLevel: "M" })
      .then(setQr)
      .catch(() => setQr(null));
  }, [signupUrl, slug]);

  async function copy(which: "signup" | "login") {
    try {
      await navigator.clipboard.writeText(which === "signup" ? signupUrl : loginUrl);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      toast.error("Não foi possível copiar. Selecione o link e copie manualmente.");
    }
  }

  if (!slug) return null;

  return (
    <Card>
      <CardHeader
        title="Link de cadastro de pacientes"
        subtitle="O paciente cria a própria conta já vinculada à clínica. Quem já usa o app em outra clínica entra com a mesma senha."
        icon={<QrCode size={18} />}
      />
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        {qr ? (
          <img
            src={qr}
            alt={`QR code do cadastro de pacientes de ${clinicName}`}
            className="h-36 w-36 shrink-0 self-center rounded-lg border border-line bg-white p-1 xl:self-start"
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-ink-muted">Cadastro</span>
            <div className="flex gap-2">
              <Input readOnly value={signupUrl} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 text-xs" />
              <button type="button" className={btn.secondarySm} onClick={() => void copy("signup")}>
                {copied === "signup" ? <Check size={14} /> : <Copy size={14} />}
                {copied === "signup" ? "Copiado" : "Copiar"}
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-ink-muted">Entrada (pacientes que já têm conta)</span>
            <div className="flex gap-2">
              <Input readOnly value={loginUrl} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 text-xs" />
              <button type="button" className={btn.secondarySm} onClick={() => void copy("login")}>
                {copied === "login" ? <Check size={14} /> : <Copy size={14} />}
                {copied === "login" ? "Copiado" : "Copiar"}
              </button>
            </div>
          </div>
          {qr ? (
            <a href={qr} download={`cadastro-${slug}.png`} className={`${btn.ghostSm} self-start`}>
              <Download size={14} />
              Baixar QR code (PNG)
            </a>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
