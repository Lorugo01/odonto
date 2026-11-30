import { FormEvent, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import { Usuario } from "../../types";
import { btn } from "../../utils/buttonStyles";
import { Dialog, Field, Input, useToast } from "../ui";

/** Troca de senha de quem já está logado. Encerra as sessões em outros aparelhos. */
export function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const setCredentials = useAuthStore((s) => s.setCredentials);
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [confirma, setConfirma] = useState("");
  const [saving, setSaving] = useState(false);

  function close() {
    setAtual("");
    setNova("");
    setConfirma("");
    onClose();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (nova.length < 8) return toast.error("A nova senha precisa ter pelo menos 8 caracteres.");
    if (nova !== confirma) return toast.error("As senhas não conferem.");
    setSaving(true);
    try {
      const { data } = await api.post<{ token: string; refreshToken: string; user: Usuario }>(
        "/auth/change-password",
        { senhaAtual: atual, novaSenha: nova },
      );
      setCredentials(data);
      toast.success("Senha alterada. Outros aparelhos precisarão entrar de novo.");
      close();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível alterar a senha");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} title="Trocar senha" icon={<KeyRound size={18} />} onClose={close}>
      <form id="change-password" onSubmit={submit} className="flex flex-col gap-3 pb-5">
        <Field label="Senha atual">
          <Input type="password" value={atual} onChange={(e) => setAtual(e.target.value)} autoComplete="current-password" required />
        </Field>
        <Field label="Nova senha">
          <Input type="password" value={nova} onChange={(e) => setNova(e.target.value)} autoComplete="new-password" required />
        </Field>
        <Field label="Repita a nova senha">
          <Input type="password" value={confirma} onChange={(e) => setConfirma(e.target.value)} autoComplete="new-password" required />
        </Field>
        <button type="submit" className={`${btn.primary} w-full`} disabled={saving}>
          {saving ? <Loader2 size={15} className="animate-spin" /> : null}
          Salvar nova senha
        </button>
      </form>
    </Dialog>
  );
}
