import type { Coach, Legend, Pos } from "../types";
import { MIN_COACH_VALUE, MIN_PLAYER_VALUE } from "./config";

function attackFactor(pos: Pos | undefined): number {
  if (pos === "ST" || pos === "CF") return 1.14;
  if (pos === "CAM" || pos === "RW" || pos === "LW") return 1.08;
  if (pos === "GK") return 0.9;
  return 1;
}

/** Valor de mercado a partir do pico e da função. Número inteiro, de propósito fácil de ler. */
export function playerValue(legend: Pick<Legend, "peak" | "positions">): number {
  const lift = Math.max(0, legend.peak - 74);
  const raw = Math.round(Math.pow(lift, 1.7) * 0.55);
  return Math.max(MIN_PLAYER_VALUE, Math.round(raw * attackFactor(legend.positions[0])));
}

export function coachValue(coach: Pick<Coach, "peak">): number {
  const lift = Math.max(0, coach.peak - 74);
  return Math.max(MIN_COACH_VALUE, Math.round(Math.pow(lift, 1.55) * 0.28));
}

export function sellPrice(value: number): number {
  return Math.max(2, Math.floor(value * 0.72));
}
