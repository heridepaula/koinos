// As contas do fluxo de caixa somam centavos inteiros: 0,10 + 0,20 dá 0,30, não 0,30000000000000004.

export function toCents(value: number): number {
  return Math.round(value * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}
