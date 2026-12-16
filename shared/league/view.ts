import { coachById, coaches } from "../data/coaches";
import { legendById, legends } from "../legends";
import { rateSquad } from "../ratings";
import { snakePlayerId } from "../turn";
import type { TeamRating } from "../types";
import { squadCap } from "./config";
import { rosterIds } from "./clubs";
import { coachValue, playerValue } from "./value";
import { MIN_COACH_VALUE, MIN_PLAYER_VALUE } from "./config";
import type { Club, Fixture, LeagueDump } from "./types";

export interface LeagueTableRow {
  clubId: string;
  pts: number;
  gf: number;
  ga: number;
  gd: number;
  played: number;
  w: number;
  d: number;
  l: number;
}

export interface ScorerRow {
  playerId: string;
  clubId: string;
  goals: number;
}

export function tableOf(dump: LeagueDump): LeagueTableRow[] {
  const rows = new Map<string, LeagueTableRow>();
  for (const club of dump.clubs) {
    rows.set(club.id, { clubId: club.id, pts: 0, gf: 0, ga: 0, gd: 0, played: 0, w: 0, d: 0, l: 0 });
  }
  for (const fixture of dump.fixtures) {
    if (fixture.homeGoals === null || fixture.awayGoals === null) continue;
    const home = rows.get(fixture.homeId);
    const away = rows.get(fixture.awayId);
    if (!home || !away) continue;
    home.played += 1;
    away.played += 1;
    home.gf += fixture.homeGoals;
    home.ga += fixture.awayGoals;
    away.gf += fixture.awayGoals;
    away.ga += fixture.homeGoals;
    if (fixture.homeGoals > fixture.awayGoals) {
      home.pts += 3;
      home.w += 1;
      away.l += 1;
    } else if (fixture.homeGoals < fixture.awayGoals) {
      away.pts += 3;
      away.w += 1;
      home.l += 1;
    } else {
      home.pts += 1;
      away.pts += 1;
      home.d += 1;
      away.d += 1;
    }
  }
  for (const row of rows.values()) row.gd = row.gf - row.ga;
  const name = new Map(dump.clubs.map((club) => [club.id, club.name]));
  return [...rows.values()].sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return (name.get(a.clubId) ?? "").localeCompare(name.get(b.clubId) ?? "", "pt");
  });
}

export function scorersOf(dump: LeagueDump): ScorerRow[] {
  const map = new Map<string, ScorerRow>();
  for (const fixture of dump.fixtures) {
    for (const goal of fixture.scorers) {
      const row = map.get(goal.playerId) ?? { playerId: goal.playerId, clubId: goal.clubId, goals: 0 };
      row.goals += 1;
      map.set(goal.playerId, row);
    }
  }
  return [...map.values()].sort((a, b) => b.goals - a.goals || playerName(a.playerId).localeCompare(playerName(b.playerId), "pt"));
}

function playerName(id: string): string {
  return legendById.get(id)?.name ?? id;
}

export function playedFixtures(dump: LeagueDump): Fixture[] {
  return dump.fixtures.filter((fixture) => fixture.homeGoals !== null);
}

export function nextRoundNumber(dump: LeagueDump): number | null {
  const pending = dump.fixtures.find((fixture) => fixture.homeGoals === null);
  return pending ? pending.round : null;
}

export function roundFixtures(dump: LeagueDump, round: number): Fixture[] {
  return dump.fixtures.filter((fixture) => fixture.round === round);
}

export function clubById(dump: LeagueDump, id: string): Club | undefined {
  return dump.clubs.find((club) => club.id === id) ?? dump.guests?.find((club) => club.id === id);
}

export function clubOfPlayer(dump: LeagueDump, playerId: string): Club | undefined {
  return dump.clubs.find((club) => club.playerId === playerId);
}

export function ownedPlayers(dump: LeagueDump): Set<string> {
  const ids = new Set<string>();
  for (const club of [...dump.clubs, ...(dump.guests ?? [])]) for (const id of rosterIds(club)) ids.add(id);
  return ids;
}

export function ownedCoaches(dump: LeagueDump): Set<string> {
  const ids = new Set<string>();
  for (const club of [...dump.clubs, ...(dump.guests ?? [])]) if (club.coachId) ids.add(club.coachId);
  return ids;
}

export function rateClub(club: Club): TeamRating {
  return rateSquad({ playerId: club.id, formationId: club.formationId, slots: club.slots, coachId: club.coachId });
}

export function playerPicks(dump: LeagueDump): number {
  return dump.clubs.length * squadCap(dump.settings);
}

export function turnClubId(dump: LeagueDump): string | null {
  if (dump.phase !== "draft" || !dump.order.length) return null;
  const players = playerPicks(dump);
  const index = dump.pickIndex < players ? dump.pickIndex : dump.pickIndex - players;
  return snakePlayerId(dump.order, index);
}

export function draftingCoach(dump: LeagueDump): boolean {
  return dump.phase === "draft" && dump.pickIndex >= playerPicks(dump);
}

export function slotsLeft(club: Club, settings: LeagueDump["settings"], coachTurn: boolean): number {
  const playersLeft = Math.max(0, squadCap(settings) - rosterCount(club));
  const coachLeft = club.coachId ? 0 : 1;
  if (coachTurn) return Math.max(0, coachLeft - 1);
  return Math.max(0, playersLeft - 1) + coachLeft;
}

function rosterCount(club: Club): number {
  return rosterIds(club).length;
}

function sumCheapest(values: number[], count: number, floor: number): number {
  let sum = 0;
  for (let index = 0; index < count; index++) sum += values[index] ?? floor;
  return sum;
}

/** Quanto custa fechar com este nome. Null se a compra deixa o elenco sem saída. */
export function signingPrice(club: Club, dump: LeagueDump, id: string, coachTurn: boolean): number | null {
  const full = coachTurn ? coachValue(coachById.get(id) ?? { peak: 0 }) : playerValue(legendById.get(id) ?? { peak: 0, positions: [] });
  if (!full) return null;
  if (spendRoom(club, dump, full, coachTurn, id)) return full;
  const left = coachTurn ? (club.coachId ? 0 : 1) : Math.max(1, squadCap(dump.settings) - rosterCount(club));
  const owned = coachTurn ? ownedCoaches(dump) : ownedPlayers(dump);
  const bargains = (coachTurn
    ? coaches.filter((person) => !owned.has(person.id)).map((person) => ({ id: person.id, value: coachValue(person) }))
    : legends.filter((person) => !owned.has(person.id)).map((person) => ({ id: person.id, value: playerValue(person) }))
  )
    .sort((a, b) => a.value - b.value)
    .slice(0, left);
  if (!bargains.some((person) => person.id === id)) return null;
  return Math.min(full, club.budget);
}

/** Dá para pagar este nome e ainda fechar o elenco com quem sobrou de mais barato. */
export function spendRoom(club: Club, dump: LeagueDump, price: number, coachTurn: boolean, excludeId?: string): boolean {
  const playersAfter = coachTurn ? Math.max(0, squadCap(dump.settings) - rosterCount(club)) : Math.max(0, squadCap(dump.settings) - rosterCount(club) - 1);
  const coachAfter = club.coachId || coachTurn ? 0 : 1;
  const ownedP = ownedPlayers(dump);
  const ownedC = ownedCoaches(dump);
  if (excludeId) {
    ownedP.add(excludeId);
    ownedC.add(excludeId);
  }
  const playerPrices = legends.filter((legend) => !ownedP.has(legend.id)).map((legend) => playerValue(legend)).sort((a, b) => a - b);
  const coachPrices = coaches.filter((coach) => !ownedC.has(coach.id)).map((coach) => coachValue(coach)).sort((a, b) => a - b);
  const need = sumCheapest(playerPrices, playersAfter, MIN_PLAYER_VALUE) + sumCheapest(coachPrices, coachAfter, MIN_COACH_VALUE);
  return club.budget - price >= need;
}

export function topNames(club: Club, count: number): string[] {
  return rosterIds(club)
    .map((id) => legendById.get(id))
    .filter((legend): legend is NonNullable<typeof legend> => Boolean(legend))
    .sort((a, b) => playerValue(b) - playerValue(a))
    .slice(0, count)
    .map((legend) => legend.name);
}

export function coachPeak(club: Club): number {
  return club.coachId ? (coachById.get(club.coachId)?.peak ?? 84) : 84;
}

export function coachCost(club: Club): number {
  const coach = club.coachId ? coachById.get(club.coachId) : undefined;
  return coach ? coachValue(coach) : 0;
}

export interface MatchPreview {
  opponent: string;
  home: boolean;
  team: number;
  mine: number;
  weak: string;
  form: string;
}

/** O que o adversário mostrou até aqui: nota, ponto fraco e os últimos resultados. */
export function matchPreview(dump: LeagueDump, clubId: string): MatchPreview | null {
  const next = dump.fixtures.find((fixture) => fixture.homeGoals === null && (fixture.homeId === clubId || fixture.awayId === clubId));
  const me = clubById(dump, clubId);
  if (!next || !me) return null;
  const foe = clubById(dump, next.homeId === clubId ? next.awayId : next.homeId);
  if (!foe) return null;
  const rating = rateClub(foe);
  const lines = [
    ["defesa", rating.def],
    ["meio", rating.mid],
    ["ataque", rating.att],
    ["gol", rating.gk],
  ] as const;
  const weak = [...lines].sort((a, b) => a[1] - b[1])[0][0];
  const recent = dump.fixtures
    .filter((fixture) => fixture.homeGoals !== null && (fixture.homeId === foe.id || fixture.awayId === foe.id))
    .slice(-5)
    .map((fixture) => {
      const home = fixture.homeId === foe.id;
      const gf = home ? fixture.homeGoals ?? 0 : fixture.awayGoals ?? 0;
      const ga = home ? fixture.awayGoals ?? 0 : fixture.homeGoals ?? 0;
      return gf > ga ? "V" : gf === ga ? "E" : "D";
    })
    .join(" ");
  return {
    opponent: foe.name,
    home: next.homeId === clubId,
    team: rating.team,
    mine: rateClub(me).team,
    weak: rating.weaknesses[0] ?? weak,
    form: recent || "sem jogos",
  };
}
