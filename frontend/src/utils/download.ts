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
