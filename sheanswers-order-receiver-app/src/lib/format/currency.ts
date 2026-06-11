export const DEFAULT_CURRENCY = 'EUR';

export function normalizeCurrency(currency: string | null | undefined) {
  const code = currency?.trim().toUpperCase();
  return code || DEFAULT_CURRENCY;
}

export function formatMoney(amount: number, currency: string | null | undefined = DEFAULT_CURRENCY) {
  const code = normalizeCurrency(currency);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}
