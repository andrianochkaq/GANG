// One drink of the water log (GET /api/water/ → entries).
export type WaterEntry = {
  id: string;
  amountMl: number;
  // ISO time the drink was recorded.
  loggedAt: string;
};

// The day's water: what was drunk, the goal and whether the user is behind.
export type WaterStatus = {
  date: string;
  goalMl: number;
  totalMl: number;
  expectedMl: number;
  isGoalReached: boolean;
  isBehind: boolean;
  entries: WaterEntry[];
};

export type WaterGoalMode = 'manual' | 'automatic';

// The water part of /api/me/profile/.
export type WaterSettings = {
  isEnabled: boolean;
  hasInHeader: boolean;
  goalMl: number;
  mode: WaterGoalMode;
  weightKg: number | null;
};

export type WaterSettingsPatch = Partial<WaterSettings>;

export type WaterEntryAdded = {
  entry: WaterEntry;
  status: WaterStatus;
};

// One contract for the real backend (FC-603) and the mock used with
// VITE_AUTH_MOCK=true. Screens only talk to this interface.
export interface WaterApi {
  getStatus(): Promise<WaterStatus>;
  addEntry(amountMl: number): Promise<WaterEntryAdded>;
  removeEntry(entryId: string): Promise<void>;
  getSettings(): Promise<WaterSettings>;
  updateSettings(patch: WaterSettingsPatch): Promise<WaterSettings>;
}
