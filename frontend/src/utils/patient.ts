/** Idade completa em anos a partir de AAAA-MM-DD; `null` sem data. */
export function ageFrom(birthDate: string | null | undefined, today = new Date()): number | null {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  let age = today.getFullYear() - y;
  const beforeBirthday =
    today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d);
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

export function formatAge(birthDate: string | null | undefined): string {
  const age = ageFrom(birthDate);
  return age === null ? "—" : `${age} ${age === 1 ? "ano" : "anos"}`;
}

/** Máscara 000.000.000-00 durante a digitação. */
export function maskCpf(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

export function formatCpf(value: string | null | undefined): string {
  return value ? maskCpf(value) : "—";
}

/** Máscara de telefone brasileiro: (11) 9 0000-0000 / (11) 0000-0000. */
export function maskPhone(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Link de WhatsApp para o número (assume DDI 55 quando ausente). */
export function whatsappUrl(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length < 10) return null;
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}`;
}

type AlertSource = {
  allergyAntibiotic?: boolean;
  allergyAnesthetic?: boolean;
  allergyDetails?: string | null;
  medSensitivity?: boolean | null;
  highBloodPressure?: boolean | null;
  takingMedication?: boolean | null;
  healthProblems?: boolean | null;
};

/** Mesmos alertas do backend, calculados ao vivo enquanto a ficha é editada. */
export function clinicalAlerts(chart: AlertSource): string[] {
  const alerts: string[] = [];
  if (chart.allergyAntibiotic) alerts.push("Alergia a antibiótico");
  if (chart.allergyAnesthetic) alerts.push("Alergia a anestésico");
  if (chart.medSensitivity) alerts.push("Sensibilidade a medicamento");
  if (chart.highBloodPressure) alerts.push("Hipertensão");
  if (chart.takingMedication) alerts.push("Usa medicação");
  if (chart.healthProblems) alerts.push("Problema de saúde");
  return alerts;
}
