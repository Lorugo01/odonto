/**
 * Antimicrobianos mais prescritos em odontologia. A receita que contém um
 * deles segue a RDC 471/2021 da Anvisa: duas vias (uma fica retida na
 * farmácia), identificação completa do emitente e validade de 10 dias.
 */
const ANTIMICROBIALS = [
  "amoxicilina",
  "clavulanato",
  "ampicilina",
  "penicilina",
  "benzilpenicilina",
  "fenoximetilpenicilina",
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
] as const;

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export function isAntimicrobial(medicationName: string): boolean {
  const name = normalize(medicationName);
  return ANTIMICROBIALS.some((drug) => name.includes(drug));
}
