import { joinRoom, roles } from "trystero";
import { extractToken, shortCode } from "../../../shared/links";
import { randomCode } from "../../../shared/text";
import { LeagueError, LeagueStore } from "../../../shared/league/store";
import type { ClubInput, LeagueDump, LeagueOp, LeagueSeat, LeagueSettings } from "../../../shared/league/types";

const APP_ID = "gabriel7z.github.io/draft-de-lendas";
const CACHE_KEY = "draft-lendas-liga-ao-vivo";

interface LigaWire {
  dump: LeagueDump;
  seats: LeagueSeat[];
}

type PlayRes = { ok: true; code: string } | { ok: false; error: string };
type WireOp = LeagueOp & { actorId: string };
type MeshRoom = ReturnType<typeof joinRoom>;

export interface LeagueMeshEvents {
  onState: (dump: LeagueDump, seats: LeagueSeat[]) => void;
  onError: (message: string) => void;
  onLeft: () => void;
  onConnection: (connected: boolean) => void;
}

export interface OpenedLeague {
  code: string;
  token: string;
  playerId: string;
  host: boolean;
}

function messageOf(error: unknown): string {
  if (error instanceof LeagueError) return error.message;
  if (error instanceof Error && error.message && !/trystero|relay|websocket/i.test(error.message)) return error.message;
  return "A conexão da liga falhou. Confere a internet e tenta de novo.";
}

function accept(next: LigaWire | null, prev: LigaWire | null, writerId: string, writerRoles: string[]): boolean {
  if (!next?.dump?.commissionerId || !Array.isArray(next.seats)) return false;
  if (!prev) return writerRoles.includes("admin");
  const seat = prev.seats.find((item) => item.playerId === prev.dump.commissionerId);
  return seat?.userId === writerId;
}

function readCache(): LigaWire | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LigaWire;
    if (!parsed?.dump?.code || !Array.isArray(parsed.seats)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export class LeagueMesh {
  private room: MeshRoom | null = null;
  private store: LeagueStore | null = null;
  private seats: LeagueSeat[] = [];
  private code = "";
  private playerId = "";
  private userId = "";
  private running = false;
  private latest: LigaWire | null = null;
  private stopRequest: (() => void) | null = null;
  private closed = false;
  private mesa: { set: (next: LigaWire | null) => Promise<void> } | null = null;
  private play: {
    request: (data: WireOp, options: { target: string; timeoutMs?: number }) => Promise<PlayRes>;
    onRequest: (handler: (data: WireOp, context: { userId: string }) => PlayRes | Promise<PlayRes>) => () => void;
  } | null = null;
  private unsubs: Array<() => void> = [];

  constructor(private events: LeagueMeshEvents) {}

  async create(playerId: string, manager: string, club: ClubInput, settings?: Partial<LeagueSettings>): Promise<OpenedLeague> {
    const fresh = randomCode();
    await this.connect(fresh, true);
    this.playerId = playerId;
    this.store = new LeagueStore(() => Date.now());
    this.code = this.store.createFriends(playerId, manager, club, settings, fresh);
    this.seats = [{ playerId, userId: this.userId }];
    this.running = true;
    this.bindRequest();
    await this.publish();
    const token = (await this.room!.getSelf()).roomId;
    return { code: this.code, token, playerId, host: true };
  }

  async claim(playerId: string, dump: LeagueDump, clubId: string): Promise<OpenedLeague> {
    const next = structuredClone(dump);
    const club = next.clubs.find((item) => item.id === clubId);
    if (!club) throw new LeagueError("Escolhe o clube deste celular.");
    club.playerId = playerId;
    club.controller = "human";
    next.commissionerId = playerId;
    next.generation += 1;
    await this.connect(next.code, true);
    this.playerId = playerId;
    this.store = new LeagueStore(() => Date.now());
    this.store.load(next);
    this.code = next.code;
    this.seats = [{ playerId, userId: this.userId }];
    this.running = true;
    this.bindRequest();
    await this.publish();
    const token = (await this.room!.getSelf()).roomId;
    return { code: this.code, token, playerId, host: true };
  }

  async join(playerId: string, manager: string, club: ClubInput, raw: string): Promise<OpenedLeague> {
    const token = extractToken(raw);
    if (!token.includes("~")) throw new Error("Cola o link da liga. As letras sozinhas não acham o celular do comissário.");
    this.playerId = playerId;
    await this.connect(token, false);
    await this.restoreIfCommissioner(token);
    if (!this.running) {
      await this.requestHost({ op: "join", manager, club, actorId: playerId });
      await this.waitUntil((state) => state.dump.clubs.some((item) => item.playerId === playerId));
    }
    return { code: shortCode(token), token, playerId, host: this.running };
  }

  async rejoin(playerId: string, token: string): Promise<OpenedLeague> {
    this.playerId = playerId;
    await this.connect(token, false);
    await this.restoreIfCommissioner(token);
    if (!this.running) {
      const cached = readCache();
      const nick = cached?.dump.clubs.find((club) => club.playerId === playerId)?.manager ?? "Eu";
      const club = cached?.dump.clubs.find((item) => item.playerId === playerId);
      await this.requestHost({
        op: "join",
        manager: nick,
        club: club
          ? { name: club.name, short: club.short, primary: club.primary, secondary: club.secondary }
          : { name: "Clube", short: "CLU", primary: "#d90429", secondary: "#111111" },
        actorId: playerId,
      });
      await this.waitUntil((state) => state.dump.clubs.some((item) => item.playerId === playerId) || state.dump.commissionerId === playerId);
    }
    return { code: shortCode(token), token, playerId, host: this.running };
  }

  act(playerId: string, op: LeagueOp) {
    return this.requestOrApply(playerId, op);
  }

  async close() {
    await this.shutdown();
  }

  private async connect(roomId: string, asHost: boolean) {
    await this.shutdown();
    this.closed = false;
    const room = joinRoom({ appId: APP_ID, maxUsers: 12, use: [roles(asHost ? { selfAsAdmin: true } : {})] }, roomId);
    this.room = room;
    await withTimeout(room.ready, 20000, "A liga demorou para conectar. Confere a internet e tenta de novo.");
    if (this.closed) return;
    const self = await room.getSelf();
    this.userId = self.userId;
    const mesa = room.makeState<LigaWire | null>("liga", null, {
      maxBytes: 65536,
      roles: "*",
      validate: (next, context) => accept(next, context.prev, context.userId, context.roles),
    });
    const play = room.makeAction<WireOp, PlayRes>("liga-jogada", { kind: "request" });
    this.mesa = mesa;
    this.play = play;
    this.unsubs = [
      mesa.onChange((value) => {
        if (value) this.onWire(value);
      }),
      room.onRoleChange(() => this.queueSync()),
    ];
    this.events.onConnection(true);
  }

  private onWire(state: LigaWire) {
    this.latest = state;
    localStorage.setItem(CACHE_KEY, JSON.stringify(state));
    this.events.onState(state.dump, state.seats);
    this.queueSync();
  }

  private queueSync() {
    void this.room?.getSelf().then((self) => {
      if (this.closed || !this.latest) return;
      this.userId = self.userId;
      const mine = this.latest.seats.find((item) => item.playerId === this.playerId);
      if (mine && mine.userId !== self.userId) {
        mine.userId = self.userId;
        const local = this.seats.find((item) => item.playerId === this.playerId);
        if (local) local.userId = self.userId;
        if (this.running) void this.publish();
      }
      const seat = this.latest.seats.find((item) => item.userId === self.userId);
      const want = Boolean(seat && seat.playerId === this.latest.dump.commissionerId);
      if (want && !this.running) this.begin(this.latest);
      if (!want && this.running && this.playerId !== this.latest.dump.commissionerId) this.stopAuthority();
    });
  }

  private begin(state: LigaWire) {
    if (this.running) return;
    this.store = new LeagueStore(() => Date.now());
    this.store.load(structuredClone(state.dump));
    this.seats = state.seats.map((seat) => ({ ...seat }));
    this.code = state.dump.code;
    this.playerId = this.seats.find((seat) => seat.userId === this.userId)?.playerId ?? this.playerId;
    this.running = true;
    this.bindRequest();
  }

  private bindRequest() {
    this.stopRequest?.();
    this.stopRequest = this.play?.onRequest((req, ctx) => this.answer(ctx.userId, req)) ?? null;
  }

  private async answer(userId: string, req: WireOp): Promise<PlayRes> {
    try {
      if (!this.running || !this.store || !this.code) throw new LeagueError("A liga ainda está chegando.");
      this.apply(userId, req);
      await this.publish();
      return { ok: true, code: this.code };
    } catch (error) {
      return { ok: false, error: messageOf(error) };
    }
  }

  private apply(userId: string, req: WireOp) {
    const store = this.store;
    if (!store || !this.code) throw new LeagueError("A liga ainda está chegando.");
    if (req.op === "join") {
      const known = this.seats.find((seat) => seat.userId === userId);
      if (!known) {
        store.apply(this.code, req.actorId, req);
        const previous = this.seats.find((seat) => seat.playerId === req.actorId);
        if (previous) previous.userId = userId;
        else this.seats.push({ playerId: req.actorId, userId });
      }
      return;
    }
    const seat = this.seats.find((item) => item.userId === userId);
    if (!seat) throw new LeagueError("Você não está nessa liga.");
    store.apply(this.code, seat.playerId, req);
    this.seats = this.seats.filter((item) => store.dump(this.code).clubs.some((club) => club.playerId === item.playerId));
  }

  private async requestOrApply(playerId: string, op: LeagueOp) {
    if (!this.running && this.latest && playerId === this.latest.dump.commissionerId) this.begin(this.latest);
    if (this.running) {
      this.apply(this.userId, { ...op, actorId: playerId });
      await this.publish();
      return;
    }
    await this.requestHost({ ...op, actorId: playerId });
  }

  private async requestHost(req: WireOp) {
    const started = Date.now();
    let last = "Procurando o comissário. O celular dele precisa estar com a liga aberta.";
    while (Date.now() - started < 20000) {
      if (this.closed || !this.room || !this.play) throw new Error(last);
      const target = this.authorityUserId();
      if (target && target !== this.userId) {
        try {
          const res = await this.play.request(req, { target, timeoutMs: 8000 });
          if (!res.ok) throw new LeagueError(res.error);
          return;
        } catch (error) {
          if (error instanceof LeagueError) throw error;
          last = messageOf(error);
        }
      }
      await sleep(400);
    }
    throw new Error(last);
  }

  private authorityUserId(): string | null {
    const commissioner = this.latest?.dump.commissionerId;
    const seat = this.latest?.seats.find((item) => item.playerId === commissioner);
    if (seat) return seat.userId;
    const users = this.room?.getUsers() ?? {};
    for (const [userId, info] of Object.entries(users)) {
      if (info.roles.includes("admin")) return userId;
    }
    return null;
  }

  private async publish() {
    if (!this.store || !this.code || !this.mesa) return;
    const state: LigaWire = { dump: this.store.dump(this.code), seats: this.seats.map((seat) => ({ ...seat })) };
    this.latest = state;
    localStorage.setItem(CACHE_KEY, JSON.stringify(state));
    this.events.onState(state.dump, state.seats);
    await Promise.race([this.mesa.set(state), sleep(5000)]);
  }

  private async restoreIfCommissioner(token: string) {
    const cached = readCache();
    if (!cached || cached.dump.code !== shortCode(token)) return;
    const self = await this.room?.getSelf();
    const seat = cached.seats.find((item) => item.userId === self?.userId);
    if (!seat || seat.playerId !== cached.dump.commissionerId) return;
    this.begin(cached);
    await this.publish();
  }

  private async waitUntil(done: (state: LigaWire) => boolean) {
    const started = Date.now();
    while (Date.now() - started < 20000) {
      if (this.latest && done(this.latest)) return;
      await sleep(200);
    }
    throw new Error("A liga não chegou. Pede para o comissário abrir o link de novo.");
  }

  private stopAuthority() {
    this.running = false;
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
