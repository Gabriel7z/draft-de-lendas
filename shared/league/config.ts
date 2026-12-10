import type { LeagueSettings } from "./types";

export const LEAGUE_VERSION = 2 as const;

export const BUDGET_OPTIONS = [520, 720, 980] as const;
export const RESERVE_OPTIONS = [0, 3, 4, 6] as const;
export const SOLO_SIZES = [10, 16, 20] as const;

export const MIN_PLAYER_VALUE = 4;
export const MIN_COACH_VALUE = 6;
export const SELL_RATE = 0.72;

export const PRIZE_WIN = 30;
export const PRIZE_DRAW = 13;
export const PRIZE_LOSS = 4;

export const FRIENDS_MIN = 2;
export const FRIENDS_MAX = 8;

export const WINDOW_OPTIONS = [1, 3, 5, 10] as const;

export const DEFAULT_FRIENDS: LeagueSettings = {
  budget: 720,
  reserves: 4,
  turns: 1,
  clubs: 4,
  porte: "medio",
  windowMinutes: 5,
};

export const DEFAULT_SOLO: LeagueSettings = {
  budget: 260,
  reserves: 5,
  turns: 2,
  clubs: 20,
  porte: "medio",
  windowMinutes: 5,
};

export function squadCap(settings: LeagueSettings): number {
  return 11 + settings.reserves;
}

export function positionPrize(place: number): number {
  if (place === 1) return 110;
  if (place === 2) return 70;
  if (place === 3) return 44;
  if (place === 4) return 24;
  return 0;
}

export function dropCount(total: number): number {
  if (total >= 16) return 4;
  if (total >= 12) return 3;
  return 2;
}

export function kittyForReputation(reputation: number): number {
  return [360, 300, 250, 200, 160][Math.min(5, Math.max(1, reputation)) - 1];
}

export function kittyForPorte(porte: LeagueSettings["porte"]): number {
  if (porte === "grande") return 180;
  if (porte === "modesto") return 340;
  return 260;
}
