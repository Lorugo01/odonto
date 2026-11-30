/** Alergias registradas na anamnese do paciente. */
export type PatientAllergies = {
  antibiotic: boolean;
  anesthetic: boolean;
  details: string | null;
};

/** Antibióticos comuns na odontologia (forma normalizada, sem acento). */
const ANTIBIOTICS = [
  "amoxicilina", "ampicilina", "penicilina", "benzetacil", "azitromicina", "claritromicina",
  "eritromicina", "cefalexina", "cefadroxil", "clindamicina", "metronidazol", "doxiciclina",
  "tetraciclina", "ciprofloxacino", "levofloxacino", "sulfametoxazol", "clavulanato",
];

/** Anestésicos locais de uso odontológico. */
const ANESTHETICS = [
  "lidocaina", "articaina", "mepivacaina", "prilocaina", "bupivacaina", "benzocaina", "xylocaina",
];

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** Palavras relevantes de um texto (ignora doses e palavras curtas). */
function words(text: string) {
  return normalize(text)
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 4);
}

export function hasAllergies(a: PatientAllergies | undefined): boolean {
  return Boolean(a && (a.antibiotic || a.anesthetic || a.details?.trim()));
}

/**
 * Motivos de alerta para um medicamento, cruzando com a anamnese.
 * Lista vazia quando não há conflito aparente.
 */
export function allergyConflicts(medication: string, a: PatientAllergies | undefined): string[] {
  if (!a || !medication.trim()) return [];
  const medWords = words(medication);
  const reasons: string[] = [];

  const detailWords = new Set(words(a.details ?? ""));
  const named = medWords.find((w) => detailWords.has(w));
  if (named) reasons.push(`a anamnese cita "${named}" nas alergias`);

  if (a.antibiotic && medWords.some((w) => ANTIBIOTICS.includes(w))) {
    reasons.push("paciente com alergia a antibiótico");
  }
  if (a.anesthetic && medWords.some((w) => ANESTHETICS.includes(w))) {
    reasons.push("paciente com alergia a anestésico");
  }
  return reasons;
}
