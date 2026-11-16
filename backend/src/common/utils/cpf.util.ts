import { BadRequestException } from "@nestjs/common";

/** Valida os dígitos verificadores do CPF (apenas números). */
export function isValidCpf(digits: string): boolean {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(digits[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return calc(9) === Number(digits[9]) && calc(10) === Number(digits[10]);
}

/**
 * Normaliza o CPF digitado (com ou sem máscara). `undefined` mantém o valor
 * atual, vazio limpa o campo e um CPF inválido é recusado.
 */
export function normalizeCpf(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const digits = value.replace(/\D/g, "");
  if (!digits) return null;
  if (!isValidCpf(digits)) throw new BadRequestException("CPF inválido");
  return digits;
}
