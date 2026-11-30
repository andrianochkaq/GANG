export type NutrientStatus = 'low' | 'ok' | 'over';

// A day within 10 % of the goal counts as "ok".
const LOW_RATIO = 0.9;
const OVER_RATIO = 1.1;

// Null when there is no goal to measure against.
export function getNutrientStatus(total: number, goal: number | null): NutrientStatus | null {
  if (goal === null || goal <= 0) {
    return null;
  }
  if (total < goal * LOW_RATIO) {
    return 'low';
  }
  return total > goal * OVER_RATIO ? 'over' : 'ok';
}
