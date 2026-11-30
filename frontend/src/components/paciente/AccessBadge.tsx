import { Mail, MailX, Smartphone } from "lucide-react";
import { Badge } from "../ui";

/** Acesso do paciente ao app: só ficha (sem e-mail), convidado ou ativo. */
export type PatientAccess = "NO_EMAIL" | "INVITED" | "ACTIVE";

const META: Record<PatientAccess, { label: string; tone: "neutral" | "warning" | "success"; title: string }> = {
  NO_EMAIL: { label: "Sem app", tone: "neutral", title: "Cadastrado sem e-mail: atendimento normal, sem acesso ao app." },
  INVITED: { label: "Convite pendente", tone: "warning", title: "Ainda não criou a senha / confirmou o e-mail." },
  ACTIVE: { label: "Usa o app", tone: "success", title: "Já acessa o app com e-mail e senha." },
};

export function AccessBadge({ access, className = "" }: { access?: PatientAccess | null; className?: string }) {
  if (!access) return null;
  const meta = META[access];
  const Icon = access === "NO_EMAIL" ? MailX : access === "INVITED" ? Mail : Smartphone;
  return (
    <span title={meta.title} className={className}>
      <Badge tone={meta.tone} icon={<Icon size={11} />}>
        {meta.label}
      </Badge>
    </span>
  );
}
