import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { legendById } from "../shared/legends";
import { rosterIds } from "../shared/league/clubs";
import { LeagueStore } from "../shared/league/store";
import type { ClubInput } from "../shared/league/types";
import { playerValue } from "../shared/league/value";
import { matchPreview } from "../shared/league/view";

const club: ClubInput = { name: "Meu Clube", short: "MEU", primary: "#0b4f9c", secondary: "#f4f7f2" };

describe("banco do FootLord", () => {
  it("contrata a comissão, marca o capitão e o treino de cobrança só vale uma vez", () => {
    const store = new LeagueStore(() => 8);
    const code = store.createSolo("duda", "Duda", club, { porte: "medio", clubs: 10, turns: 1 }, "FOOT1");
    const before = store.dump(code).clubs.find((item) => item.controller === "human");
    assert.ok(before);
    store.apply(code, before.playerId, { op: "staff", role: "assistant" });
    store.apply(code, before.playerId, { op: "staff", role: "gk" });
    const hired = store.dump(code).clubs.find((item) => item.id === before.id);
    assert.equal(hired?.staff?.assistant, true);
    assert.equal(hired?.staff?.gk, true);
    assert.equal(hired?.cash, (before.cash ?? 0) - 30);
    assert.throws(() => store.apply(code, before.playerId, { op: "staff", role: "assistant" }), /já está contratado/);

    const captain = rosterIds(before)[0];
    const penalty = rosterIds(before)[1];
    store.apply(code, before.playerId, { op: "roles", captain, penalty, freekick: penalty });
    assert.equal(store.dump(code).clubs.find((item) => item.id === before.id)?.captain, captain);
    assert.throws(() => store.apply(code, before.playerId, { op: "roles", captain: "ninguem", penalty, freekick: penalty }), /elenco/);

    const form = hired?.contracts?.[penalty]?.form ?? 0;
    store.apply(code, before.playerId, { op: "drill", scored: true });
    const after = store.dump(code).clubs.find((item) => item.id === before.id);
    assert.ok((after?.contracts?.[penalty]?.form ?? 0) >= form);
    assert.throws(() => store.apply(code, before.playerId, { op: "drill", scored: true }), /já foi/);

    const preview = matchPreview(store.dump(code), before.id);
    assert.ok(preview);
    assert.ok(preview.opponent.length > 1);
    assert.ok(preview.weak.length > 1);
  });

  it("a opção de compra tira o jogador do empréstimo", () => {
    const store = new LeagueStore(() => 9);
    const code = store.createSolo("duda", "Duda", club, { porte: "medio", clubs: 10, turns: 1 }, "FOOT2");
    const me = store.dump(code).clubs.find((item) => item.controller === "human");
    assert.ok(me);
    store.apply(code, me.playerId, { op: "sell", playerId: me.reserves[0] });
    const cpu = store.dump(code).clubs.find((item) => item.controller === "cpu" && item.reserves[0]);
    assert.ok(cpu);
    const target = [...cpu.reserves].sort((a, b) => playerValue(legendById.get(a)!) - playerValue(legendById.get(b)!))[0];
    const purse = store.dump(code).clubs.find((item) => item.id === me.id)?.budget ?? 0;
    store.apply(code, me.playerId, {
      op: "propose",
      toId: cpu.id,
      cash: 80,
      playersOut: [],
      playersIn: [target],
      wage: 12,
      years: 1,
      loan: true,
      buyOption: 40,
    });
    const loaned = store.dump(code).clubs.find((item) => item.id === me.id);
    assert.equal(loaned?.contracts?.[target]?.loanFrom, cpu.id);
    assert.equal(loaned?.contracts?.[target]?.buyOption, 40);
    assert.ok(purse >= 40);
    store.apply(code, me.playerId, { op: "exercise", playerId: target });
    const owned = store.dump(code).clubs.find((item) => item.id === me.id);
    assert.equal(owned?.contracts?.[target]?.loanFrom, undefined);
    assert.equal(owned?.contracts?.[target]?.buyOption, undefined);
    assert.ok(rosterIds(owned!).includes(target));
    assert.ok((owned?.budget ?? 0) <= purse - 40);
  });
});
