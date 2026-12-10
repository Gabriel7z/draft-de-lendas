import type { Fixture } from "./types";

const BYE = "";

/**
 * Pontos corridos. Turno 2 espelha o mando.
 * Com número ímpar de clubes, alguém folga a cada rodada.
 */
export function buildCalendar(clubIds: string[], turns: 1 | 2): Fixture[] {
  const list = [...clubIds];
  if (list.length < 2) return [];
  if (list.length % 2 === 1) list.push(BYE);
  const n = list.length;
  const half = n / 2;
  const fixed = list[0];
  let rest = list.slice(1);
  const first: Array<[string, string]>[] = [];
  for (let round = 0; round < n - 1; round++) {
    const row = [fixed, ...rest];
    const pairs: Array<[string, string]> = [];
    for (let i = 0; i < half; i++) {
      let home = row[i];
      let away = row[n - 1 - i];
      if ((round + i) % 2 === 1) [home, away] = [away, home];
      pairs.push([home, away]);
    }
    first.push(pairs);
    rest = [rest[rest.length - 1], ...rest.slice(0, -1)];
  }
  const legs = turns === 2 ? [...first, ...first.map((pairs) => pairs.map(([home, away]) => [away, home] as [string, string]))] : first;
  const fixtures: Fixture[] = [];
  legs.forEach((pairs, index) => {
    for (const [home, away] of pairs) {
      if (!home || !away) continue;
      fixtures.push({ round: index + 1, homeId: home, awayId: away, homeGoals: null, awayGoals: null, scorers: [] });
    }
  });
  return fixtures;
}

export function totalRounds(fixtures: Fixture[]): number {
  return fixtures.reduce((max, fixture) => Math.max(max, fixture.round), 0);
}
