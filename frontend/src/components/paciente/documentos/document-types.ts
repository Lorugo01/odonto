/**
 * Rótulos dos tipos de documento. Quais modelos cada pessoa pode emitir vem
 * da API (`GET /documents/types`), que também confere o CRO.
 */
const LABELS: Record<string, string> = {
  RECEITA: "Receita",
  ATESTADO: "Atestado",
  DECLARACAO: "Declaração",
  ENCAMINHAMENTO: "Encaminhamento",
  ORIENTACAO: "Pós-operatório",
  ANOTACAO: "Outro / termo",
  ORCAMENTO: "Orçamento",
  ARQUIVO: "Arquivo",
};

export const DOCUMENT_TYPE_FILTERS = Object.entries(LABELS)
  .filter(([code]) => code !== "ARQUIVO")
  .map(([code, label]) => ({ code, label }));

/** Rótulo amigável, com fallback para tipos antigos gravados como texto livre. */
export function documentTypeLabel(type: string): string {
  return LABELS[type] ?? type;
}
