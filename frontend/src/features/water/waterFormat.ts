// Water numbers as the design writes them (03-content-and-voice.md): decimal
// comma, litres with at most two decimals («1,2», «0,25», «2»).
export const QUICK_AMOUNTS_ML = [150, 250, 500] as const;
// The header button adds one glass.
export const HEADER_ADD_ML = 250;

const ML_PER_LITRE = 1000;
const LITRE_DECIMALS = 100;
const PERCENT = 100;

export function formatLiters(amountMl: number): string {
  const litres = Math.round((amountMl / ML_PER_LITRE) * LITRE_DECIMALS) / LITRE_DECIMALS;
  return String(litres).replace('.', ',');
}

// 0 to 100, whole numbers; a goal of 0 gives 0.
export function getProgressPercent(totalMl: number, goalMl: number): number {
  if (goalMl <= 0) {
    return 0;
  }
  return Math.min(PERCENT, Math.max(0, Math.round((totalMl / goalMl) * PERCENT)));
}

// «09:32» in the browser's local time.
export function formatClockTime(isoTime: string): string {
  const moment = new Date(isoTime);
  if (Number.isNaN(moment.getTime())) {
    return '';
  }
  const hours = String(moment.getHours()).padStart(2, '0');
  const minutes = String(moment.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatWeight(weightKg: number): string {
  return String(Math.round(weightKg * 10) / 10).replace('.', ',');
}
