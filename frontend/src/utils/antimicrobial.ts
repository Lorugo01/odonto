/**
 * Espelha `backend/src/modules/documents/antimicrobials.ts`: só serve para
 * avisar na tela. Quem decide as 2 vias é o servidor.
 */
const ANTIMICROBIALS = [
  "amoxicilina",
  "clavulanato",
  "ampicilina",
  "penicilina",
  "azitromicina",
  "claritromicina",
  "eritromicina",
  "espiramicina",
  "clindamicina",
  "cefalexina",
  "cefadroxila",
  "cefuroxima",
  "ceftriaxona",
  "metronidazol",
  "doxiciclina",
  "tetraciclina",
  "minociclina",
  "ciprofloxacino",
  "levofloxacino",
  "moxifloxacino",
  "sulfametoxazol",
  "trimetoprima",
];

export function isAntimicrobial(name: string): boolean {
  const n = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  return ANTIMICROBIALS.some((drug) => n.includes(drug));
}
