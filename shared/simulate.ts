import { ratingConfig } from "./config";
import type { Results, SimMatch, TableRow, TeamRating } from "./types";

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/** Poisson com o gerador da sala. O mesmo semente dá o mesmo placar em todo celular. */
export function poisson(lambda: number, rnd: () => number): number {
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= rnd();
    if (k > 12) break;
  } while (p > limit);
  return k - 1;
}

export function expectedGoals(attack: number, mid: number, oppDef: number, oppGk: number, oppMid: number, coach: number): number {
  const safe = (n: number, fallback: number) => (n > 0 ? n : fallback);
  const att = safe(attack, 75);
  const md = safe(mid, 78);
  const def = safe(oppDef, 78);
  const gk = safe(oppGk, 80);
  const opp = safe(oppMid, 78);
  const x =
    1.22 *
    (att / 86) *
    (86 / def) *
    (88 / gk) *
    Math.pow(md / opp, 0.4) *
    (1 + (coach - ratingConfig.coachBaseline) / 400);
  return clamp(x, 0.35, 3.5);
}

export function playMatch(
  home: TeamRating,
  away: TeamRating,
  homeCoach: number,
  awayCoach: number,
  rnd: () => number,
): SimMatch {
  const homeXg = expectedGoals(home.att, home.mid, away.def, away.gk, away.mid, homeCoach);
  const awayXg = expectedGoals(away.att, away.mid, home.def, home.gk, home.mid, awayCoach);
  return {
    homeId: home.playerId,
    awayId: away.playerId,
    homeGoals: poisson(homeXg, rnd),
    awayGoals: poisson(awayXg, rnd),
  };
}

export function standings(playerIds: string[], matches: SimMatch[]): TableRow[] {
  const rows = new Map<string, TableRow>();
  for (const id of playerIds) rows.set(id, { playerId: id, pts: 0, gf: 0, ga: 0, gd: 0, played: 0 });
  for (const match of matches) {
    const home = rows.get(match.homeId)!;
    const away = rows.get(match.awayId)!;
    home.played += 1;
    away.played += 1;
    home.gf += match.homeGoals;
    home.ga += match.awayGoals;
    away.gf += match.awayGoals;
    away.ga += match.homeGoals;
    if (match.homeGoals > match.awayGoals) home.pts += 3;
    else if (match.homeGoals < match.awayGoals) away.pts += 3;
    else {
      home.pts += 1;
      away.pts += 1;
    }
  }
  for (const row of rows.values()) row.gd = row.gf - row.ga;
  return [...rows.values()];
}

export function buildResults(
  ratings: TeamRating[],
  coachPeaks: Map<string, number>,
  seedText: string,
  nicknames: Map<string, string>,
): Results {
  const seed = hashSeed(seedText);
  const rnd = mulberry32(seed);
  const ids = ratings.map((r) => r.playerId);
  const byId = new Map(ratings.map((r) => [r.playerId, r]));
  const matches: SimMatch[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      matches.push(
        playMatch(
          byId.get(ids[i])!,
          byId.get(ids[j])!,
          coachPeaks.get(ids[i]) ?? ratingConfig.coachBaseline,
          coachPeaks.get(ids[j]) ?? ratingConfig.coachBaseline,
          rnd,
        ),
      );
    }
  }
  const table = standings(ids, matches);
  const ranking = [...ids].sort((a, b) => compareTeams(a, b, byId, table, nicknames));
  const simWinnerId = [...table].sort((a, b) => compareTable(a, b, byId, nicknames))[0]?.playerId ?? ranking[0];
  return {
    ratings,
    ranking,
    winnerId: ranking[0],
    matches,
    table: [...table].sort((a, b) => compareTable(a, b, byId, nicknames)),
    simWinnerId,
    seed: seed.toString(16),
  };
}

function compareTeams(
  a: string,
  b: string,
  byId: Map<string, TeamRating>,
  table: TableRow[],
  nicknames: Map<string, string>,
): number {
  const ra = byId.get(a)!;
  const rb = byId.get(b)!;
  if (rb.team !== ra.team) return rb.team - ra.team;
  if (rb.squad !== ra.squad) return rb.squad - ra.squad;
  const ta = table.find((row) => row.playerId === a)!;
  const tb = table.find((row) => row.playerId === b)!;
  if (tb.pts !== ta.pts) return tb.pts - ta.pts;
  if (tb.gd !== ta.gd) return tb.gd - ta.gd;
  return (nicknames.get(a) ?? a).localeCompare(nicknames.get(b) ?? b, "pt");
}

function compareTable(
  a: TableRow,
  b: TableRow,
  byId: Map<string, TeamRating>,
  nicknames: Map<string, string>,
): number {
  if (b.pts !== a.pts) return b.pts - a.pts;
  if (b.gd !== a.gd) return b.gd - a.gd;
  if (b.gf !== a.gf) return b.gf - a.gf;
  const rb = byId.get(b.playerId)?.team ?? 0;
  const ra = byId.get(a.playerId)?.team ?? 0;
  if (rb !== ra) return rb - ra;
  return (nicknames.get(a.playerId) ?? a.playerId).localeCompare(nicknames.get(b.playerId) ?? b.playerId, "pt");
}
