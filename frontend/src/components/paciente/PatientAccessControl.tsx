import { FormEvent, useEffect, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { api } from "../../services/api";
import { btn } from "../../utils/buttonStyles";
import { Dialog, Field, Input, useToast } from "../ui";
import { AccessBadge, PatientAccess } from "./AccessBadge";

/**
 * Acesso do paciente ao app, na ficha: mostra a situação e envia o convite
 * (para quem foi cadastrado sem e-mail, grava o e-mail antes de enviar).
 */
export function PatientAccessControl({
  patientId,
  access,
  email,
  onChange,
}: {
  patientId: string;
  access?: PatientAccess;
  email: string | null;
  onChange: (next: { access: PatientAccess; email: string | null }) => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(email ?? "");
  const [saving, setSaving] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);

  useEffect(() => setDraft(email ?? ""), [email]);

  if (!access) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.post<{ access: PatientAccess; email: string; inviteLink: string | null }>(
        `/patients/${patientId}/invite`,
        { email: draft.trim() || undefined },
      );
      onChange({ access: data.access, email: data.email });
      setDevLink(data.inviteLink);
      toast.success(`Convite enviado para ${data.email}.`);
      if (!data.inviteLink) setOpen(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível enviar o convite");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <AccessBadge access={access} />
        {access !== "ACTIVE" ? (
          <button
            type="button"
            className={btn.ghostSm}
            onClick={() => {
              setDevLink(null);
              setOpen(true);
            }}
          >
            <Send size={13} />
            {access === "INVITED" ? "Reenviar convite" : "Convidar para o app"}
          </button>
        ) : null}
      </div>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Convite para o app"
        subtitle="O paciente recebe um link por e-mail para criar a própria senha. A clínica nunca define nem vê a senha."
        icon={<Send size={18} />}
        wide
        footer={
          <>
            <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>
              Fechar
            </button>
            <button type="submit" form="invite-form" className={btn.primary} disabled={saving || !draft.trim()}>
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              Enviar convite
            </button>
          </>
        }
      >
        <form id="invite-form" onSubmit={submit} className="flex flex-col gap-3 pb-5">
          <Field
            label="E-mail do paciente"
            hint={email ? "Pode ser corrigido enquanto o paciente não tiver criado a senha." : undefined}
          >
            <Input
              type="email"
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="paciente@email.com"
              required
            />
          </Field>
          {devLink ? (
            <p className="break-all text-xs text-ink-muted">
              Sem e-mail configurado (teste). Link do convite:{" "}
              <a href={devLink} target="_blank" rel="noreferrer" className="text-primary underline">
                {devLink}
              </a>
            </p>
          ) : null}
        </form>
      </Dialog>
    </>
  );
}
