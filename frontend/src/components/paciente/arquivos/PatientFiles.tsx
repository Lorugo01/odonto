import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, FileText, Loader2, Paperclip, Trash2, Upload } from "lucide-react";
import { api } from "../../../services/api";
import { useAuthStore } from "../../../store/auth";
import { hasRole } from "../../../types";
import { btn } from "../../../utils/buttonStyles";
import { fetchBlobUrl, openProtectedFile } from "../../../utils/download";
import {
  Badge,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Select,
  SkeletonRows,
  useToast,
} from "../../ui";
import { StorageQuota, StorageUsage } from "../../billing/StorageUsage";

export type FileCategory = "XRAY" | "PHOTO" | "EXAM" | "CONSENT" | "OTHER";

export type PatientFileItem = {
  id: string;
  category: FileCategory;
  title: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sharedWithPatient: boolean;
  uploadedBy: string | null;
  createdAt: string;
};

export const CATEGORY_LABEL: Record<FileCategory, string> = {
  XRAY: "Raio-X",
  PHOTO: "Foto",
  EXAM: "Exame",
  CONSENT: "Termo assinado",
  OTHER: "Outro",
};

const CLINICAL: FileCategory[] = ["XRAY", "PHOTO", "EXAM"];
const MAX_BYTES = 15 * 1024 * 1024;
const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });

export function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

/** Miniatura de imagem carregada com o token (o arquivo não é público). */
export function FileThumb({ file }: { file: PatientFileItem }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!file.mimeType.startsWith("image/")) return;
    let url: string | null = null;
    let alive = true;
    fetchBlobUrl(`/files/${file.id}/content`)
      .then((u) => {
        url = u;
        if (alive) setSrc(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.id, file.mimeType]);

  if (src) return <img src={src} alt={file.title} className="h-full w-full object-cover" />;
  return (
    <div className="grid h-full w-full place-items-center text-ink-soft">
      <FileText size={28} />
    </div>
  );
}

/** Aba Arquivos da ficha: raio-X, fotos, exames e termos assinados. */
export function PatientFiles({ patientProfileId }: { patientProfileId: string }) {
  const toast = useToast();
  const user = useAuthStore((s) => s.user);
  const clinical = hasRole(user, "CLINIC_ADMIN", "DENTIST");
  const categories = (Object.keys(CATEGORY_LABEL) as FileCategory[]).filter(
    (c) => clinical || !CLINICAL.includes(c),
  );

  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<PatientFileItem[] | null>(null);
  const [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState<FileCategory>(clinical ? "XRAY" : "CONSENT");
  const [title, setTitle] = useState("");
  const [shared, setShared] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [filter, setFilter] = useState<FileCategory | "">("");
  const [removing, setRemoving] = useState<PatientFileItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [storage, setStorage] = useState<StorageQuota | null>(null);
  const full = storage?.limitBytes != null && storage.usedBytes >= storage.limitBytes;

  async function load() {
    try {
      const { data } = await api.get<PatientFileItem[]>(`/files?patientProfileId=${patientProfileId}`);
      setItems(data);
      setError("");
      // Espaço da clínica: informativo, a API é quem bloqueia o envio.
      api
        .get<StorageQuota>("/files/storage")
        .then((r) => setStorage(r.data))
        .catch(() => undefined);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Erro ao carregar arquivos");
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientProfileId]);

  function pick(f: File | undefined) {
    if (!f) return;
    if (f.size > MAX_BYTES) {
      toast.error("Arquivo maior que 15 MB");
      return;
    }
    if (storage?.limitBytes != null && storage.usedBytes + f.size > storage.limitBytes) {
      toast.error("Espaço de arquivos da clínica esgotado. Veja em Assinatura.");
      return;
    }
    setFile(f);
    setTitle(f.name.replace(/\.[^.]+$/, ""));
  }

  async function upload() {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("patientProfileId", patientProfileId);
      form.append("category", category);
      form.append("title", title.trim());
      form.append("sharedWithPatient", String(shared));
      form.append("file", file);
      await api.post("/files", form);
      toast.success("Arquivo enviado.");
      setFile(null);
      setTitle("");
      setShared(false);
      if (inputRef.current) inputRef.current.value = "";
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar");
    } finally {
      setUploading(false);
    }
  }

  async function toggleShare(f: PatientFileItem) {
    try {
      await api.patch(`/files/${f.id}`, { sharedWithPatient: !f.sharedWithPatient });
      toast.success(f.sharedWithPatient ? "O paciente não vê mais este arquivo." : "Arquivo liberado para o paciente.");
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível alterar");
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await api.delete(`/files/${removing.id}`);
      toast.success("Arquivo removido da ficha.");
      setRemoving(null);
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível remover");
    } finally {
      setBusy(false);
    }
  }

  const open = (f: PatientFileItem) =>
    void openProtectedFile(`/files/${f.id}/content`).catch((e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Não foi possível abrir"),
    );

  const shown = (items ?? []).filter((f) => !filter || f.category === filter);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader
          title="Enviar arquivo"
          subtitle={
            clinical
              ? "Imagens (JPG, PNG, WEBP) ou PDF de até 15 MB."
              : "Termos assinados e outros documentos. Raio-X, fotos e exames são enviados pelo corpo clínico."
          }
          icon={<Upload size={18} />}
        />
        {storage ? (
          <div className="mb-3">
            <StorageUsage quota={storage} compact />
            {full ? (
              <p className="mt-1 text-xs text-ink-muted">
                Para enviar mais, o administrador pode trocar de plano em Assinatura ou remover arquivos antigos.
              </p>
            ) : null}
          </div>
        ) : null}
        <div
          className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-line bg-canvas/50 px-4 py-6 text-center transition-colors hover:border-primary/40"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files?.[0]);
          }}
        >
          <Paperclip size={20} className="text-ink-soft" />
          <p className="text-sm font-medium text-ink">
            {file ? `${file.name} · ${formatSize(file.size)}` : "Clique ou arraste o arquivo aqui"}
          </p>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => pick(e.target.files?.[0])}
          />
        </div>
        {file ? (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Tipo">
              <Select value={category} onChange={(e) => setCategory(e.target.value as FileCategory)}>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Título" className="sm:col-span-2">
              <Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2">
              <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
              Liberar para o paciente ver no app
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={btn.secondary}
                onClick={() => {
                  setFile(null);
                  if (inputRef.current) inputRef.current.value = "";
                }}
              >
                Cancelar
              </button>
              <button type="button" className={btn.primary} disabled={uploading} onClick={upload}>
                {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                Enviar
              </button>
            </div>
          </div>
        ) : null}
      </Card>

      <Card>
        <CardHeader
          title="Arquivos do paciente"
          icon={<Paperclip size={18} />}
          actions={
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as FileCategory | "")}
              className="rounded-lg border border-line bg-surface px-2 py-1 text-sm text-ink"
            >
              <option value="">Todos</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          }
        />
        {error ? <ErrorState message={error} /> : null}
        {!items && !error ? <SkeletonRows rows={2} /> : null}
        {items && shown.length === 0 ? (
          <EmptyState
            icon={<Paperclip size={26} />}
            title="Nenhum arquivo"
            description="Raio-X, fotos de antes e depois e termos assinados ficam guardados aqui."
          />
        ) : null}
        {shown.length > 0 ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {shown.map((f) => (
              <li key={f.id} className="overflow-hidden rounded-lg border border-line bg-surface">
                <button type="button" className="block aspect-[4/3] w-full bg-canvas" onClick={() => open(f)} title="Abrir">
                  <FileThumb file={f} />
                </button>
                <div className="p-2">
                  <p className="truncate text-sm font-medium text-ink" title={f.title}>
                    {f.title}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <Badge tone={CLINICAL.includes(f.category) ? "primary" : "neutral"}>{CATEGORY_LABEL[f.category]}</Badge>
                    {f.sharedWithPatient ? <Badge tone="success">Paciente vê</Badge> : null}
                  </div>
                  <p className="mt-1 text-xs text-ink-soft">
                    {dateFmt.format(new Date(f.createdAt))} · {formatSize(f.sizeBytes)}
                    {f.uploadedBy ? ` · ${f.uploadedBy}` : ""}
                  </p>
                  <div className="mt-1.5 flex gap-1">
                    <button
                      type="button"
                      className={btn.ghostSm}
                      title={f.sharedWithPatient ? "Ocultar do paciente" : "Liberar para o paciente"}
                      onClick={() => void toggleShare(f)}
                    >
                      {f.sharedWithPatient ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                    <button type="button" className={btn.ghostSm} title="Remover da ficha" onClick={() => setRemoving(f)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <ConfirmDialog
        open={removing !== null}
        title="Remover arquivo da ficha?"
        description={
          removing
            ? `"${removing.title}" sai da ficha. Uma cópia continua guardada por exigência de guarda do prontuário.`
            : undefined
        }
        confirmLabel="Remover"
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
