export const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export function formatCents(cents: number): string {
  const isNegative = cents < 0;
  const absoluteCents = Math.abs(cents);
  const dollars = Math.floor(absoluteCents / 100);
  const remainder = absoluteCents % 100;
  const dollarText = dollars.toLocaleString('en-US');
  const remainderText = String(remainder).padStart(2, '0');
  const formatted = `$${dollarText}.${remainderText}`;
  if (isNegative) {
    return `-${formatted}`;
  }
  return formatted;
}
