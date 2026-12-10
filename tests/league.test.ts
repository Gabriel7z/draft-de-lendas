import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { coachById } from "../shared/data/coaches";
import { legendById } from "../shared/legends";
import { buildCalendar } from "../shared/league/calendar";
import { FICTIONAL_CLUBS } from "../shared/league/clubs";
import { LeagueStore } from "../shared/league/store";
import { decodeBackup, encodeBackup, MemoryLeagueStorage } from "../shared/league/storage";
import { coachValue, playerValue } from "../shared/league/value";
import { rosterIds } from "../shared/league/clubs";
import { rateClub, scorersOf, tableOf } from "../shared/league/view";
import type { ClubInput } from "../shared/league/types";

const BANNED = ["flamengo", "palmeiras", "corinthians", "são paulo", "sao paulo", "santos", "grêmio", "gremio", "internacional", "fluminense", "vasco", "botafogo", "atlético", "atletico", "cruzeiro", "bahia", "fortaleza", "athletico", "bragantino", "cuiabá", "cuiaba", "coritiba", "goiás", "goias", "juventude", "chapecoense", "ceará", "ceara", "náutico", "nautico"];

function club(name: string, short: string, primary = "#d90429"): ClubInput {
  return { name, short, primary, secondary: "#111111" };
}

describe("liga", () => {
  it("preço sobe com o pico e o atacante custa mais que o goleiro", () => {
    const barato = playerValue({ peak: 80, positions: ["CB"] });
    const caro = playerValue({ peak: 95, positions: ["CB"] });
    const ataque = playerValue({ peak: 90, positions: ["ST"] });
    const gol = playerValue({ peak: 90, positions: ["GK"] });
    assert.ok(caro > barato);
    assert.ok(ataque > gol);
    assert.ok(coachValue({ peak: 97 }) > coachValue({ peak: 84 }));
  });

  it("vinte clubes em ida e volta fecham 38 rodadas", () => {
    const ids = Array.from({ length: 20 }, (_, index) => `c${index}`);
    const fixtures = buildCalendar(ids, 2);
    assert.equal(Math.max(...fixtures.map((fixture) => fixture.round)), 38);
    for (const id of ids) {
      const games = fixtures.filter((fixture) => fixture.homeId === id || fixture.awayId === id);
      assert.equal(games.length, 38);
      assert.equal(games.filter((fixture) => fixture.homeId === id).length, 19);
    }
  });

  it("três amigos fecham elenco, proposta, compra, venda e duas rodadas", () => {
    const store = new LeagueStore(() => 1_700_000_000_000);
    const code = store.createFriends("nando", "Nando", club("Norte FC", "NOR"), { budget: 980, reserves: 3, turns: 1 }, "LIGA1");
    store.apply(code, "bia", { op: "join", manager: "Bia", club: club("Serra EC", "SER", "#007a33") });
    store.apply(code, "caio", { op: "join", manager: "Caio", club: club("Rio Clube", "RIO", "#003da5") });
    store.apply(code, "nando", { op: "start" });
    const first = store.dump(code).clubs[0];
    const maradona = playerValue(legendById.get("diego-maradona")!);
    store.apply(code, first.playerId, { op: "pick", refId: "diego-maradona" });
    assert.equal(store.dump(code).clubs[0].budget, 980 - maradona);
    store.fillDraft(code);
    const drafted = store.dump(code);
    assert.equal(drafted.phase, "window");
    const seen = new Set<string>();
    for (const item of drafted.clubs) {
      assert.equal(rosterIds(item).length, 14);
      assert.ok(item.coachId && coachById.has(item.coachId));
      assert.ok(item.budget < 980);
      for (const id of rosterIds(item)) {
        assert.equal(seen.has(id), false);
        seen.add(id);
      }
    }

    const [nando, bia, caio] = drafted.clubs;
    const sold = nando.reserves[0];
    const soldValue = playerValue(legendById.get(sold)!);
    store.apply(code, "nando", { op: "sell", playerId: sold });
    const afterSale = store.dump(code);
    const nandoNow = afterSale.clubs[0];
    assert.equal(nandoNow.budget, nando.budget + Math.floor(soldValue * 0.72));
    assert.equal(rosterIds(nandoNow).includes(sold), false);

    const target = bia.reserves.find((id) => id !== sold) ?? bia.reserves[0];
    const offer = Math.min(playerValue(legendById.get(target)!), nandoNow.budget);
    store.apply(code, "nando", { op: "propose", toId: bia.id, cash: offer, playersOut: [], playersIn: [target] });
    const pending = store.dump(code).proposals.find((item) => item.playersIn.includes(target));
    assert.ok(pending);
    store.apply(code, "bia", { op: "answer", proposalId: pending.id, decision: "accept" });
    const traded = store.dump(code);
    assert.equal(rosterIds(traded.clubs[0]).includes(target), true);
    assert.equal(rosterIds(traded.clubs[1]).includes(target), false);
    assert.equal(traded.clubs[1].budget, bia.budget + offer);

    const owned = new Set(traded.clubs.flatMap((item) => rosterIds(item)));
    const departing = rosterIds(caio).sort((a, b) => playerValue(legendById.get(b)!) - playerValue(legendById.get(a)!))[0];
    store.apply(code, "caio", { op: "sell", playerId: departing });
    const purse = store.dump(code).clubs[2].budget;
    const free = [...legendById.values()]
      .filter((legend) => !owned.has(legend.id) && legend.id !== departing && playerValue(legend) <= purse)
      .sort((a, b) => playerValue(a) - playerValue(b))[0];
    assert.ok(free);
    store.apply(code, "caio", { op: "buy", playerId: free.id });
    assert.equal(rosterIds(store.dump(code).clubs[2]).includes(free.id), true);

    const before = store.dump(code);
    store.apply(code, "nando", { op: "play", count: 1 });
    store.apply(code, "nando", { op: "play", count: 1 });
    const played = store.dump(code);
    const finished = played.fixtures.filter((fixture) => fixture.homeGoals !== null);
    assert.equal(finished.length, 2);
    const table = tableOf(played);
    assert.equal(table.reduce((sum, row) => sum + row.played, 0), 4);
    assert.ok(table.some((row) => row.pts > 0) || finished.every((fixture) => fixture.homeGoals === fixture.awayGoals));
    assert.ok(played.notes[0].text.includes("Rodada"));
    assert.ok(scorersOf(played).length >= 0);

    const again = new LeagueStore(() => 1_700_000_000_000);
    again.load(before);
    again.apply(code, "nando", { op: "play", count: 2 });
    const replay = again.dump(code).fixtures.filter((fixture) => fixture.homeGoals !== null);
    assert.deepEqual(
      replay.map((fixture) => [fixture.homeGoals, fixture.awayGoals, fixture.scorers.map((scorer) => scorer.playerId)]),
      finished.map((fixture) => [fixture.homeGoals, fixture.awayGoals, fixture.scorers.map((scorer) => scorer.playerId)]),
    );
  });

  it("liga solo joga rodadas, a banca mexe no mercado e a temporada seguinte abre", async () => {
    for (const item of FICTIONAL_CLUBS) {
      assert.match(item.primary, /^#[0-9a-f]{6}$/);
      assert.equal(BANNED.some((name) => item.name.toLowerCase().includes(name)), false);
    }
    const store = new LeagueStore(() => 1_700_000_000_000);
    const code = store.createSolo("nando", "Nando", club("Meu Clube", "MEU", "#f2d15a"), { clubs: 20, turns: 2, porte: "medio" }, "SOLO1");
    const opened = store.dump(code);
    assert.equal(opened.clubs.length, 20);
    assert.equal(opened.clubs.filter((item) => item.controller === "cpu").length, 19);
    assert.equal(Math.max(...opened.fixtures.map((fixture) => fixture.round)), 38);
    const peaks = opened.clubs.map((item) => rateClub(item).squad);
    assert.ok(Math.max(...peaks) > Math.min(...peaks) + 2);

    const human = opened.clubs.find((item) => item.controller === "human")!;
    const cpu = opened.clubs.find((item) => item.controller === "cpu" && item.reserves.length)!;
    const cheap = [...cpu.reserves].sort((a, b) => playerValue(legendById.get(a)!) - playerValue(legendById.get(b)!))[0];
    store.apply(code, "nando", { op: "sell", playerId: human.reserves[0] });
    store.apply(code, "nando", {
      op: "propose",
      toId: cpu.id,
      cash: playerValue(legendById.get(cheap)!) * 2,
      playersOut: [],
      playersIn: [cheap],
    });
    const afterBid = store.dump(code);
    assert.equal(rosterIds(afterBid.clubs.find((item) => item.id === human.id)!).includes(cheap), true);

    store.apply(code, "nando", { op: "play", count: 4 });
    const mid = store.dump(code);
    assert.equal(mid.playedRounds, 4);
    assert.equal(tableOf(mid).length, 20);
    assert.ok(mid.history.some((deal) => deal.text.includes("contratou") || deal.text.includes("vendeu") || deal.text.includes("fechou")));
    assert.ok(mid.notes[0].text.length > 40);

    const memory = new MemoryLeagueStorage();
    const record = { dump: mid, seats: [{ playerId: "nando", userId: "local" }], role: "solo" as const, token: "", updatedAt: 10 };
    await memory.save(record);
    const loaded = await memory.load(record.dump.code);
    assert.equal(loaded?.dump.playedRounds, 4);
    const back = encodeBackup(record);
    const restored = decodeBackup(back);
    assert.equal(restored.dump.code, "SOLO1");
    assert.equal(restored.dump.playedRounds, 4);

    const small = new LeagueStore(() => 5);
    const short = small.createSolo("nando", "Nando", club("Subida", "SUB"), { clubs: 10, turns: 1, porte: "modesto" }, "SOLO2");
    const rounds = Math.max(...small.dump(short).fixtures.map((fixture) => fixture.round));
    for (let i = 0; i < rounds; i++) small.apply(short, "nando", { op: "play" });
    assert.equal(small.dump(short).phase, "season");
    small.apply(short, "nando", { op: "newSeason" });
    const next = small.dump(short);
    assert.equal(next.season, 2);
    assert.equal(next.phase, "window");
    assert.ok(next.fixtures.length > 0);
  });

  it("a comissão passa para outro clube", () => {
    const store = new LeagueStore(() => 1);
    const code = store.createFriends("nando", "Nando", club("Norte FC", "NOR"), { reserves: 0 }, "LIGA2");
    store.apply(code, "bia", { op: "join", manager: "Bia", club: club("Serra EC", "SER", "#007a33") });
    store.apply(code, "nando", { op: "transfer", playerId: "bia" });
    assert.equal(store.dump(code).commissionerId, "bia");
    assert.throws(() => store.apply(code, "nando", { op: "start" }), /comissário/);
    store.apply(code, "bia", { op: "start" });
    assert.equal(store.dump(code).phase, "draft");
  });
});
