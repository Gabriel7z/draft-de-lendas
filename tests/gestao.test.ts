import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { legendById } from "../shared/legends";
import { wageAsk } from "../shared/league/career";
import { rosterIds } from "../shared/league/clubs";
import { LeagueStore } from "../shared/league/store";
import { decodeBackup, encodeBackup } from "../shared/league/storage";
import type { ClubInput, Porte } from "../shared/league/types";
import { playerValue } from "../shared/league/value";

const club: ClubInput = { name: "Meu Clube", short: "MEU", primary: "#0b4f9c", secondary: "#f4f7f2" };

function finish(store: LeagueStore, code: string, commissioner: string) {
  for (let lap = 0; lap < 8; lap += 1) {
    const dump = store.dump(code);
    if (dump.phase === "season") return;
    store.apply(code, commissioner, { op: "play", count: 8 });
  }
}

describe("gestão", () => {
  it("salva antiga da versão 1 ganha folha, estrutura e diretoria", () => {
    const store = new LeagueStore(() => 1);
    const code = store.createSolo("duda", "Duda", club, { porte: "medio", clubs: 10, turns: 1 }, "VELHA");
    const dump = store.dump(code);
    dump.version = 1;
    for (const item of dump.clubs) {
      delete item.contracts;
      delete item.cash;
      delete item.facilities;
      delete item.board;
      delete item.mail;
    }
    const opened = decodeBackup(encodeBackup({ dump, seats: [], role: "solo", token: "", updatedAt: 1 }));
    assert.equal(opened.dump.version, 2);
    const human = opened.dump.clubs.find((item) => item.controller === "human");
    assert.ok(human?.contracts && Object.keys(human.contracts).length >= 11);
    assert.equal(typeof human?.cash, "number");
    assert.equal(human?.facilities?.stadium, 2);
    assert.ok((human?.board?.target ?? 0) > 0);
  });

  it("cada porte muda caixa, estrutura e meta da diretoria", () => {
    const seen = new Map<Porte, { cash: number; target: number; stadium: number }>();
    for (const porte of ["modesto", "medio", "grande"] as const) {
      const store = new LeagueStore(() => 1);
      const code = store.createSolo("duda", "Duda", club, { porte, clubs: 10, turns: 1 }, `P${porte}`);
      const human = store.dump(code).clubs.find((item) => item.controller === "human");
      assert.ok(human);
      seen.set(porte, { cash: human.cash ?? 0, target: human.board?.target ?? 0, stadium: human.facilities?.stadium ?? 0 });
    }
    assert.ok((seen.get("modesto")?.cash ?? 0) < (seen.get("medio")?.cash ?? 0));
    assert.ok((seen.get("medio")?.cash ?? 0) < (seen.get("grande")?.cash ?? 0));
    assert.ok((seen.get("grande")?.target ?? 9) < (seen.get("modesto")?.target ?? 0));
    assert.equal(seen.get("modesto")?.stadium, 1);
    assert.equal(seen.get("grande")?.stadium, 3);
  });

  it("a banca contrapropõe e o jogador só vem com salário que o agente aceita", () => {
    const store = new LeagueStore(() => 1);
    const code = store.createSolo("duda", "Duda", club, { porte: "grande", clubs: 10, turns: 1, reserves: 5 }, "NEGO1");
    const me = store.dump(code).clubs.find((item) => item.controller === "human");
    const cpu = store.dump(code).clubs.find((item) => item.controller === "cpu" && item.reserves.length);
    assert.ok(me && cpu);
    store.apply(code, me.playerId, { op: "sell", playerId: me.reserves[0] });
    const target = [...cpu.reserves].sort((a, b) => playerValue(legendById.get(a)!) - playerValue(legendById.get(b)!))[0];
    assert.ok(target);
    store.apply(code, me.playerId, { op: "propose", toId: cpu.id, cash: 1, playersOut: [], playersIn: [target], wage: 1, years: 2, bonus: 1, sellOn: 10 });
    const pending = store.dump(code).proposals.find((item) => item.playersIn.includes(target));
    assert.equal(pending?.status, "pending");
    assert.equal(pending?.waitingOn, me.id);
    assert.ok((pending?.talks ?? 0) >= 2);
    assert.ok((pending?.note ?? "").length > 8);
    const ask = wageAsk(target, me.reputation);
    assert.ok(pending!.cash <= me.budget);
    store.apply(code, me.playerId, {
      op: "answer",
      proposalId: pending!.id,
      decision: "counter",
      cash: pending!.cash,
      wage: Math.max(pending!.wage ?? ask, ask),
      years: 4,
      bonus: 1,
      sellOn: 15,
    });
    const done = store.dump(code);
    const human = done.clubs.find((item) => item.controller === "human");
    assert.equal(rosterIds(human!).includes(target), true);
    assert.ok((human?.contracts?.[target]?.wage ?? 0) >= ask);
    assert.equal(human?.contracts?.[target]?.sellOn, 15);

    const other = done.clubs.find((item) => item.controller === "cpu" && item.reserves.length && item.id !== cpu.id);
    assert.ok(other);
    const second = other.reserves[0];
    const purse = human?.budget ?? 0;
    const listed = playerValue(legendById.get(second)!);
    store.apply(code, me.playerId, {
      op: "propose",
      toId: other.id,
      cash: Math.min(purse, Math.max(1, Math.round(listed * 1.3))),
      playersOut: [],
      playersIn: [second],
      wage: 1,
      years: 3,
    });
    const refused = store.dump(code).proposals.find((item) => item.playersIn.includes(second) && item.status === "pending");
    assert.ok(refused);
    assert.match(refused.note ?? "", /recusou|salário|devolve/i);
    assert.equal(rosterIds(store.dump(code).clubs.find((item) => item.controller === "human")!).includes(second), false);
  });

  it("empréstimo volta na temporada seguinte e a obra gasta o caixa operacional", () => {
    const store = new LeagueStore(() => 1);
    const code = store.createSolo("duda", "Duda", club, { porte: "medio", clubs: 10, turns: 1 }, "EMP1");
    const me = store.dump(code).clubs.find((item) => item.controller === "human");
    assert.ok(me);
    const cash = me.cash ?? 0;
    store.apply(code, me.playerId, { op: "upgrade", part: "stadium" });
    const built = store.dump(code).clubs.find((item) => item.id === me.id);
    assert.equal(built?.facilities?.stadium, (me.facilities?.stadium ?? 1) + 1);
    assert.ok((built?.cash ?? 0) < cash);

    const departing = me.reserves[0];
    store.apply(code, me.playerId, { op: "sell", playerId: departing });
    const cpu = store.dump(code).clubs.find((item) => item.controller === "cpu" && item.reserves[0]);
    assert.ok(cpu);
    const target = [...cpu.reserves].sort((a, b) => playerValue(legendById.get(a)!) - playerValue(legendById.get(b)!))[0];
    store.apply(code, me.playerId, { op: "propose", toId: cpu.id, cash: 80, playersOut: [], playersIn: [target], wage: 12, years: 1, loan: true });
    const human = store.dump(code).clubs.find((item) => item.controller === "human");
    assert.equal(human?.contracts?.[target]?.loanFrom, cpu.id);
    finish(store, code, me.playerId);
    store.apply(code, me.playerId, { op: "newSeason" });
    const back = store.dump(code);
    assert.equal(back.season, 2);
    assert.equal(back.phase, "window");
    const owner = back.clubs.find((item) => item.id === cpu.id);
    assert.equal(rosterIds(owner!).includes(target), true);
    assert.equal(rosterIds(back.clubs.find((item) => item.controller === "human")!).includes(target), false);
  });

  it("temporada inteira nos três portes, com renovação e olheiro", () => {
    for (const porte of ["modesto", "medio", "grande"] as const) {
      const store = new LeagueStore(() => 1);
      const code = store.createSolo("duda", "Duda", club, { porte, clubs: 10, turns: 1 }, `ANO${porte[0]}`);
      const me = store.dump(code).clubs.find((item) => item.controller === "human");
      assert.ok(me);
      const player = rosterIds(me)[0];
      assert.throws(() => store.apply(code, me.playerId, { op: "renew", playerId: player, wage: 1, years: 1 }));
      store.apply(code, me.playerId, { op: "renew", playerId: player, wage: 20, years: 3 });
      assert.equal(store.dump(code).clubs.find((item) => item.id === me.id)?.contracts?.[player]?.years, 3);
      store.apply(code, me.playerId, { op: "scout" });
      assert.ok((store.dump(code).clubs.find((item) => item.id === me.id)?.youth ?? []).length >= 1);
      store.apply(code, me.playerId, { op: "tactic", mentality: "ataque" });
      store.apply(code, me.playerId, { op: "train", focus: "tatico" });
      finish(store, code, me.playerId);
      const ended = store.dump(code);
      assert.equal(ended.phase, "season");
      assert.ok(ended.fixtures.every((fixture) => fixture.homeGoals !== null));
      assert.ok(ended.notes.some((note) => note.text.includes("Rodada")));
      store.apply(code, me.playerId, { op: "newSeason" });
      const next = store.dump(code);
      assert.equal(next.season, 2);
      assert.ok((next.seasons ?? []).some((season) => season.season === 1));
      assert.equal(next.phase, "window");
    }
  });
});
