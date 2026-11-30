import { ClinicMark } from "../brand/ClinicMark";
import { DocumentSheetData } from "./types";

function formatter(timezone: string, options: Intl.DateTimeFormatOptions) {
  try {
    return new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, ...options });
  } catch {
    return new Intl.DateTimeFormat("pt-BR", options);
  }
}

/** "São Paulo, 1º de dezembro de 2026" (sem cidade, só a data). */
function placeAndDate(doc: DocumentSheetData) {
  const date = new Date(doc.createdAt);
  const tz = doc.letterhead.timezone || "America/Sao_Paulo";
  const day = Number(formatter(tz, { day: "numeric" }).format(date));
  const rest = formatter(tz, { month: "long", year: "numeric" }).format(date);
  const text = `${day === 1 ? "1º" : day} de ${rest}`;
  return doc.letterhead.city ? `${doc.letterhead.city}, ${text}` : text;
}

/** Cabeçalho fixo por tipo; títulos da lista ("Receita — Amoxicilina") ficam fora da folha. */
const HEADING: Record<string, string> = {
  RECEITA: "Receituário odontológico",
  ATESTADO: "Atestado odontológico",
  DECLARACAO: "Declaração de comparecimento",
  ENCAMINHAMENTO: "Encaminhamento odontológico",
  ORIENTACAO: "Orientações pós-operatórias",
  ORCAMENTO: "Orçamento odontológico",
};

const VIA_LABEL = ["1ª via — retenção da farmácia", "2ª via — paciente"];

function Sheet({ doc, via }: { doc: DocumentSheetData; via: number | null }) {
  const { letterhead } = doc;
  const contact = [letterhead.phone, letterhead.email].filter(Boolean).join(" · ");
  const verifyUrl = doc.verifyCode ? `${window.location.origin}/verificar/${doc.verifyCode}` : null;

  return (
    <article className="document-sheet relative mx-auto flex min-h-[296mm] w-full max-w-[210mm] flex-col overflow-hidden bg-white px-[18mm] py-[14mm] text-slate-900 shadow-card print:shadow-none">
      {doc.voided || doc.preview ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <span
            className={`-rotate-[30deg] select-none text-[64px] font-black uppercase tracking-[0.2em] ${
              doc.voided ? "text-red-600/20" : "text-slate-400/20"
            }`}
          >
            {doc.voided ? "Anulado" : "Prévia"}
          </span>
        </div>
      ) : null}

      <header className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <ClinicMark name={letterhead.clinicName ?? "Clínica"} logoUrl={letterhead.logoUrl} size={44} />
          <div className="min-w-0 text-[11px] leading-snug">
            <p className="text-lg font-bold leading-tight">{letterhead.clinicName ?? "Clínica"}</p>
            {letterhead.legalName || letterhead.cnpj ? (
              <p>
                {[letterhead.legalName, letterhead.cnpj ? `CNPJ ${letterhead.cnpj}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
            {letterhead.address ? <p>{letterhead.address}</p> : null}
            {contact ? <p className="text-slate-600">{contact}</p> : null}
          </div>
        </div>
        <div className="shrink-0 text-right text-[10px] uppercase tracking-wide text-slate-500">
          <p>{doc.typeLabel}</p>
          {via !== null ? <p className="mt-1 font-semibold text-slate-800">{VIA_LABEL[via]}</p> : null}
        </div>
      </header>

      {doc.voided ? (
        <div className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-[12px] text-red-700">
          <strong>Documento anulado</strong> em{" "}
          {formatter(letterhead.timezone, { dateStyle: "short", timeStyle: "short" }).format(new Date(doc.voided.at))}
          {doc.voided.reason ? ` — ${doc.voided.reason}` : ""}. Não tem validade.
        </div>
      ) : null}

      {doc.controlled ? (
        <p className="mt-6 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-700">
          Receituário de controle especial — antimicrobiano
        </p>
      ) : null}
      <h1 className={`${doc.controlled ? "mt-1" : "mt-8"} text-center text-base font-bold uppercase tracking-wide`}>
        {HEADING[doc.type] ?? doc.title}
      </h1>

      <div className="mt-6 flex-1 whitespace-pre-wrap text-[13px] leading-7">{doc.content}</div>

      <footer className="mt-10 break-inside-avoid">
        <p className="text-right text-[13px]">{placeAndDate(doc)}</p>
        <div className={`mt-14 grid gap-10 ${doc.patientSignature ? "grid-cols-2" : "grid-cols-1"}`}>
          <div className="flex flex-col items-center">
            <div className="w-full max-w-64 border-t border-slate-900 pt-1.5 text-center">
              <p className="text-[13px] font-semibold">{letterhead.authorName ?? "Profissional responsável"}</p>
              <p className="text-xs text-slate-600">{letterhead.authorTitle ?? "Cirurgião(ã)-Dentista"}</p>
            </div>
          </div>
          {doc.patientSignature ? (
            <div className="flex flex-col items-center">
              <div className="w-full max-w-64 border-t border-slate-900 pt-1.5 text-center">
                <p className="text-[13px] font-semibold">{doc.patientName}</p>
                <p className="text-xs text-slate-600">Paciente ou responsável</p>
              </div>
            </div>
          ) : null}
        </div>
        {letterhead.documentFooter ? (
          <p className="mt-8 text-center text-[11px] text-slate-500">{letterhead.documentFooter}</p>
        ) : null}
        {verifyUrl ? (
          <p className="mt-4 border-t border-slate-200 pt-2 text-center text-[10px] text-slate-500">
            Confira a autenticidade em {verifyUrl.replace(/^https?:\/\//, "").replace(/\/[^/]+$/, "")} com o
            código <strong className="font-mono tracking-wider text-slate-700">{doc.verifyCode}</strong>
          </p>
        ) : null}
      </footer>
    </article>
  );
}

/**
 * Folha A4 do documento. Receita de antimicrobiano sai em duas vias, uma por
 * página. Documento anulado ou prévia ganham marca d'água.
 */
export function DocumentSheet({ doc }: { doc: DocumentSheetData }) {
  const copies = Math.max(1, doc.copies || 1);
  return (
    <div className="flex flex-col gap-6 print:gap-0">
      {Array.from({ length: copies }).map((_, i) => (
        <div key={i} className={i > 0 ? "print:break-before-page" : undefined}>
          <Sheet doc={doc} via={copies > 1 ? i : null} />
        </div>
      ))}
    </div>
  );
}
