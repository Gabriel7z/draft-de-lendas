import { hashSeed, mulberry32 } from "../simulate";
import { dealSquads, makeCpuClub, playerName, rosterIds } from "./clubs";
import { FICTIONAL_CLUBS } from "./clubs";
import { settleMatchday } from "./career";
import { lineCpu } from "./cpu";
import { nextId, remember } from "./market";
import { playStandalone } from "./round";
import { adjustedRating } from "./career";
import type { Club, ClubInput, CupRoundName, CupState, KnockoutTie, LeagueDump, LibFixture, LibState } from "./types";

/** Cores de camisa conhecidas na América do Sul. Os nomes são inventados. */
export const CONTINENTAL: ClubInput[] = [
  { name: "Marea Azul", short: "MAZ", primary: "#0d47a1", secondary: "#f2c200" },
  { name: "Puerto Alto", short: "PAL", primary: "#f7f7f7", secondary: "#d00000" },
  { name: "Carbonero", short: "CBN", primary: "#f2c200", secondary: "#111111" },
  { name: "Puerto Tricolor", short: "PTR", primary: "#f4f7f2", secondary: "#0033a0" },
  { name: "Cumbre Blanca", short: "CBL", primary: "#f7f7f7", secondary: "#111111" },
  { name: "Andes Rojo", short: "ARO", primary: "#c8102e", secondary: "#f4f4f4" },
  { name: "Costa Verde", short: "CVE", primary: "#0b6b3a", secondary: "#f4f7f2" },
  { name: "Sierra Negra", short: "SNE", primary: "#111111", secondary: "#f2c200" },
  { name: "Caleta Sur", short: "CSU", primary: "#0a3d91", secondary: "#f4f7fb" },
  { name: "Pampa Dorada", short: "PDO", primary: "#e6c27a", secondary: "#1a1a1a" },
  { name: "Cordilheira FC", short: "CDF", primary: "#6e2135", secondary: "#f4f1e8" },
  { name: "Litoral Norte", short: "LNO", primary: "#007a33", secondary: "#f4f7f2" },
];

const ORDER: CupRoundName[] = ["oitavas", "quartas", "semi", "final"];

function shuffle(ids: string[], seed: string): string[] {
  const rnd = mulberry32(hashSeed(seed));
  const list = [...ids];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function findClub(dump: LeagueDump, id: string): Club | undefined {
  return dump.clubs.find((club) => club.id === id) ?? dump.guests?.find((club) => club.id === id);
}

function spawnGuests(dump: LeagueDump, templates: ClubInput[], role: string): Club[] {
  const used = new Set([...dump.clubs, ...(dump.guests ?? [])].flatMap((club) => rosterIds(club)));
  const coaches = new Set([...dump.clubs, ...(dump.guests ?? [])].map((club) => club.coachId).filter((id): id is string => Boolean(id)));
  const clubs = templates.map((template) => {
    const club = makeCpuClub(template, nextId(dump, "g"), 2);
    club.guest = true;
    club.manager = role;
    club.budget = 80;
    return club;
  });
  dealSquads(clubs, 13, new Set([...used, ...coaches]));
  dump.guests = [...(dump.guests ?? []), ...clubs];
  return clubs;
}

function pair(round: CupRoundName, ids: string[], serial: number): KnockoutTie[] {
  const ties: KnockoutTie[] = [];
  for (let index = 0; index + 1 < ids.length; index += 2) {
    ties.push({
      id: `k${serial + index}`,
      round,
      homeId: ids[index],
      awayId: ids[index + 1],
      leg: 0,
      h1: null,
      a1: null,
      h2: null,
      a2: null,
      pens: "",
      winnerId: "",
    });
  }
  return ties;
}

export function ensureCompetitions(dump: LeagueDump) {
  if (dump.phase === "lobby" || dump.phase === "draft") return;
  dump.guests = dump.guests ?? [];
  if (!dump.copa) dump.copa = buildCopa(dump);
  if (!dump.lib && dump.season > 1 && (dump.libQualified ?? []).length >= 2) dump.lib = buildLib(dump);
}

function buildCopa(dump: LeagueDump): CupState {
  const league = [...dump.clubs];
  const human = league.find((club) => club.controller === "human");
  const others = league.filter((club) => club !== human);
  const size = dump.mode === "friends" ? 8 : 16;
  const cap = dump.mode === "friends" ? size : Math.min(8, league.length);
  const fromLeague = [human, ...others].filter((club): club is Club => Boolean(club)).slice(0, cap);
  const need = size - fromLeague.length;
  const taken = new Set(league.map((club) => club.name));
  const pool = FICTIONAL_CLUBS.filter((club) => !taken.has(club.name)).slice(0, need);
  const guests = spawnGuests(dump, pool, pool.length > 4 ? "Série B" : "Convidado");
  guests.forEach((club, index) => {
    club.manager = index < Math.ceil(guests.length / 2) ? "Série B" : "Convidado";
  });
  const ids = shuffle([...fromLeague, ...guests].map((club) => club.id), `${dump.code}|copa|${dump.season}`);
  const round: CupRoundName = ids.length >= 16 ? "oitavas" : "quartas";
  return { name: "Copa do Brasil", ties: pair(round, ids, 1), draw: ids };
}

function buildLib(dump: LeagueDump): LibState {
  const qualified = (dump.libQualified ?? []).map((id) => findClub(dump, id)).filter((club): club is Club => Boolean(club));
  const size = dump.mode === "friends" ? 8 : 16;
  const need = Math.max(0, size - qualified.length);
  const taken = new Set([...dump.clubs, ...(dump.guests ?? [])].map((club) => club.name));
  const templates = CONTINENTAL.filter((club) => !taken.has(club.name)).slice(0, need);
  const guests = spawnGuests(dump, templates, "Libertadores");
  const ids = shuffle([...qualified, ...guests].map((club) => club.id), `${dump.code}|lib|${dump.season}`);
  const groups: LibState["groups"] = [];
  const width = 4;
  for (let index = 0; index < ids.length; index += width) {
    const slice = ids.slice(index, index + width);
    if (slice.length === width) groups.push({ name: String.fromCharCode(65 + groups.length), clubIds: slice });
  }
  const fixtures: LibFixture[] = [];
  const days: Array<[number, number]> = [
    [0, 1],
    [2, 3],
    [0, 2],
    [1, 3],
    [0, 3],
    [1, 2],
  ];
  groups.forEach((group) => {
    days.forEach((pairIds, day) => {
      const home = group.clubIds[pairIds[0]];
      const away = group.clubIds[pairIds[1]];
      if (home && away) fixtures.push({ round: Math.floor(day / 2) + 1, homeId: home, awayId: away, homeGoals: null, awayGoals: null });
    });
  });
  return { groups, fixtures, stage: "groups", ties: [], groupDay: 0 };
}

function pens(seed: string, home: number, away: number): [number, number, string] {
  const rnd = mulberry32(hashSeed(seed));
  let h = 0;
  let a = 0;
  for (let shot = 0; shot < 5; shot += 1) {
    if (rnd() < 0.68 + home / 500) h += 1;
    if (rnd() < 0.68 + away / 500) a += 1;
  }
  let extra = 0;
  while (h === a && extra < 6) {
    const hs = rnd() < 0.68 + home / 500;
    const as = rnd() < 0.68 + away / 500;
    if (hs && !as) h += 1;
    else if (as && !hs) a += 1;
    extra += 1;
  }
  if (h === a) h += 1;
  return [h, a, `${h}-${a}`];
}

function playTieLeg(dump: LeagueDump, tie: KnockoutTie, label: string): string {
  const home = findClub(dump, tie.homeId);
  const away = findClub(dump, tie.awayId);
  if (!home || !away) {
    tie.winnerId = tie.homeId;
    tie.leg = 2;
    return "";
  }
  const first = tie.leg === 0;
  const host = first ? home : away;
  const visitor = first ? away : home;
  const fixture = playStandalone(dump, host, visitor, dump.playedRounds);
  settleMatchday(dump, [fixture], false);
  const hostGoals = fixture.homeGoals ?? 0;
  const visitorGoals = fixture.awayGoals ?? 0;
  if (first) {
    tie.h1 = hostGoals;
    tie.a1 = visitorGoals;
    tie.leg = 1;
    return `${label}: ${host.name} ${hostGoals} a ${visitorGoals} ${visitor.name}.`;
  }
  tie.h2 = visitorGoals;
  tie.a2 = hostGoals;
  tie.leg = 2;
  const aggH = (tie.h1 ?? 0) + (tie.h2 ?? 0);
  const aggA = (tie.a1 ?? 0) + (tie.a2 ?? 0);
  let winner = aggH === aggA ? "" : aggH > aggA ? home.id : away.id;
  let extra = `${label}, volta: ${host.name} ${hostGoals} a ${visitorGoals} ${visitor.name}. Agregado ${aggH} a ${aggA}.`;
  if (!winner) {
    const shot = pens(`${dump.code}|pen|${dump.season}|${tie.id}`, adjustedRating(home).team, adjustedRating(away).team);
    tie.pens = shot[2];
    winner = shot[0] > shot[1] ? home.id : away.id;
    extra += ` Pênaltis ${shot[2]}.`;
  }
  tie.winnerId = winner;
  const name = findClub(dump, winner)?.name ?? "O vencedor";
  return `${extra} ${name} passa.`;
}

function currentRound(ties: KnockoutTie[]): CupRoundName | null {
  for (const name of ORDER) {
    if (ties.some((tie) => tie.round === name && !tie.winnerId)) return name;
  }
  return null;
}

function advance(dump: LeagueDump, ties: KnockoutTie[], serial: number): KnockoutTie[] {
  const round = currentRound(ties);
  if (round) return ties;
  const last = ORDER.filter((name) => ties.some((tie) => tie.round === name)).pop();
  if (!last) return ties;
  const winners = ties.filter((tie) => tie.round === last && tie.winnerId).map((tie) => tie.winnerId);
  if (winners.length < 2) return ties;
  const next = ORDER[ORDER.indexOf(last) + 1];
  if (!next) return ties;
  return [...ties, ...pair(next, winners, serial)];
}

function crown(dump: LeagueDump, title: string, winnerId: string, prize: number) {
  const winner = findClub(dump, winnerId);
  if (!winner || dump.honours?.some((honour) => honour.season === dump.season && honour.title === title)) return;
  if (!winner.guest) winner.budget += prize;
  dump.honours = [...(dump.honours ?? []), { season: dump.season, title, winner: winner.name }];
  remember(dump, "compra", `${winner.name} conquista a ${title}.`);
  const human = dump.clubs.find((club) => club.controller === "human");
  if (human) {
    const text = winner.id === human.id ? `O ${human.name} fica com a ${title}. A premiação de ${prize} entrou no caixa.` : `${winner.name} ficou com a ${title}.`;
    human.mail = [{ id: nextId(dump, "m"), text }, ...(human.mail ?? [])].slice(0, 8);
  }
}

function stepCopa(dump: LeagueDump): string {
  const copa = dump.copa;
  if (!copa) return "";
  const round = currentRound(copa.ties);
  if (!round) {
    const champion = [...copa.ties].reverse().find((tie) => tie.winnerId && tie.round === "final");
    if (champion) crown(dump, "Copa do Brasil", champion.winnerId, 90);
    return "";
  }
  const lines: string[] = [];
  for (const tie of copa.ties.filter((item) => item.round === round && !item.winnerId)) {
    const line = playTieLeg(dump, tie, "Copa do Brasil");
    if (line) lines.push(line);
  }
  copa.ties = advance(dump, copa.ties, copa.ties.length + 3);
  const done = currentRound(copa.ties);
  if (!done) {
    const champion = [...copa.ties].reverse().find((tie) => tie.round === "final" && tie.winnerId);
    if (champion) crown(dump, "Copa do Brasil", champion.winnerId, 90);
  }
  return lines.slice(0, 3).join(" ");
}

function groupTable(fixtures: LibFixture[], ids: string[]) {
  const rows = new Map(ids.map((id) => [id, { id, pts: 0, gd: 0, gf: 0 }]));
  for (const fixture of fixtures) {
    if (fixture.homeGoals === null || fixture.awayGoals === null) continue;
    const home = rows.get(fixture.homeId);
    const away = rows.get(fixture.awayId);
    if (!home || !away) continue;
    home.gf += fixture.homeGoals;
    away.gf += fixture.awayGoals;
    home.gd += fixture.homeGoals - fixture.awayGoals;
    away.gd += fixture.awayGoals - fixture.homeGoals;
    if (fixture.homeGoals > fixture.awayGoals) home.pts += 3;
    else if (fixture.homeGoals < fixture.awayGoals) away.pts += 3;
    else {
      home.pts += 1;
      away.pts += 1;
    }
  }
  return [...rows.values()].sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf);
}

function stepLib(dump: LeagueDump): string {
  const lib = dump.lib;
  if (!lib || lib.stage === "done") return "";
  if (lib.stage === "groups") {
    const day = lib.groupDay + 1;
    const lines: string[] = [];
    for (const fixture of lib.fixtures.filter((item) => item.round === day && item.homeGoals === null)) {
      const home = findClub(dump, fixture.homeId);
      const away = findClub(dump, fixture.awayId);
      if (!home || !away) continue;
      const played = playStandalone(dump, home, away, dump.playedRounds);
      settleMatchday(dump, [played], false);
      fixture.homeGoals = played.homeGoals;
      fixture.awayGoals = played.awayGoals;
      lines.push(`Libertadores: ${home.name} ${played.homeGoals} a ${played.awayGoals} ${away.name}.`);
    }
    lib.groupDay = day;
    if (lib.groupDay >= 3) {
      const qualified: string[] = [];
      for (const group of lib.groups) qualified.push(...groupTable(lib.fixtures, group.clubIds).slice(0, 2).map((row) => row.id));
      const crossed: string[] = [];
      if (lib.groups.length >= 4) {
        for (let index = 0; index < lib.groups.length; index += 2) {
          const left = groupTable(lib.fixtures, lib.groups[index].clubIds);
          const right = groupTable(lib.fixtures, lib.groups[index + 1].clubIds);
          crossed.push(left[0].id, right[1].id, right[0].id, left[1].id);
        }
      } else {
        for (const group of lib.groups) crossed.push(...groupTable(lib.fixtures, group.clubIds).slice(0, 2).map((row) => row.id));
      }
      lib.ties = pair(lib.groups.length >= 4 ? "quartas" : "semi", crossed.length ? crossed : qualified, 40);
      lib.stage = lib.groups.length >= 4 ? "qf" : "sf";
    }
    return lines.slice(0, 2).join(" ");
  }
  const round = currentRound(lib.ties);
  if (!round) {
    const champion = [...lib.ties].reverse().find((tie) => tie.round === "final" && tie.winnerId);
    if (champion) {
      crown(dump, "Libertadores", champion.winnerId, 140);
      lib.stage = "done";
    }
    return "";
  }
  const lines: string[] = [];
  for (const tie of lib.ties.filter((item) => item.round === round && !item.winnerId)) {
    const line = playTieLeg(dump, tie, "Libertadores");
    if (line) lines.push(line);
  }
  lib.ties = advance(dump, lib.ties, lib.ties.length + 50);
  if (!currentRound(lib.ties)) {
    const champion = [...lib.ties].reverse().find((tie) => tie.round === "final" && tie.winnerId);
    if (champion) {
      crown(dump, "Libertadores", champion.winnerId, 140);
      lib.stage = "done";
    }
  } else {
    const active = currentRound(lib.ties);
    lib.stage = active === "final" ? "final" : active === "semi" ? "sf" : "qf";
  }
  return lines.slice(0, 2).join(" ");
}

/** Uma fatia da Copa e da Libertadores. No fim da liga, completa o que faltou. */
export function stepCompetitions(dump: LeagueDump, seasonOver: boolean): string {
  ensureCompetitions(dump);
  for (const club of dump.guests ?? []) lineCpu(club);
  const due = seasonOver || (dump.playedRounds > 0 && dump.playedRounds % 4 === 0);
  if (!due && !seasonOver) return "";
  const lines: string[] = [];
  const laps = seasonOver ? 16 : 1;
  for (let lap = 0; lap < laps; lap += 1) {
    const copa = stepCopa(dump);
    const lib = dump.lib ? stepLib(dump) : "";
    if (copa) lines.push(copa);
    if (lib) lines.push(lib);
    if (!seasonOver) break;
    const copaOpen = dump.copa ? currentRound(dump.copa.ties) : null;
    const libOpen = dump.lib && dump.lib.stage !== "done";
    if (!copaOpen && !libOpen) break;
  }
  return lines.filter(Boolean).slice(-2).join(" ");
}

export function groupRows(dump: LeagueDump, ids: string[]) {
  const fixtures = dump.lib?.fixtures ?? [];
  return groupTable(fixtures, ids).map((row) => ({ ...row, name: findClub(dump, row.id)?.name ?? row.id }));
}
