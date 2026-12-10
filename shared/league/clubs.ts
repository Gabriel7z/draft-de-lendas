import { bandOf } from "../formations";
import { coachById, coaches } from "../data/coaches";
import { legendById, legends } from "../legends";
import { remapSlots } from "../ratings";
import { playerValue } from "./value";
import type { Club, ClubInput, LeagueSettings } from "./types";
import { kittyForPorte, kittyForReputation } from "./config";

/**
 * Nomes inventados. As cores repetem combinações tradicionais de camisa da Série A
 * e de quem já passou por ela: vermelho e preto, verde e branco, alvinegro, azul e branco,
 * tricolores. Não há escudo, mascote, logo nem nome oficial de clube.
 * Os jogadores, em outro arquivo, entram com o nome real e a nota editorial do jogo.
 */
export const FICTIONAL_CLUBS: ClubInput[] = [
  { name: "Aurora FC", short: "AUR", primary: "#d90429", secondary: "#111111" },
  { name: "Bruma EC", short: "BRU", primary: "#007a33", secondary: "#f4f7f2" },
  { name: "Candeia EC", short: "CAN", primary: "#f6f6f6", secondary: "#161616" },
  { name: "Dorsal FC", short: "DOR", primary: "#fbfbfb", secondary: "#c8102e" },
  { name: "Estuário", short: "EST", primary: "#f3efe4", secondary: "#1c1c1c" },
  { name: "Farol Alto", short: "FAR", primary: "#0b4f9c", secondary: "#111111" },
  { name: "Galerna EC", short: "GAL", primary: "#e2231a", secondary: "#f7f4ea" },
  { name: "Horizonte Clube", short: "HOR", primary: "#0e7a45", secondary: "#6e2135" },
  { name: "Íris FC", short: "IRI", primary: "#101010", secondary: "#f2f2f2" },
  { name: "Jade EC", short: "JAD", primary: "#1b1b1b", secondary: "#f7f7f7" },
  { name: "Leme do Norte", short: "LEM", primary: "#0a0a0a", secondary: "#e8e8e8" },
  { name: "Maré Alta", short: "MAR", primary: "#003da5", secondary: "#f4f7fb" },
  { name: "Névoa FC", short: "NEV", primary: "#0a3d91", secondary: "#d0001a" },
  { name: "Orvalho EC", short: "ORV", primary: "#123c8c", secondary: "#e10600" },
  { name: "Pedra Lisa", short: "PED", primary: "#c4122e", secondary: "#1a1a1a" },
  { name: "Quasar Clube", short: "QUA", primary: "#f7f4ea", secondary: "#b11226" },
  { name: "Relva Boa", short: "REL", primary: "#0c6b32", secondary: "#e2b33c" },
  { name: "Senda FC", short: "SEN", primary: "#f2d024", secondary: "#0e6b3c" },
  { name: "Trilha Verde", short: "TRI", primary: "#f5c400", secondary: "#161616" },
  { name: "Umbral AC", short: "UMB", primary: "#e10600", secondary: "#111111" },
  { name: "Ipê Dourado", short: "IPE", primary: "#0b6b3a", secondary: "#f4f7f2" },
  { name: "Jangada FC", short: "JAN", primary: "#14824a", secondary: "#f7f7f7" },
  { name: "Lagoa Seca", short: "LAG", primary: "#1f8a4c", secondary: "#f6f1e4" },
  { name: "Mirante EC", short: "MIR", primary: "#006633", secondary: "#ffffff" },
  { name: "Ninho Alto", short: "NIN", primary: "#c8102e", secondary: "#f4f1e8" },
  { name: "Outeiro FC", short: "OUT", primary: "#b11226", secondary: "#f7f4ea" },
  { name: "Pontal Clube", short: "PON", primary: "#0a57a4", secondary: "#f4f7fb" },
  { name: "Quartzo EC", short: "QRZ", primary: "#1a4f8b", secondary: "#f7f7f7" },
  { name: "Ribeira FC", short: "RIB", primary: "#111111", secondary: "#c8102e" },
  { name: "Sertão Clube", short: "SER", primary: "#9a1b2e", secondary: "#f4f1e8" },
  { name: "Tapera EC", short: "TAP", primary: "#111111", secondary: "#f4f4f4" },
  { name: "Vereda EC", short: "VER", primary: "#16803c", secondary: "#f2f2f2" },
  { name: "Bosque Clube", short: "BOS", primary: "#0e5c32", secondary: "#f2d15a" },
  { name: "Corredeira", short: "COR", primary: "#5dade2", secondary: "#0b1c2c" },
  { name: "Duna FC", short: "DUN", primary: "#e6c27a", secondary: "#3a2a12" },
  { name: "Encosta EC", short: "ENC", primary: "#6e2135", secondary: "#0e7a45" },
];

const NEED: Record<"gk" | "def" | "mid" | "att", number> = { gk: 1, def: 4, mid: 3, att: 3 };

export function emptySlots(): (string | null)[] {
  return Array.from({ length: 11 }, () => null);
}

export function arrange(ids: string[], formationId: string): { slots: (string | null)[]; reserves: string[] } {
  const slots = remapSlots(ids, formationId);
  const used = new Set(slots.filter((id): id is string => Boolean(id)));
  return { slots, reserves: ids.filter((id) => !used.has(id)) };
}

export function rosterIds(club: Club): string[] {
  return [...club.slots.filter((id): id is string => Boolean(id)), ...club.reserves];
}

export function rosterCount(club: Club): number {
  return rosterIds(club).length;
}

function humanRank(total: number, porte: LeagueSettings["porte"]): number {
  if (porte === "grande") return 1;
  if (porte === "modesto") return Math.max(0, total - 2);
  return Math.floor(total / 2);
}

function takeLegend(pool: string[], have: Record<"gk" | "def" | "mid" | "att", number>, fillingXi: boolean): string {
  if (fillingXi) {
    const wanted = (["gk", "def", "mid", "att"] as const).find((band) => have[band] < NEED[band]);
    if (wanted) {
      const fit = pool.find((id) => bandOf(legendById.get(id)!.positions[0]) === wanted);
      if (fit) return fit;
    }
  }
  return pool[0];
}

/**
 * Monta elencos com força desigual.
 * Quem está no topo da ordem escolhe primeiro em toda rodada, então o elenco grande fica de fato grande.
 */
export function dealSquads(clubs: Club[], squadSize: number, excluded?: Set<string>): void {
  const ranked = [...legends]
    .filter((legend) => !excluded?.has(legend.id))
    .sort((a, b) => playerValue(b) - playerValue(a) || b.peak - a.peak)
    .map((legend) => legend.id);
  const held = new Set<string>();
  if (!excluded) {
    ranked.forEach((id, index) => {
      if (index < 70 && index % 7 === 3) held.add(id);
    });
  }
  const pool = ranked.filter((id) => !held.has(id));
  const order = clubs;
  const bags = new Map<string, string[]>(clubs.map((club) => [club.id, []]));
  for (let round = 0; round < squadSize; round++) {
    for (const club of order) {
      if (!pool.length) break;
      const bag = bags.get(club.id)!;
      const have = { gk: 0, def: 0, mid: 0, att: 0 };
      for (const id of bag) {
        const legend = legendById.get(id);
        if (!legend) continue;
        have[bandOf(legend.positions[0])] += 1;
      }
      const id = takeLegend(pool, have, bag.length < 11);
      const index = pool.indexOf(id);
      if (index >= 0) pool.splice(index, 1);
      bag.push(id);
    }
  }
  const coachPool = [...coaches].filter((coach) => !excluded?.has(coach.id)).sort((a, b) => b.peak - a.peak);
  order.forEach((club, index) => {
    const ids = bags.get(club.id) ?? [];
    const lined = arrange(ids, club.formationId);
    club.slots = lined.slots;
    club.reserves = lined.reserves;
    club.coachId = coachPool[index]?.id ?? coachPool[coachPool.length - 1]?.id ?? null;
  });
}

export function makeCpuClub(template: ClubInput, id: string, reputation: number): Club {
  return {
    id,
    playerId: `cpu:${id}`,
    controller: "cpu",
    manager: "Banca",
    name: template.name,
    short: template.short,
    primary: template.primary,
    secondary: template.secondary,
    budget: kittyForReputation(reputation),
    formationId: "433",
    coachId: null,
    slots: emptySlots(),
    reserves: [],
    reputation,
  };
}

export function buildSoloClubs(human: Club, total: number, porte: LeagueSettings["porte"], usedNames: Set<string>): Club[] {
  const templates = FICTIONAL_CLUBS.filter((club) => !usedNames.has(club.name));
  const cpuCount = Math.max(1, total - 1);
  const clubs: Club[] = [];
  templates.slice(0, cpuCount).forEach((template, index) => {
    clubs.push(makeCpuClub(template, `cpu${index + 1}`, 3));
  });
  const rank = Math.min(humanRank(cpuCount + 1, porte), clubs.length);
  clubs.splice(rank, 0, human);
  return clubs.map((club, index) => {
    club.reputation = Math.max(1, 5 - Math.round((index / Math.max(1, clubs.length - 1)) * 4));
    club.budget = club.controller === "human" ? kittyForPorte(porte) : kittyForReputation(club.reputation);
    return club;
  });
}

export function freshCpuClubs(count: number, usedNames: Set<string>, startId: number): Club[] {
  const templates = FICTIONAL_CLUBS.filter((club) => !usedNames.has(club.name));
  return templates.slice(0, count).map((template, index) => makeCpuClub(template, `novo${startId + index}`, 2));
}

export function coachName(id: string | null): string {
  if (!id) return "sem técnico";
  return coachById.get(id)?.name ?? "técnico";
}

export function playerName(id: string): string {
  return legendById.get(id)?.name ?? "jogador";
}

export { kittyForPorte };
