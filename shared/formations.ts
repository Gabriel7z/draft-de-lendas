import { ratingConfig } from "./config";
import type { Pos } from "./types";

export interface SlotDef {
  pos: Pos;
  /** 0–100, esquerda para a direita. */
  x: number;
  /** 0–100, de cima para baixo. Ataque fica em cima. */
  y: number;
}

export interface Formation {
  id: string;
  name: string;
  hint: string;
  slots: SlotDef[];
}

/**
 * Ataque para cima, goleiro embaixo.
 * As coordenadas são o centro da camisa, em porcentagem do campo.
 */
export const formations: Formation[] = [
  {
    id: "433",
    name: "4-3-3",
    hint: "Laterais, três meias e pontas abertas.",
    slots: [
      { pos: "LW", x: 18, y: 16 },
      { pos: "ST", x: 50, y: 13 },
      { pos: "RW", x: 82, y: 16 },
      { pos: "CM", x: 24, y: 46 },
      { pos: "CM", x: 50, y: 50 },
      { pos: "CM", x: 76, y: 46 },
      { pos: "LB", x: 14, y: 74 },
      { pos: "CB", x: 38, y: 77 },
      { pos: "CB", x: 62, y: 77 },
      { pos: "RB", x: 86, y: 74 },
      { pos: "GK", x: 50, y: 92 },
    ],
  },
  {
    id: "442",
    name: "4-4-2",
    hint: "Dois centroavantes e faixa de quatro no meio.",
    slots: [
      { pos: "ST", x: 36, y: 15 },
      { pos: "ST", x: 64, y: 15 },
      { pos: "LM", x: 14, y: 46 },
      { pos: "CM", x: 38, y: 50 },
      { pos: "CM", x: 62, y: 50 },
      { pos: "RM", x: 86, y: 46 },
      { pos: "LB", x: 14, y: 74 },
      { pos: "CB", x: 38, y: 77 },
      { pos: "CB", x: 62, y: 77 },
      { pos: "RB", x: 86, y: 74 },
      { pos: "GK", x: 50, y: 92 },
    ],
  },
  {
    id: "4231",
    name: "4-2-3-1",
    hint: "Dois volantes, um meia e um centroavante.",
    slots: [
      { pos: "ST", x: 50, y: 12 },
      { pos: "LW", x: 16, y: 32 },
      { pos: "CAM", x: 50, y: 34 },
      { pos: "RW", x: 84, y: 32 },
      { pos: "CDM", x: 34, y: 56 },
      { pos: "CDM", x: 66, y: 56 },
      { pos: "LB", x: 14, y: 76 },
      { pos: "CB", x: 38, y: 79 },
      { pos: "CB", x: 62, y: 79 },
      { pos: "RB", x: 86, y: 76 },
      { pos: "GK", x: 50, y: 93 },
    ],
  },
  {
    id: "4123",
    name: "4-1-2-3",
    hint: "Um volante, dois meias e três na frente. O clássico da resenha.",
    slots: [
      { pos: "LW", x: 16, y: 14 },
      { pos: "ST", x: 50, y: 12 },
      { pos: "RW", x: 84, y: 14 },
      { pos: "CAM", x: 32, y: 38 },
      { pos: "CAM", x: 68, y: 38 },
      { pos: "CDM", x: 50, y: 56 },
      { pos: "LB", x: 14, y: 76 },
      { pos: "CB", x: 38, y: 79 },
      { pos: "CB", x: 62, y: 79 },
      { pos: "RB", x: 86, y: 76 },
      { pos: "GK", x: 50, y: 93 },
    ],
  },
  {
    id: "442d",
    name: "4-4-2 losango",
    hint: "Volante, dois abertos, um meia e dois centroavantes.",
    slots: [
      { pos: "ST", x: 36, y: 13 },
      { pos: "ST", x: 64, y: 13 },
      { pos: "CAM", x: 50, y: 32 },
      { pos: "LM", x: 16, y: 50 },
      { pos: "RM", x: 84, y: 50 },
      { pos: "CDM", x: 50, y: 64 },
      { pos: "LB", x: 14, y: 78 },
      { pos: "CB", x: 38, y: 81 },
      { pos: "CB", x: 62, y: 81 },
      { pos: "RB", x: 86, y: 78 },
      { pos: "GK", x: 50, y: 93 },
    ],
  },
  {
    id: "4312",
    name: "4-3-1-2",
    hint: "Meia por trás da dupla de ataque.",
    slots: [
      { pos: "ST", x: 36, y: 13 },
      { pos: "ST", x: 64, y: 13 },
      { pos: "CAM", x: 50, y: 33 },
      { pos: "CM", x: 24, y: 54 },
      { pos: "CDM", x: 50, y: 58 },
      { pos: "CM", x: 76, y: 54 },
      { pos: "LB", x: 14, y: 78 },
      { pos: "CB", x: 38, y: 81 },
      { pos: "CB", x: 62, y: 81 },
      { pos: "RB", x: 86, y: 78 },
      { pos: "GK", x: 50, y: 93 },
    ],
  },
  {
    id: "4141",
    name: "4-1-4-1",
    hint: "Volante na frente da zaga e um centroavante isolado.",
    slots: [
      { pos: "ST", x: 50, y: 12 },
      { pos: "LM", x: 12, y: 36 },
      { pos: "CM", x: 34, y: 42 },
      { pos: "CM", x: 66, y: 42 },
      { pos: "RM", x: 88, y: 36 },
      { pos: "CDM", x: 50, y: 58 },
      { pos: "LB", x: 14, y: 76 },
      { pos: "CB", x: 38, y: 79 },
      { pos: "CB", x: 62, y: 79 },
      { pos: "RB", x: 86, y: 76 },
      { pos: "GK", x: 50, y: 93 },
    ],
  },
  {
    id: "352",
    name: "3-5-2",
    hint: "Três zagueiros e alas bem altos.",
    slots: [
      { pos: "ST", x: 36, y: 14 },
      { pos: "ST", x: 64, y: 14 },
      { pos: "LWB", x: 10, y: 42 },
      { pos: "CM", x: 30, y: 50 },
      { pos: "CDM", x: 50, y: 56 },
      { pos: "CM", x: 70, y: 50 },
      { pos: "RWB", x: 90, y: 42 },
      { pos: "CB", x: 26, y: 76 },
      { pos: "CB", x: 50, y: 79 },
      { pos: "CB", x: 74, y: 76 },
      { pos: "GK", x: 50, y: 93 },
    ],
  },
  {
    id: "343",
    name: "3-4-3",
    hint: "Zaga de três e pontas para chegar junto.",
    slots: [
      { pos: "LW", x: 18, y: 14 },
      { pos: "ST", x: 50, y: 12 },
      { pos: "RW", x: 82, y: 14 },
      { pos: "LM", x: 16, y: 46 },
      { pos: "CM", x: 38, y: 52 },
      { pos: "CM", x: 62, y: 52 },
      { pos: "RM", x: 84, y: 46 },
      { pos: "CB", x: 26, y: 76 },
      { pos: "CB", x: 50, y: 79 },
      { pos: "CB", x: 74, y: 76 },
      { pos: "GK", x: 50, y: 93 },
    ],
  },
  {
    id: "3412",
    name: "3-4-1-2",
    hint: "Alas, um meia e dois na área.",
    slots: [
      { pos: "ST", x: 36, y: 13 },
      { pos: "ST", x: 64, y: 13 },
      { pos: "CAM", x: 50, y: 33 },
      { pos: "LM", x: 14, y: 52 },
      { pos: "CM", x: 38, y: 56 },
      { pos: "CM", x: 62, y: 56 },
      { pos: "RM", x: 86, y: 52 },
      { pos: "CB", x: 26, y: 78 },
      { pos: "CB", x: 50, y: 81 },
      { pos: "CB", x: 74, y: 78 },
      { pos: "GK", x: 50, y: 93 },
    ],
  },
  {
    id: "532",
    name: "5-3-2",
    hint: "Linha de cinco e dois centroavantes para o contra-ataque.",
    slots: [
      { pos: "ST", x: 36, y: 14 },
      { pos: "ST", x: 64, y: 14 },
      { pos: "CM", x: 26, y: 46 },
      { pos: "CDM", x: 50, y: 52 },
      { pos: "CM", x: 74, y: 46 },
      { pos: "LWB", x: 8, y: 70 },
      { pos: "CB", x: 28, y: 78 },
      { pos: "CB", x: 50, y: 81 },
      { pos: "CB", x: 72, y: 78 },
      { pos: "RWB", x: 92, y: 70 },
      { pos: "GK", x: 50, y: 93 },
    ],
  },
];

export const formationById = new Map(formations.map((f) => [f.id, f]));
export const DEFAULT_FORMATION = "433";

export function formationOrDefault(id: string | null | undefined): Formation {
  return formationById.get(id ?? "") ?? formationById.get(DEFAULT_FORMATION)!;
}

export const POS_LABEL: Record<Pos, string> = {
  GK: "Goleiro",
  RB: "Lateral direito",
  LB: "Lateral esquerdo",
  CB: "Zagueiro",
  RWB: "Ala direito",
  LWB: "Ala esquerdo",
  CDM: "Volante",
  CM: "Meia",
  CAM: "Meia-atacante",
  RM: "Meia direita",
  LM: "Meia esquerda",
  RW: "Ponta direita",
  LW: "Ponta esquerda",
  ST: "Centroavante",
  CF: "Segundo atacante",
};

export const POS_SHORT: Record<Pos, string> = {
  GK: "GOL",
  RB: "LD",
  LB: "LE",
  CB: "ZAG",
  RWB: "AD",
  LWB: "AE",
  CDM: "VOL",
  CM: "MC",
  CAM: "MEI",
  RM: "MD",
  LM: "ME",
  RW: "PD",
  LW: "PE",
  ST: "CA",
  CF: "SA",
};

const MIRROR: Partial<Record<Pos, Pos>> = {
  RB: "LB",
  LB: "RB",
  RWB: "LWB",
  LWB: "RWB",
  RM: "LM",
  LM: "RM",
  RW: "LW",
  LW: "RW",
};

/** Funções tão próximas que a penalidade fica pequena. */
const CLOSE: Partial<Record<Pos, Pos[]>> = {
  RB: ["RWB", "RM"],
  LB: ["LWB", "LM"],
  RWB: ["RB", "RM", "RW"],
  LWB: ["LB", "LM", "LW"],
  CB: ["CDM"],
  CDM: ["CM", "CB"],
  CM: ["CDM", "CAM", "RM", "LM"],
  CAM: ["CM", "CF", "RW", "LW"],
  RM: ["RW", "RB", "CM"],
  LM: ["LW", "LB", "CM"],
  RW: ["RM", "ST", "CAM"],
  LW: ["LM", "ST", "CAM"],
  ST: ["CF", "RW", "LW"],
  CF: ["ST", "CAM"],
};

const LINE: Record<Pos, number> = {
  GK: 0,
  CB: 1,
  RB: 1,
  LB: 1,
  RWB: 2,
  LWB: 2,
  CDM: 3,
  CM: 3,
  RM: 3,
  LM: 3,
  CAM: 4,
  RW: 4,
  LW: 4,
  CF: 5,
  ST: 5,
};

export type Band = "gk" | "def" | "mid" | "att";

export function bandOf(pos: Pos): Band {
  if (pos === "GK") return "gk";
  if (pos === "CB" || pos === "RB" || pos === "LB" || pos === "RWB" || pos === "LWB") return "def";
  if (pos === "RW" || pos === "LW" || pos === "ST" || pos === "CF") return "att";
  return "mid";
}

export function positionPenalty(naturals: Pos[], slot: Pos): number {
  const cfg = ratingConfig;
  if (naturals.includes(slot)) return 0;
  if (naturals.some((p) => MIRROR[p] === slot)) return cfg.mirrorPenalty;
  if (naturals.some((p) => CLOSE[p]?.includes(slot) || CLOSE[slot]?.includes(p))) return cfg.closePenalty;
  if (slot === "GK" || naturals.includes("GK")) return cfg.gkPenalty;
  const dist = Math.min(...naturals.map((p) => Math.abs(LINE[p] - LINE[slot])));
  if (dist <= 0) return cfg.sameLinePenalty;
  if (dist === 1) return cfg.oneLinePenalty;
  if (dist === 2) return cfg.twoLinePenalty;
  return cfg.farPenalty;
}
