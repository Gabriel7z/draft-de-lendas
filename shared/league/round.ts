import { bandOf } from "../formations";
import { coachById } from "../data/coaches";
import { legendById } from "../legends";
import { hashSeed, mulberry32, playMatch } from "../simulate";
import { ratingConfig } from "../config";
import { PRIZE_DRAW, PRIZE_LOSS, PRIZE_WIN } from "./config";
import { coachName, playerName } from "./clubs";
import { adjustedRating } from "./career";
import { rateClub } from "./view";
import type { Club, Fixture, LeagueDump, ScorerEvent } from "./types";

function goalsOf(club: Club, goals: number, rnd: () => number): ScorerEvent[] {
  const xi = club.slots
    .map((id) => (id ? legendById.get(id) : undefined))
    .filter((legend): legend is NonNullable<typeof legend> => Boolean(legend));
  if (!xi.length || goals <= 0) return [];
  const weights = xi.map((legend) => {
    const band = bandOf(legend.positions[0]);
    const factor = band === "att" ? 1 : band === "mid" ? 0.42 : band === "def" ? 0.12 : 0.02;
    return Math.max(1, legend.peak * factor);
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const scorers: ScorerEvent[] = [];
  for (let goal = 0; goal < goals; goal++) {
    let ticket = rnd() * total;
    let index = 0;
    for (let i = 0; i < weights.length; i++) {
      ticket -= weights[i];
      if (ticket <= 0) {
        index = i;
        break;
      }
    }
    scorers.push({ playerId: xi[index].id, clubId: club.id });
  }
  return scorers;
}

export function prizeFor(homeGoals: number, awayGoals: number, side: "home" | "away"): number {
  const mine = side === "home" ? homeGoals : awayGoals;
  const theirs = side === "home" ? awayGoals : homeGoals;
  if (mine > theirs) return PRIZE_WIN;
  if (mine === theirs) return PRIZE_DRAW;
  return PRIZE_LOSS;
}

function clubMap(dump: LeagueDump): Map<string, Club> {
  return new Map([...dump.clubs, ...(dump.guests ?? [])].map((item) => [item.id, item]));
}

function playFixture(dump: LeagueDump, fixture: Fixture, home: Club, away: Club) {
  const homeRating = adjustedRating(home);
  const awayRating = adjustedRating(away);
  const homeCoach = home.coachId ? (coachById.get(home.coachId)?.peak ?? ratingConfig.coachBaseline) : ratingConfig.coachBaseline;
  const awayCoach = away.coachId ? (coachById.get(away.coachId)?.peak ?? ratingConfig.coachBaseline) : ratingConfig.coachBaseline;
  const seed = [
    dump.code,
    dump.season,
    fixture.round,
    home.id,
    away.id,
    home.formationId,
    away.formationId,
    home.slots.join(","),
    away.slots.join(","),
    home.coachId ?? "",
    away.coachId ?? "",
  ].join("|");
  const rnd = mulberry32(hashSeed(seed));
  const match = playMatch(homeRating, awayRating, homeCoach, awayCoach, rnd);
  fixture.homeGoals = match.homeGoals;
  fixture.awayGoals = match.awayGoals;
  fixture.scorers = [...goalsOf(home, match.homeGoals, rnd), ...goalsOf(away, match.awayGoals, rnd)];
  home.budget += prizeFor(match.homeGoals, match.awayGoals, "home");
  away.budget += prizeFor(match.homeGoals, match.awayGoals, "away");
}

/** Joga os jogos ainda em aberto de uma rodada. A semente inclui elenco, formação e técnico. */
export function playRoundFixtures(dump: LeagueDump, round: number): Fixture[] {
  const club = clubMap(dump);
  const played: Fixture[] = [];
  for (const fixture of dump.fixtures) {
    if (fixture.round !== round || fixture.homeGoals !== null) continue;
    const home = club.get(fixture.homeId);
    const away = club.get(fixture.awayId);
    if (!home || !away) continue;
    playFixture(dump, fixture, home, away);
    played.push(fixture);
  }
  return played;
}

/** Jogo avulso de copa. A semente segue a mesma regra da liga. */
export function playStandalone(dump: LeagueDump, home: Club, away: Club, round: number): Fixture {
  const fixture: Fixture = { round, homeId: home.id, awayId: away.id, homeGoals: null, awayGoals: null, scorers: [] };
  playFixture(dump, fixture, home, away);
  return fixture;
}

export function narrateRound(dump: LeagueDump, round: number, played: Fixture[]): string {
  const name = new Map(dump.clubs.map((club) => [club.id, club.name]));
  const lines = played.map((fixture) => {
    const home = name.get(fixture.homeId) ?? "Casa";
    const away = name.get(fixture.awayId) ?? "Visitante";
    const verb = fixture.homeGoals === fixture.awayGoals ? "empatou com" : (fixture.homeGoals ?? 0) > (fixture.awayGoals ?? 0) ? "venceu" : "perdeu para";
    const scorer = fixture.scorers[0] ? ` ${playerName(fixture.scorers[0].playerId)} marcou.` : "";
    const lance = fixture.events?.[0] ? ` ${fixture.events[0]}` : "";
    return `${home} ${fixture.homeGoals} a ${fixture.awayGoals} ${away}: ${home} ${verb} ${away}.${scorer}${lance}`;
  });
  const table = [...dump.clubs].map((club) => club.name);
  const leaderId = leaderOf(dump);
  const leader = leaderId ? name.get(leaderId) : table[0];
  const scorerLine = topScorerLine(dump);
  const upset = played.find((fixture) => {
    const home = dump.clubs.find((club) => club.id === fixture.homeId);
    const away = dump.clubs.find((club) => club.id === fixture.awayId);
    if (!home || !away || fixture.homeGoals === null || fixture.awayGoals === null) return false;
    const gap = rateClub(home).team - rateClub(away).team;
    return (gap >= 4 && fixture.homeGoals < fixture.awayGoals) || (gap <= -4 && fixture.homeGoals > fixture.awayGoals);
  });
  const paragraphs = [`Rodada ${round}. ${lines.join(" ")}`];
  paragraphs.push(`${leader ?? "Alguém"} lidera a tabela.${scorerLine ? ` ${scorerLine}` : ""} Vitória rende ${PRIZE_WIN}, empate ${PRIZE_DRAW}, derrota ${PRIZE_LOSS}.`);
  if (upset) {
    const home = name.get(upset.homeId);
    const away = name.get(upset.awayId);
    paragraphs.push(`Zebra na rodada: ${home} ${upset.homeGoals} a ${upset.awayGoals} ${away}. O papel não obrigou a bola.`);
  }
  return paragraphs.join("\n\n");
}

function leaderOf(dump: LeagueDump): string | null {
  const rows = new Map<string, { pts: number; gd: number; gf: number }>();
  for (const club of dump.clubs) rows.set(club.id, { pts: 0, gd: 0, gf: 0 });
  for (const fixture of dump.fixtures) {
    if (fixture.homeGoals === null || fixture.awayGoals === null) continue;
    const home = rows.get(fixture.homeId);
    const away = rows.get(fixture.awayId);
    if (!home || !away) continue;
    home.gf += fixture.homeGoals;
    home.gd += fixture.homeGoals - fixture.awayGoals;
    away.gf += fixture.awayGoals;
    away.gd += fixture.awayGoals - fixture.homeGoals;
    if (fixture.homeGoals > fixture.awayGoals) home.pts += 3;
    else if (fixture.homeGoals < fixture.awayGoals) away.pts += 3;
    else {
      home.pts += 1;
      away.pts += 1;
    }
  }
  return [...rows.entries()].sort((a, b) => b[1].pts - a[1].pts || b[1].gd - a[1].gd || b[1].gf - a[1].gf)[0]?.[0] ?? null;
}

function topScorerLine(dump: LeagueDump): string {
  const goals = new Map<string, number>();
  for (const fixture of dump.fixtures) {
    for (const scorer of fixture.scorers) goals.set(scorer.playerId, (goals.get(scorer.playerId) ?? 0) + 1);
  }
  const top = [...goals.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!top) return "";
  return `${playerName(top[0])} lidera a artilharia, com ${top[1]} gol${top[1] === 1 ? "" : "s"}.`;
}

export function seasonNote(dump: LeagueDump, champion: string, relegated: string[]): string {
  const drop = relegated.length ? ` Caem: ${relegated.join(", ")}.` : "";
  return `Fim da temporada ${dump.season}. ${champion} fica com a taça.${drop} O técnico de cada campeão entra na história do clube: ${coachName(dump.clubs.find((club) => club.name === champion)?.coachId ?? null)} comandou o título.`;
}
