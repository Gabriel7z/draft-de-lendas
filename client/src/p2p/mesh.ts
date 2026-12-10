import { joinRoom, roles } from "trystero";
import { extractToken, shortCode } from "../../../shared/links";
import { randomCode } from "../../../shared/text";
import { GameError, RoomStore } from "../../../server/store";
import type { PublicRoom, RoomDump, RoomSettings } from "../../../shared/types";

const APP_ID = "gabriel7z.github.io/draft-de-lendas";
const CACHE_KEY = "draft-lendas-mesa";

export interface Seat {
  playerId: string;
  userId: string;
}

export interface MesaState {
  view: PublicRoom;
  seats: Seat[];
  createdAt: number;
}

type PlayReq =
  | { op: "join"; playerId: string; nickname: string }
  | { op: "settings"; settings: RoomSettings }
  | { op: "shuffle" }
  | { op: "kick"; targetId: string }
  | { op: "leave" }
  | { op: "start" }
  | { op: "formation"; formationId: string; lock: boolean }
  | { op: "pick"; refId: string; slot: number | "auto" | "coach" }
  | { op: "swap"; from: number; to: number }
  | { op: "lock" }
  | { op: "force" }
  | { op: "rematch" };

type PlayRes = { ok: true; code: string } | { ok: false; error: string };

type MeshRoom = ReturnType<typeof joinRoom>;

export interface MeshEvents {
  onState: (room: PublicRoom) => void;
  onError: (message: string) => void;
  onLeft: () => void;
  onConnection: (connected: boolean) => void;
}

export interface OpenedRoom {
  code: string;
  token: string;
  playerId: string;
  nick: string;
  host: boolean;
}

function messageOf(error: unknown): string {
  if (error instanceof GameError) return error.message;
  if (error instanceof Error && error.message && !/trystero|relay|websocket/i.test(error.message)) {
    return error.message;
  }
  return "A conexão da sala falhou. Confere a internet e tenta de novo.";
}

function personalize(state: MesaState, userId: string): PublicRoom {
  const playerId = state.seats.find((seat) => seat.userId === userId)?.playerId ?? null;
  const known = Boolean(playerId && state.view.players.some((player) => player.id === playerId));
  return { ...state.view, youId: known ? playerId : null, spectator: !known };
}

function toDump(state: MesaState): RoomDump {
  const view = state.view;
  return {
    code: view.code,
    hostId: view.hostId,
    settings: view.settings,
    phase: view.phase,
    players: view.players,
    pickIndex: view.pickIndex,
    deadline: view.deadline,
    results: view.results,
    commentary: view.commentary,
    createdAt: state.createdAt,
  };
}

function acceptMesa(next: MesaState | null, prev: MesaState | null, writerId: string, writerRoles: string[]): boolean {
  if (!next?.view?.hostId || !Array.isArray(next.seats)) return false;
  if (!prev) return writerRoles.includes("admin");
  const host = prev.seats.find((seat) => seat.playerId === prev.view.hostId);
  return host?.userId === writerId;
}

function readCache(): MesaState | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MesaState;
    if (!parsed?.view?.code || !Array.isArray(parsed.seats)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(state: MesaState) {
  localStorage.setItem(CACHE_KEY, JSON.stringify(state));
}

function clearCache() {
  localStorage.removeItem(CACHE_KEY);
}

/**
 * A mesa mora no celular do anfitrião. Os outros mandam a jogada e recebem
 * o estado. Se esse celular sair de vez, o próximo da mesa assume.
 * O anúncio usa relays públicos; a partida em si vai direto de um celular ao outro.
 */
export class Mesh {
  private room: MeshRoom | null = null;
  private store: RoomStore | null = null;
  private seats: Seat[] = [];
  private code = "";
  private playerId = "";
  private userId = "";
  private running = false;
  private mode: "play" | "watch" = "play";
  private seenSelf = false;
  private latest: MesaState | null = null;
  private timer = 0;
  private stopRequest: (() => void) | null = null;
  private closed = false;

  constructor(private events: MeshEvents) {}

  async create(playerId: string, nickname: string): Promise<OpenedRoom> {
    const fresh = randomCode();
    await this.connect(fresh, true);
    this.playerId = playerId;
    this.store = new RoomStore(() => Date.now());
    this.store.create(playerId, nickname, fresh);
    this.code = fresh;
    this.seats = [{ playerId, userId: this.userId }];
    this.running = true;
    this.bindRequest();
    this.timer = window.setInterval(() => this.tick(), 400);
    await this.publish();
    const token = (await this.room!.getSelf()).roomId;
    return { code: this.code, token, playerId, nick: nickname, host: true };
  }

  async join(playerId: string, nickname: string, raw: string): Promise<OpenedRoom> {
    const token = extractToken(raw);
    if (!token.includes("~")) {
      throw new Error("Cola o link da sala. As cinco letras sozinhas não acham o celular do anfitrião.");
    }
    this.playerId = playerId;
    this.mode = "play";
    await this.connect(token, false);
    await this.restoreIfHost(token);
    if (!this.running) {
      await this.requestHost({ op: "join", playerId, nickname });
      await this.waitUntil((state) => personalize(state, this.userId).youId === playerId);
    }
    return { code: shortCode(token), token, playerId, nick: nickname, host: this.running };
  }

  async watch(raw: string): Promise<void> {
    const token = extractToken(raw);
    if (!token.includes("~")) {
      throw new Error("Cola o link da sala para acompanhar.");
    }
    this.mode = "watch";
    await this.connect(token, false);
    await this.waitUntil(() => true);
  }

  async rejoin(playerId: string, nickname: string, token: string, host: boolean): Promise<OpenedRoom> {
    this.playerId = playerId;
    await this.connect(token, host);
    await this.restoreIfHost(token);
    if (!this.running) {
      await this.requestHost({ op: "join", playerId, nickname });
      await this.waitUntil((state) => Boolean(personalize(state, this.userId).youId));
    }
    return { code: shortCode(token), token, playerId, nick: nickname, host: this.running };
  }

  settings(settings: RoomSettings) {
    return this.act({ op: "settings", settings });
  }
  shuffle() {
    return this.act({ op: "shuffle" });
  }
  kick(targetId: string) {
    return this.act({ op: "kick", targetId });
  }
  start() {
    return this.act({ op: "start" });
  }
  formation(formationId: string, lock: boolean) {
    return this.act({ op: "formation", formationId, lock });
  }
  pick(refId: string, slot: number | "auto" | "coach") {
    return this.act({ op: "pick", refId, slot });
  }
  swap(from: number, to: number) {
    return this.act({ op: "swap", from, to });
  }
  lock() {
    return this.act({ op: "lock" });
  }
  force() {
    return this.act({ op: "force" });
  }
  rematch() {
    return this.act({ op: "rematch" });
  }

  async leave(): Promise<void> {
    try {
      if (this.running && this.store && this.code) {
        const next = this.seats.find((seat) => seat.playerId !== this.playerId);
        if (next) {
          this.stopAuthority();
          this.store.setHost(this.code, next.playerId);
          await this.publish();
        } else {
          this.stopAuthority();
        }
      } else if (this.room) {
        await this.requestHost({ op: "leave" });
      }
    } catch {
      /* sair da tela mesmo se o anfitrião já caiu */
    }
    clearCache();
    await this.shutdown();
    this.events.onLeft();
  }

  async close(): Promise<void> {
    await this.shutdown();
  }

  private async connect(roomId: string, asHost: boolean): Promise<void> {
    await this.shutdown();
    this.closed = false;
    const room = joinRoom(
      {
        appId: APP_ID,
        maxUsers: 12,
        use: [roles(asHost ? { selfAsAdmin: true } : {})],
      },
      roomId,
    );
    this.room = room;
    await withTimeout(room.ready, 20000, "A sala demorou para conectar. Confere a internet e tenta de novo.");
    if (this.closed) return;
    const self = await room.getSelf();
    this.userId = self.userId;
    const mesa = room.makeState<MesaState | null>("mesa", null, {
      maxBytes: 65536,
      roles: "*",
      validate: (next, context) => acceptMesa(next, context.prev, context.userId, context.roles),
    });
    const play = room.makeAction<PlayReq, PlayRes>("jogada", { kind: "request" });
    this.mesa = mesa;
    this.play = play;
    this.unsubs = [
      mesa.onChange((value) => {
        if (value) this.onMesa(value);
      }),
      room.onUserJoin(({ userId }) => this.onUser(userId, true)),
      room.onUserLeave(({ userId }) => this.onUser(userId, false)),
      room.onRoleChange(() => this.queueSync()),
    ];
    this.events.onConnection(true);
  }

  private mesa: { set: (next: MesaState | null) => Promise<void> } | null = null;
  private play: {
    request: (data: PlayReq, options: { target: string; timeoutMs?: number }) => Promise<PlayRes>;
    onRequest: (handler: (data: PlayReq, context: { userId: string }) => PlayRes | Promise<PlayRes>) => () => void;
  } | null = null;
  private unsubs: Array<() => void> = [];

  private onMesa(state: MesaState) {
    this.latest = state;
    writeCache(state);
    const view = personalize(state, this.userId);
    if (this.mode === "watch") {
      this.events.onState({ ...view, spectator: true, youId: null });
    } else if (view.youId) {
      this.seenSelf = true;
      this.events.onState(view);
    } else if (this.seenSelf) {
      this.events.onError("Você não está mais na sala.");
      this.events.onLeft();
      return;
    }
    this.queueSync();
  }

  private queueSync() {
    void this.room?.getSelf().then((self) => {
      if (this.closed) return;
      this.userId = self.userId;
      const state = this.latest;
      const seat = state?.seats.find((item) => item.userId === self.userId);
      const want = Boolean(state && seat && seat.playerId === state.view.hostId);
      if (want && state && !this.running) this.beginAuthority(state);
    });
  }

  private beginAuthority(state: MesaState) {
    if (this.running) return;
    this.store = new RoomStore(() => Date.now());
    this.store.load(toDump(state));
    this.seats = state.seats.map((seat) => ({ ...seat }));
    this.code = state.view.code;
    this.playerId = this.seats.find((seat) => seat.userId === this.userId)?.playerId ?? this.playerId;
    this.running = true;
    this.bindRequest();
    this.timer = window.setInterval(() => this.tick(), 400);
  }

  private bindRequest() {
    this.stopRequest?.();
    this.stopRequest = this.play?.onRequest((req, ctx) => this.answer(ctx.userId, req)) ?? null;
  }

  private async answer(userId: string, req: PlayReq): Promise<PlayRes> {
    try {
      if (!this.running || !this.store || !this.code) throw new GameError("A mesa ainda está chegando.");
      this.apply(userId, req);
      await this.publish();
      return { ok: true, code: this.code };
    } catch (error) {
      return { ok: false, error: messageOf(error) };
    }
  }

  private apply(userId: string, req: PlayReq) {
    const store = this.store;
    const code = this.code;
    if (!store || !code) throw new GameError("A mesa ainda está chegando.");
    if (req.op === "join") {
      const known = this.seats.find((seat) => seat.userId === userId);
      if (known) {
        store.resume(code, known.playerId);
        return;
      }
      const taken = this.seats.find((seat) => seat.playerId === req.playerId);
      if (taken) throw new GameError("Entra de novo pelo mesmo celular.");
      store.join(code, req.playerId, req.nickname);
      this.seats.push({ userId, playerId: req.playerId });
      return;
    }
    const seat = this.seats.find((item) => item.userId === userId);
    if (!seat) throw new GameError("Você não está nessa sala.");
    const id = seat.playerId;
    switch (req.op) {
      case "settings":
        store.updateSettings(code, id, req.settings);
        break;
      case "shuffle":
        store.shuffle(code, id);
        break;
      case "kick":
        store.kick(code, id, req.targetId);
        this.seats = this.seats.filter((item) => item.playerId !== req.targetId);
        break;
      case "leave":
        store.leave(code, id);
        this.seats = this.seats.filter((item) => item.playerId !== id);
        break;
      case "start":
        store.start(code, id);
        break;
      case "formation":
        store.setFormation(code, id, req.formationId, req.lock);
        break;
      case "pick":
        store.pick(code, id, req.refId, req.slot);
        break;
      case "swap":
        store.swap(code, id, req.from, req.to);
        break;
      case "lock":
        store.lock(code, id);
        break;
      case "force":
        store.forceFinish(code, id);
        break;
      case "rematch":
        store.rematch(code, id);
        break;
      default:
        throw new GameError("Jogada desconhecida.");
    }
  }

  private async act(req: PlayReq) {
    if (this.running) {
      this.apply(this.userId, req);
      await this.publish();
      return;
    }
    await this.requestHost(req);
  }

  private async requestHost(req: PlayReq) {
    const started = Date.now();
    let last = "Procurando o anfitrião. O celular dele precisa estar com o jogo aberto.";
    while (Date.now() - started < 20000) {
      if (this.closed || !this.room || !this.play) throw new Error(last);
      const admin = this.adminUserId();
      if (admin && admin !== this.userId) {
        try {
          const res = await this.play.request(req, { target: admin, timeoutMs: 8000 });
          if (!res.ok) throw new GameError(res.error);
          return;
        } catch (error) {
          if (error instanceof GameError) throw error;
          last = messageOf(error);
        }
      }
      await sleep(400);
    }
    throw new Error(last);
  }

  private adminUserId(): string | null {
    const users = this.room?.getUsers() ?? {};
    for (const [userId, info] of Object.entries(users)) {
      if (info.roles.includes("admin")) return userId;
    }
    return null;
  }

  private onUser(userId: string, connected: boolean) {
    if (!this.running || !this.store || !this.code || userId === this.userId) return;
    const seat = this.seats.find((item) => item.userId === userId);
    if (!seat) return;
    this.store.setConnected(this.code, seat.playerId, connected);
    void this.publish();
  }

  private tick() {
    if (!this.running || !this.store) return;
    if (this.store.tick().length) void this.publish();
  }

  private async publish() {
    if (!this.store || !this.code || !this.mesa) return;
    const dump = this.store.dump(this.code);
    const state: MesaState = {
      view: this.store.present(this.code, null, true),
      seats: this.seats.map((seat) => ({ ...seat })),
      createdAt: dump.createdAt,
    };
    this.latest = state;
    writeCache(state);
    await this.mesa.set(state);
  }

  private async restoreIfHost(token: string) {
    const cached = readCache();
    if (!cached || cached.view.code !== shortCode(token)) return;
    const self = await this.room?.getSelf();
    const seat = cached.seats.find((item) => item.userId === self?.userId);
    if (!seat || seat.playerId !== cached.view.hostId) return;
    this.beginAuthority(cached);
    this.store?.setConnected(this.code, seat.playerId, true);
    await this.publish();
  }

  private async waitUntil(done: (state: MesaState) => boolean) {
    const started = Date.now();
    while (Date.now() - started < 20000) {
      if (this.latest && done(this.latest)) return;
      await sleep(200);
    }
    throw new Error("A mesa não chegou. Pede para quem criou a sala abrir o link de novo.");
  }

  private stopAuthority() {
    this.running = false;
    window.clearInterval(this.timer);
    this.timer = 0;
    this.stopRequest?.();
    this.stopRequest = null;
  }

  private async shutdown() {
    this.closed = true;
    this.stopAuthority();
    for (const stop of this.unsubs) stop();
    this.unsubs = [];
    const room = this.room;
    this.room = null;
    this.mesa = null;
    this.play = null;
    this.store = null;
    if (room) await room.leave().catch(() => undefined);
    this.events.onConnection(false);
  }
}

function withTimeout<T>(task: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), ms);
    task.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(message));
      },
    );
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
