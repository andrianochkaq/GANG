// Numbers as the design writes them (03-content-and-voice.md): a decimal
// comma and a non-breaking thin space between the thousands («1 240»).
const THIN_SPACE = '\u202f';
const THOUSANDS_PATTERN = /\B(?=(\d{3})+(?!\d))/g;
const DECIMAL_PATTERN = /^\d+([.,]\d+)?$/;
const PERCENT = 100;

export function formatNumber(value: number, maxDecimals = 0): string {
  const factor = 10 ** maxDecimals;
  const rounded = Math.round(value * factor) / factor;
  const [whole, fraction] = String(Math.abs(rounded)).split('.');
  const grouped = whole.replace(THOUSANDS_PATTERN, THIN_SPACE);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${grouped}${fraction ? `,${fraction}` : ''}`;
}

// A number typed by a person: «150», «0,5» or «0.5». Null for anything else.
export function parseDecimal(text: string): number | null {
  const trimmed = text.trim();
  if (!DECIMAL_PATTERN.test(trimmed)) {
    return null;
  }
  return Number(trimmed.replace(',', '.'));
}

// 0 to 100, whole numbers; no goal (null or 0) gives 0.
export function getPercent(total: number, goal: number | null): number {
  if (goal === null || goal <= 0) {
    return 0;
  }
  return Math.min(PERCENT, Math.max(0, Math.round((total / goal) * PERCENT)));
}
