import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { legendById } from "../shared/legends";
import { rosterIds } from "../shared/league/clubs";
import { playerValue } from "../shared/league/value";
import { CONTINENTAL } from "../shared/league/cups";
import { LeagueStore } from "../shared/league/store";
import type { ClubInput } from "../shared/league/types";
import { tableOf } from "../shared/league/view";

const BANNED = ["flamengo", "palmeiras", "corinthians", "são paulo", "sao paulo", "santos", "grêmio", "gremio", "internacional", "fluminense", "vasco", "botafogo", "atlético", "atletico", "cruzeiro", "bahia", "fortaleza", "athletico", "bragantino"];

function club(name: string, short: string, primary = "#111111", secondary = "#f4f7f2"): ClubInput {
  return { name, short, primary, secondary };
}

describe("janela, leilão e copas", () => {
  it("três amigos cobrem o leilão, a janela fecha e a Copa cabe no estado", () => {
    let now = 1_000_000;
    const store = new LeagueStore(() => now);
    const code = store.createFriends("nando", "Nando", club("Norte FC", "NOR", "#0b4f9c"), { budget: 980, reserves: 3, turns: 1, windowMinutes: 5 }, "LEIL1");
    store.apply(code, "bia", { op: "join", manager: "Bia", club: club("Serra EC", "SER", "#007a33") });
    store.apply(code, "caio", { op: "join", manager: "Caio", club: club("Rio Clube", "RIO", "#003da5") });
    store.apply(code, "nando", { op: "settings", settings: { windowMinutes: 3 } });
    assert.equal(store.dump(code).settings.windowMinutes, 3);
    store.apply(code, "nando", { op: "settings", settings: { windowMinutes: 5 } });
    store.apply(code, "nando", { op: "start" });
    store.fillDraft(code);
    const drafted = store.dump(code);
    assert.equal(drafted.copa?.draw.length, 8);
    assert.equal(drafted.guests?.length, 5);
    assert.ok(JSON.stringify(drafted).length < 65_536);
    assert.ok(drafted.windowClosesAt && drafted.windowClosesAt > now);

    const nando = drafted.clubs[0];
    const bia = drafted.clubs[1];
    const caio = drafted.clubs[2];
    store.apply(code, bia.playerId, { op: "sell", playerId: bia.reserves[0] });
    store.apply(code, caio.playerId, { op: "sell", playerId: caio.reserves[0] });
    const listed = [...store.dump(code).clubs[0].reserves].sort((a, b) => playerValue(legendById.get(a)!) - playerValue(legendById.get(b)!))[0];
    store.apply(code, nando.playerId, { op: "auction", playerId: listed });
    const auction = store.dump(code).auctions?.find((item) => item.playerId === listed && item.status === "open");
    assert.ok(auction);
    const purses = store.dump(code).clubs;
    const min = auction.min;
    assert.ok(purses[1].budget >= min && purses[2].budget >= min + 1);
    store.apply(code, bia.playerId, { op: "bid", auctionId: auction.id, amount: min });
    const endsBefore = store.dump(code).auctions?.find((item) => item.id === auction.id)?.endsAt ?? 0;
    now = endsBefore - 5_000;
    store.apply(code, caio.playerId, { op: "bid", auctionId: auction.id, amount: min + 1 });
    const mid = store.dump(code);
    const live = mid.auctions?.find((item) => item.id === auction.id);
    assert.ok(live && live.endsAt > endsBefore);
    assert.ok(live.bids.length >= 2);
    const mail = mid.clubs.find((item) => item.id === bia.id)?.mail?.map((item) => item.text).join(" ") ?? "";
    assert.match(mail, /superado/i);
    now = live.endsAt + 1;
    store.apply(code, nando.playerId, { op: "tick" });
    const sold = store.dump(code);
    const done = sold.auctions?.find((item) => item.id === auction.id);
    assert.equal(done?.status, "sold");
    assert.equal(rosterIds(sold.clubs.find((item) => item.id === caio.id)!).includes(listed), true);
    assert.equal(rosterIds(sold.clubs.find((item) => item.id === nando.id)!).includes(listed), false);

    const spare = sold.clubs[0].reserves[0];
    store.apply(code, nando.playerId, { op: "propose", toId: bia.id, cash: 1, playersOut: [], playersIn: [sold.clubs[1].reserves[0]] });
    const proposal = store.dump(code).proposals.find((item) => item.playersIn.includes(sold.clubs[1].reserves[0]) && item.status === "pending");
    assert.ok(proposal);
    now = (sold.windowClosesAt ?? now) + 1;
    store.apply(code, nando.playerId, { op: "tick" });
    const shut = store.dump(code);
    assert.equal(shut.windowKind, "shut");
    assert.equal(shut.proposals.find((item) => item.id === proposal.id)?.status, "rejected");
    assert.throws(() => store.apply(code, nando.playerId, { op: "sell", playerId: spare }), /fechada/);
    assert.equal(shut.phase, "window");
  });

  it("a Copa do Brasil termina com pênaltis e o G4 entra na Libertadores", () => {
    for (const item of CONTINENTAL) {
      const folded = item.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      assert.equal(BANNED.some((name) => folded.includes(name)), false);
    }
    const store = new LeagueStore(() => 5_000);
    const code = store.createSolo("duda", "Duda", club("Meu Clube", "MEU", "#0b4f9c"), { porte: "medio", clubs: 10, turns: 1 }, "LIBA");
    for (let lap = 0; lap < 8; lap += 1) {
      if (store.dump(code).phase === "season") break;
      store.apply(code, "duda", { op: "play", count: 8 });
    }
    const ended = store.dump(code);
    assert.equal(ended.phase, "season");
    const ties = ended.copa?.ties ?? [];
    assert.ok(ties.some((tie) => tie.round === "final" && tie.winnerId));
    assert.ok(ties.some((tie) => /^\d+-\d+$/.test(tie.pens)));
    assert.ok(ended.honours?.some((honour) => honour.title === "Copa do Brasil"));
    const table = tableOf(ended);
    const place = table.findIndex((row) => ended.clubs.find((item) => item.id === row.clubId)?.controller === "human");
    store.apply(code, "duda", { op: "newSeason" });
    const next = store.dump(code);
    assert.equal(next.season, 2);
    if (next.division === 1 && place < 8) {
      assert.ok((next.libQualified ?? []).length >= 2);
      assert.equal(next.lib?.groups.length, 4);
      const ids = new Set(next.lib?.groups.flatMap((group) => group.clubIds));
      for (const id of next.libQualified ?? []) assert.equal(ids.has(id), true);
    }
  });
});
