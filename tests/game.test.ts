import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { io as ioClient, type Socket } from "socket.io-client";
import { ratingConfig } from "../shared/config";
import { extractToken, shortCode } from "../shared/links";
import { positionPenalty } from "../shared/formations";
import { legends } from "../shared/legends";
import { searchPeople } from "../shared/search";
import { buildResults, hashSeed, mulberry32, poisson } from "../shared/simulate";
import { createGameServer } from "../server/app";
import { RoomStore } from "../server/store";
import { playDemo } from "../scripts/demo-match";

describe("busca", () => {
  const first = (query: string) => searchPeople(query, legends, 1)[0]?.name;

  it("entende apelido e erro de digitação", () => {
    assert.equal(first("Fenômeno"), "Ronaldo Nazário");
    assert.equal(first("Gaucho"), "Ronaldinho Gaúcho");
    assert.equal(first("Noer"), "Manuel Neuer");
    assert.equal(first("Croyff"), "Johan Cruyff");
    assert.equal(first("Kross"), "Toni Kroos");
    assert.equal(first("Kruyff"), "Johan Cruyff");
    assert.equal(first("Krooz"), "Toni Kroos");
    assert.equal(first("Neuar"), "Manuel Neuer");
    assert.equal(first("Ceni"), "Rogério Ceni");
    assert.equal(first("CR7"), "Cristiano Ronaldo");
    assert.equal(first("Kaka"), "Kaká");
    const noisy = searchPeople("Kaka", legends, 8).map((legend) => legend.name).join(" ");
    assert.doesNotMatch(noisy, /Kahn|Rummenigge|Saka/);
  });

  it("tem banco grande, de várias eras e posições", () => {
    assert.ok(legends.length >= 300);
    assert.ok(new Set(legends.map((legend) => legend.country)).size >= 20);
    for (const pos of ["GK", "CB", "RB", "LB", "CDM", "CM", "CAM", "RW", "LW", "ST", "RM", "LM", "RWB", "LWB"]) {
      assert.ok(legends.filter((legend) => legend.positions.includes(pos as never)).length >= 8, pos);
    }
  });
});

describe("link da sala", () => {
  it("entende link, código completo e as cinco letras", () => {
    assert.equal(extractToken("https://gabriel7z.github.io/draft-de-lendas/#s/Q3BC5~abcdefghijABCDEFG12345"), "Q3BC5~abcdefghijABCDEFG12345");
    assert.equal(shortCode("Q3BC5~abcdefghijABCDEFG12345"), "Q3BC5");
    assert.equal(extractToken("k7q2m"), "K7Q2M");
  });
});

describe("nota", () => {
  it("cobra caro de quem joga fora da função", () => {
    assert.equal(positionPenalty(["LW", "ST", "RW"], "LW"), 0);
    assert.equal(positionPenalty(["ST"], "GK"), ratingConfig.gkPenalty);
    assert.ok(positionPenalty(["ST"], "CB") >= ratingConfig.twoLinePenalty);
  });
});

describe("três jogadores", () => {
  it("fecha um jogo livre com vencedor, campo e placar estável", () => {
    const room = playDemo();
    assert.equal(room.phase, "results");
    assert.equal(room.players.length, 3);
    assert.ok(room.results);
    assert.equal(room.results.ranking.length, 3);
    assert.equal(new Set(room.results.ranking).size, 3);
    const byNick = new Map(room.players.map((player) => [player.nickname, player.id]));
    const score = (nick: string) => room.results!.ratings.find((item) => item.playerId === byNick.get(nick))!;
    assert.ok(score("Bia").team > score("Nando").team);
    assert.ok(score("Caio").team > score("Nando").team);
    assert.ok(score("Nando").squad > 88);
    assert.equal(room.results.matches.length, 3);
    for (const match of room.results.matches) {
      assert.ok(match.homeGoals >= 0 && match.homeGoals <= 12);
      assert.ok(match.awayGoals >= 0 && match.awayGoals <= 12);
    }
    const nicks = new Map(room.players.map((player) => [player.id, player.nickname]));
    const coachPeaks = new Map(room.results.ratings.map((rating) => [rating.playerId, 90]));
    const once = buildResults(room.results.ratings, coachPeaks, "mesa-fixa", nicks);
    const twice = buildResults(room.results.ratings, coachPeaks, "mesa-fixa", nicks);
    assert.deepEqual(twice.matches, once.matches);
    assert.equal(twice.winnerId, once.winnerId);
    assert.match(room.commentary?.text ?? "", /Nando|Bia|Caio/);
    assert.equal(room.commentary?.source, "template");
  });

  it("no draft serpentina quem pegou primeiro leva, e o tempo escolhe sozinho", () => {
    let now = 1_000_000;
    const store = new RoomStore(() => now);
    const a = store.create("nando-host", "Nando");
    store.join(a.code, "bia-guest1", "Bia");
    store.join(a.code, "caio-guest", "Caio");
    store.updateSettings(a.code, "nando-host", { mode: "snake", pickSeconds: 30, freeMinutes: 0 });
    store.start(a.code, "nando-host");
    for (const id of ["nando-host", "bia-guest1", "caio-guest"]) {
      store.setFormation(a.code, id, "433", true);
    }
    let room = store.present(a.code, "nando-host", false);
    assert.equal(room.phase, "draft");
    assert.equal(room.turnPlayerId, "nando-host");
    const star = legends.find((legend) => legend.name === "Pelé")!;
    store.pick(a.code, "nando-host", star.id, "auto");
    assert.throws(() => store.pick(a.code, "bia-guest1", star.id, "auto"), /primeiro levou|sua vez/i);

    now += 30_001;
    store.tick(now);
    room = store.present(a.code, "bia-guest1", false);
    assert.notEqual(room.turnPlayerId, "bia-guest1");
    const used = new Set(room.players.flatMap((player) => player.slots.filter(Boolean)));
    assert.equal(used.size, room.players.reduce((sum, player) => sum + player.slots.filter(Boolean).length, 0));
  });

  it("guarda a sala e devolve a mesma mesa", () => {
    const store = new RoomStore(() => 10);
    const room = store.create("nando-host", "Nando", "Q3BC5");
    store.join(room.code, "bia-guest1", "Bia");
    const other = new RoomStore(() => 10);
    other.load(store.dump(room.code));
    const again = other.present(room.code, "bia-guest1", false);
    assert.equal(again.code, "Q3BC5");
    assert.equal(again.players.map((player) => player.nickname).join(","), "Nando,Bia");
    assert.equal(again.youId, "bia-guest1");
  });

  it("não começa com uma pessoa e não passa de oito", () => {
    const store = new RoomStore(() => 5_000);
    const room = store.create("host-solo1", "Nando");
    assert.throws(() => store.start(room.code, "host-solo1"), /mínimo é 2/i);
    for (let i = 0; i < 7; i++) store.join(room.code, `guest-${i}xx`, `P${i}`);
    assert.throws(() => store.join(room.code, "guest-extra", "Extra"), /cheia/i);
  });
});

describe("sorteio", () => {
  it("repete o placar com a mesma semente", () => {
    const rnd = () => {
      const random = mulberry32(hashSeed("sala-teste"));
      return poisson(1.4, random);
    };
    assert.equal(rnd(), rnd());
  });
});

describe("sala em tempo real", () => {
  const server = createGameServer();
  let url = "";
  const sockets: Socket[] = [];

  it("sincroniza três celulares", async () => {
    await new Promise<void>((resolve) => server.httpServer.listen(0, "127.0.0.1", resolve));
    const address = server.httpServer.address();
    if (!address || typeof address === "string") throw new Error("sem porta");
    url = `http://127.0.0.1:${address.port}`;

    const nando = await connect("player-nando");
    const nandoStates = track(nando);
    const created = await emit<{ code: string }>(nando, "room:create", { playerId: "player-nando", nickname: "Nando" });
    const bia = await connect("player-biaaa");
    const caio = await connect("player-caio1");
    const biaStates = track(bia);
    track(caio);
    await emit(bia, "room:join", { playerId: "player-biaaa", nickname: "Bia", code: created.code });
    await emit(caio, "room:join", { playerId: "player-caio1", nickname: "Caio", code: created.code });
    await emit(nando, "room:settings", {
      settings: { mode: "snake", pickSeconds: 0, freeMinutes: 0 },
    });
    await emit(nando, "room:start");
    await emit(nando, "room:formation", { formationId: "4123", lock: true });
    await emit(bia, "room:formation", { formationId: "433", lock: true });
    await emit(caio, "room:formation", { formationId: "4231", lock: true });

    const seen = await waitFor(nando, nandoStates, (state) => state.phase === "draft" && state.turnPlayerId === "player-nando");
    assert.equal(seen.players.length, 3);
    const ceni = legends.find((legend) => legend.name === "Rogério Ceni")!;
    await emit(nando, "room:pick", { refId: ceni.id, slot: 10 });
    const after = await waitFor(bia, biaStates, (state) => state.players.some((player) => player.slots.includes(ceni.id)));
    assert.equal(after.turnPlayerId, "player-biaaa");
    assert.equal(after.players.find((player) => player.id === "player-nando")?.slots[10], ceni.id);
  });

  after(async () => {
    for (const socket of sockets) socket.close();
    await server.close();
  });

  function connect(_playerId: string) {
    return new Promise<Socket>((resolve) => {
      const socket = ioClient(url, { transports: ["websocket"] });
      sockets.push(socket);
      socket.on("connect", () => resolve(socket));
    });
  }

  function track(socket: Socket) {
    const states: import("../shared/types").PublicRoom[] = [];
    socket.on("room:state", (state) => states.push(state));
    return states;
  }

  function emit<T>(socket: Socket, event: string, payload: object = {}) {
    return new Promise<T>((resolve, reject) => {
      socket.timeout(4000).emit(event, payload, (err: Error | null, res: { ok: boolean; error?: string }) => {
        if (err) reject(err);
        else if (!res?.ok) reject(new Error(res?.error ?? event));
        else resolve(res as T);
      });
    });
  }

  function waitFor(
    socket: Socket,
    states: import("../shared/types").PublicRoom[],
    predicate: (state: import("../shared/types").PublicRoom) => boolean,
  ) {
    const found = [...states].reverse().find(predicate);
    if (found) return Promise.resolve(found);
    return new Promise<import("../shared/types").PublicRoom>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("estado não chegou")), 4000);
      const onState = (state: import("../shared/types").PublicRoom) => {
        if (!predicate(state)) return;
        clearTimeout(timer);
        socket.off("room:state", onState);
        resolve(state);
      };
      socket.on("room:state", onState);
    });
  }
});
