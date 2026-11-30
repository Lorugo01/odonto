import { ReactNode, useEffect } from "react";
import { X } from "lucide-react";

/**
 * Modal genérico. Escape e clique no fundo fecham, sem o tom de alerta
 * do ConfirmDialog.
 */
export function Dialog({
  open,
  title,
  subtitle,
  icon,
  children,
  footer,
  onClose,
  wide = false,
  size,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  wide?: boolean;
  /** "xl": largura de folha A4 (prévia de documento). */
  size?: "xl";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        aria-label="Fechar"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative flex max-h-[90vh] w-full flex-col overflow-hidden animate-fade-in rounded-2xl border border-line bg-surface shadow-pop ${
          size === "xl" ? "max-w-4xl" : wide ? "max-w-2xl" : "max-w-sm"
        }`}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 p-5 pb-3">
          <div className="flex min-w-0 items-start gap-2.5">
            {icon ? (
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">{icon}</span>
            ) : null}
            <div className="min-w-0">
              <h2 className="font-bold text-ink">{title}</h2>
              {subtitle ? <p className="mt-0.5 text-xs text-ink-muted">{subtitle}</p> : null}
            </div>
          </div>
          <button
            type="button"
            className="rounded-md p-1 text-ink-muted transition-colors hover:bg-canvas hover:text-ink"
            onClick={onClose}
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5">{children}</div>
        {footer ? (
          <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-canvas/50 px-5 py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
