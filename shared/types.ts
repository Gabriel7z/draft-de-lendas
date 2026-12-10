export const POSITIONS = [
  "GK",
  "RB",
  "CB",
  "LB",
  "RWB",
  "LWB",
  "CDM",
  "CM",
  "CAM",
  "RM",
  "LM",
  "RW",
  "LW",
  "ST",
  "CF",
] as const;

export type Pos = (typeof POSITIONS)[number];

export interface Legend {
  id: string;
  name: string;
  short: string;
  aliases: string[];
  country: string;
  positions: Pos[];
  /** Pico de carreira, de 75 a 99. Opinião editorial do jogo, relativa à função. */
  peak: number;
  era: string;
}

export interface Coach {
  id: string;
  name: string;
  short: string;
  aliases: string[];
  country: string;
  /** Pico como técnico, na mesma escala editorial. */
  peak: number;
  era: string;
  style: string;
}

export type Mode = "snake" | "free";
export type Phase = "lobby" | "formation" | "draft" | "results";

export interface RoomSettings {
  mode: Mode;
  /** Segundos por escolha no draft serpentina. 0 desliga. */
  pickSeconds: number;
  /** Minutos para fechar o elenco no modo livre. 0 desliga. */
  freeMinutes: number;
}

export interface TeamRating {
  playerId: string;
  squad: number;
  effective: number;
  balance: number;
  coachBonus: number;
  team: number;
  gk: number;
  def: number;
  mid: number;
  att: number;
  strengths: string[];
  weaknesses: string[];
  penalties: { slotIndex: number; name: string; pos: Pos; penalty: number }[];
  star: string;
}

export interface SimMatch {
  homeId: string;
  awayId: string;
  homeGoals: number;
  awayGoals: number;
}

export interface TableRow {
  playerId: string;
  pts: number;
  gf: number;
  ga: number;
  gd: number;
  played: number;
}

export interface Results {
  ratings: TeamRating[];
  /** Ordem da nota de time. O primeiro é o vencedor. */
  ranking: string[];
  winnerId: string;
  matches: SimMatch[];
  table: TableRow[];
  simWinnerId: string;
  seed: string;
}

export interface Commentary {
  text: string;
  source: "template" | "ai";
}

export interface PublicPlayer {
  id: string;
  nickname: string;
  connected: boolean;
  formationId: string;
  formationLocked: boolean;
  slots: (string | null)[];
  coachId: string | null;
  ready: boolean;
}

export interface PublicRoom {
  code: string;
  phase: Phase;
  settings: RoomSettings;
  hostId: string;
  players: PublicPlayer[];
  youId: string | null;
  spectator: boolean;
  turnPlayerId: string | null;
  deadline: number | null;
  pickIndex: number;
  takenIds: string[];
  results: Results | null;
  commentary: Commentary | null;
  serverNow: number;
}

/** Foto da sala, o bastante para outro celular continuar a mesa. */
export interface RoomDump {
  code: string;
  hostId: string;
  settings: RoomSettings;
  phase: Phase;
  players: PublicPlayer[];
  pickIndex: number;
  deadline: number | null;
  results: Results | null;
  commentary: Commentary | null;
  createdAt: number;
}
