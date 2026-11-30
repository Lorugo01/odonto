import { api } from "../services/api";

/** Baixa a resposta JSON de um endpoint como arquivo (exportação LGPD). */
export async function downloadJson(path: string, filename: string) {
  const { data } = await api.get(path);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Arquivo protegido da API como endereço local (blob:) para pré-visualizar. */
export async function fetchBlobUrl(path: string) {
  const { data } = await api.get<Blob>(path, { responseType: "blob" });
  return URL.createObjectURL(data);
}

/**
 * Abre um arquivo protegido em outra aba. A aba é aberta antes do download
 * para o navegador não tratar como pop-up.
 */
export async function openProtectedFile(path: string) {
  const tab = window.open("", "_blank");
  try {
    const url = await fetchBlobUrl(path);
    if (tab) tab.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    throw e;
  }
}
