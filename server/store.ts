import { BANK_NOTE, DISCONNECT_AUTOPICK_MS, FREE_MINUTE_OPTIONS, MAX_PLAYERS, MIN_PLAYERS, PICK_SECOND_OPTIONS, ratingConfig } from "../shared/config";
import { buildCommentary } from "../shared/commentary";
import { coachById, coaches } from "../shared/data/coaches";
import { DEFAULT_FORMATION, formationById, formationOrDefault, positionPenalty } from "../shared/formations";
import { legendById, legends } from "../shared/legends";
import { bestSlotFor, rateSquad, remapSlots } from "../shared/ratings";
import { buildResults } from "../shared/simulate";
import { cleanNick, randomCode } from "../shared/text";
import { snakePlayerId } from "../shared/turn";
import type { Commentary, Mode, Phase, PublicPlayer, PublicRoom, Results, RoomDump, RoomSettings } from "../shared/types";

export class GameError extends Error {}

interface Member {
  id: string;
  nickname: string;
  connected: boolean;
  formationId: string;
  formationLocked: boolean;
  slots: (string | null)[];
  coachId: string | null;
  ready: boolean;
}

interface Room {
  code: string;
  hostId: string;
  settings: RoomSettings;
  phase: Phase;
  players: Member[];
  pickIndex: number;
  deadline: number | null;
  results: Results | null;
  commentary: Commentary | null;
  createdAt: number;
}

const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_ROOMS = 200;

export class RoomStore {
  private rooms = new Map<string, Room>();

  constructor(private now: () => number = Date.now) {}

  create(playerId: string, nickname: string, preferredCode?: string): PublicRoom {
    this.dropIfLobbyingElsewhere(playerId);
    const nick = this.nick(nickname);
    const room = this.makeRoom(playerId, nick, preferredCode);
    this.rooms.set(room.code, room);
    this.prune();
    return this.present(room, playerId, false);
  }

  join(code: string, playerId: string, nickname: string): PublicRoom {
    const room = this.must(code);
    const existing = room.players.find((player) => player.id === playerId);
    if (existing) {
      existing.connected = true;
      return this.present(room, playerId, false);
    }
    if (room.phase !== "lobby") throw new GameError("A rodada já começou. Dá para acompanhar, sem entrar no draft.");
    if (room.players.length >= MAX_PLAYERS) throw new GameError("Sala cheia. O máximo é 8.");
    this.dropIfLobbyingElsewhere(playerId);
    room.players.push(this.member(playerId, this.nick(nickname)));
    return this.present(room, playerId, false);
  }

  resume(code: string, playerId: string): PublicRoom {
    const room = this.must(code);
    const existing = room.players.find((player) => player.id === playerId);
    if (!existing) throw new GameError("Você não está nessa sala.");
    existing.connected = true;
    return this.present(room, playerId, false);
  }

  watch(code: string): PublicRoom {
    return this.present(this.must(code), null, true);
  }

  leave(code: string, playerId: string): void {
    const room = this.rooms.get(this.cleanCode(code));
    if (!room) return;
    if (room.phase !== "lobby") {
      this.setConnected(code, playerId, false);
      return;
    }
    room.players = room.players.filter((player) => player.id !== playerId);
    if (!room.players.length) {
      this.rooms.delete(room.code);
      return;
    }
    if (room.hostId === playerId) room.hostId = room.players[0].id;
  }

  setConnected(code: string, playerId: string, connected: boolean): void {
    const room = this.rooms.get(this.cleanCode(code));
    const player = room?.players.find((item) => item.id === playerId);
    if (!room || !player || player.connected === connected) return;
    player.connected = connected;
    if (room.phase === "formation" || (room.phase === "draft" && room.settings.mode === "snake")) {
      this.arm(room);
    }
  }

  updateSettings(code: string, playerId: string, settings: RoomSettings): PublicRoom {
    const room = this.must(code);
    this.host(room, playerId);
    if (room.phase !== "lobby") throw new GameError("As regras travam quando a rodada começa.");
    if (settings.mode !== "snake" && settings.mode !== "free") throw new GameError("Modo inválido.");
    if (!(PICK_SECOND_OPTIONS as readonly number[]).includes(settings.pickSeconds)) {
      throw new GameError("Tempo de escolha inválido.");
    }
    if (!(FREE_MINUTE_OPTIONS as readonly number[]).includes(settings.freeMinutes)) {
      throw new GameError("Tempo do modo livre inválido.");
    }
    room.settings = { ...settings };
    return this.present(room, playerId, false);
  }

  shuffle(code: string, playerId: string): void {
    const room = this.must(code);
    this.host(room, playerId);
    if (room.phase !== "lobby") throw new GameError("A ordem só muda na sala de espera.");
    for (let i = room.players.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [room.players[i], room.players[j]] = [room.players[j], room.players[i]];
    }
  }

  kick(code: string, playerId: string, targetId: string): void {
    const room = this.must(code);
    this.host(room, playerId);
    if (room.phase !== "lobby") throw new GameError("Só dá para tirar alguém antes de começar.");
    if (targetId === room.hostId) throw new GameError("O anfitrião fica na sala.");
    room.players = room.players.filter((player) => player.id !== targetId);
  }

  start(code: string, playerId: string): void {
    const room = this.must(code);
    this.host(room, playerId);
    if (room.phase !== "lobby") throw new GameError("A rodada já começou.");
    if (room.players.length < MIN_PLAYERS) throw new GameError("Chama mais alguém. O mínimo é 2.");
    if (room.players.filter((player) => player.connected).length < MIN_PLAYERS) {
      throw new GameError("Precisa de duas pessoas online.");
    }
    for (const player of room.players) {
      player.slots = emptySlots();
      player.coachId = null;
      player.ready = false;
      player.formationLocked = false;
      player.formationId = formationById.has(player.formationId) ? player.formationId : DEFAULT_FORMATION;
    }
    room.pickIndex = 0;
    room.results = null;
    room.commentary = null;
    room.deadline = null;
    room.phase = room.settings.mode === "snake" ? "formation" : "draft";
    if (room.phase === "draft" && room.settings.freeMinutes > 0) {
      room.deadline = this.now() + room.settings.freeMinutes * 60_000;
    } else {
      this.arm(room);
    }
  }

  setFormation(code: string, playerId: string, formationId: string, lock: boolean): void {
    const room = this.must(code);
    const player = this.player(room, playerId);
    if (room.phase !== "formation" && room.phase !== "draft") {
      throw new GameError("A formação não muda agora.");
    }
    if (player.ready) throw new GameError("Elenco fechado. A formação ficou.");
    if (!formationById.has(formationId)) throw new GameError("Essa formação não existe.");
    player.slots = remapSlots(player.slots, formationId);
    player.formationId = formationId;
    if (room.phase === "formation" && lock) {
      player.formationLocked = true;
      if (room.players.every((item) => item.formationLocked)) {
        room.phase = "draft";
        room.pickIndex = 0;
        room.deadline = null;
        this.afterSnake(room);
      }
    }
  }

  pick(code: string, playerId: string, refId: string, slot: number | "auto" | "coach"): void {
    const room = this.must(code);
    const player = this.player(room, playerId);
    if (room.phase !== "draft") throw new GameError("Ainda não é hora de escalar.");
    if (room.settings.mode === "snake" && this.turnId(room) !== playerId) {
      throw new GameError("Não é a sua vez.");
    }
    if (player.ready) throw new GameError("Você já fechou o elenco.");

    const legend = legendById.get(refId);
    const coach = coachById.get(refId);
    if (!legend && !coach) throw new GameError("Esse nome não está no banco.");

    if (coach) {
      if (slot !== "coach" && slot !== "auto") throw new GameError("Técnico fica no banco, não no campo.");
      this.assertAvailable(room, player, coach.id);
      player.coachId = coach.id;
    } else if (legend) {
      if (slot === "coach") throw new GameError("Jogador de linha não entra no banco do técnico.");
      if (player.slots.includes(legend.id)) {
        throw new GameError("Esse nome já está no seu time. Arraste para trocar de lugar.");
      }
      this.assertAvailable(room, player, legend.id);
      const index = slot === "auto" ? bestSlotFor(legend.positions, player.formationId, player.slots) : slot;
      if (index < 0 || index > 10 || !Number.isInteger(index)) {
        throw new GameError("As onze vagas estão cheias.");
      }
      player.slots[index] = legend.id;
    }

    if (room.settings.mode === "snake") {
      room.pickIndex += 1;
      room.deadline = null;
      this.afterSnake(room);
    }
  }

  swap(code: string, playerId: string, from: number, to: number): void {
    const room = this.must(code);
    const player = this.player(room, playerId);
    if (room.phase !== "draft" && room.phase !== "formation") throw new GameError("Agora não dá para mexer no time.");
    if (player.ready) throw new GameError("Elenco fechado.");
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from > 10 || to > 10) {
      throw new GameError("Posição inválida.");
    }
    const next = player.slots[from];
    player.slots[from] = player.slots[to];
    player.slots[to] = next;
  }

  lock(code: string, playerId: string): void {
    const room = this.must(code);
    const player = this.player(room, playerId);
    if (room.phase !== "draft" || room.settings.mode !== "free") {
      throw new GameError("Neste modo o elenco fecha sozinho, na sua vez.");
    }
    if (!this.isFull(player)) throw new GameError("Falta jogador ou técnico para fechar.");
    player.ready = true;
    if (room.players.every((item) => item.ready)) this.finish(room);
  }

  forceFinish(code: string, playerId: string): void {
    const room = this.must(code);
    this.host(room, playerId);
    if (room.phase !== "draft" || room.settings.mode !== "free") {
      throw new GameError("Só o modo livre encerra no botão.");
    }
    for (const player of room.players) {
      this.autoFill(room, player);
      player.ready = true;
    }
    this.finish(room);
  }

  rematch(code: string, playerId: string): void {
    const room = this.must(code);
    this.host(room, playerId);
    if (room.phase !== "results") throw new GameError("A revanche sai quando o resultado aparece.");
    room.phase = "lobby";
    room.results = null;
    room.commentary = null;
    room.deadline = null;
    room.pickIndex = 0;
    for (const player of room.players) {
      player.slots = emptySlots();
      player.coachId = null;
      player.ready = false;
      player.formationLocked = false;
    }
  }

  setHost(code: string, playerId: string): void {
    const room = this.must(code);
    if (!room.players.some((player) => player.id === playerId)) {
      throw new GameError("Esse jogador não está na sala.");
    }
    room.hostId = playerId;
  }

  dump(code: string): RoomDump {
    const room = this.must(code);
    return {
      code: room.code,
      hostId: room.hostId,
      settings: { ...room.settings },
      phase: room.phase,
      players: room.players.map((player) => this.publicPlayer(player)),
      pickIndex: room.pickIndex,
      deadline: room.deadline,
      results: room.results,
      commentary: room.commentary,
      createdAt: room.createdAt,
    };
  }

  load(dump: RoomDump): void {
    this.rooms.set(dump.code, {
      code: dump.code,
      hostId: dump.hostId,
      settings: { ...dump.settings },
      phase: dump.phase,
      players: dump.players.map((player) => ({
        id: player.id,
        nickname: player.nickname,
        connected: player.connected,
        formationId: player.formationId,
        formationLocked: player.formationLocked,
        slots: [...player.slots],
        coachId: player.coachId,
        ready: player.ready,
      })),
      pickIndex: dump.pickIndex,
      deadline: dump.deadline,
      results: dump.results,
      commentary: dump.commentary,
      createdAt: dump.createdAt,
    });
  }

  setCommentary(code: string, text: string, source: Commentary["source"]): void {
    const room = this.rooms.get(this.cleanCode(code));
    if (!room || room.phase !== "results" || !text.trim()) return;
    room.commentary = { text: text.trim(), source };
  }

  /** Avança o relógio das salas. Devolve os códigos que mudaram. */
  tick(at = this.now()): string[] {
    const changed: string[] = [];
    for (const room of [...this.rooms.values()]) {
      if (at - room.createdAt > ROOM_TTL_MS) {
        this.rooms.delete(room.code);
        changed.push(room.code);
        continue;
      }
      if (!room.deadline || at < room.deadline) continue;
      room.deadline = null;
      if (room.phase === "formation") {
        for (const player of room.players) player.formationLocked = true;
        room.phase = "draft";
        room.pickIndex = 0;
        this.afterSnake(room);
      } else if (room.phase === "draft" && room.settings.mode === "snake") {
        const current = this.turnId(room);
        const player = current ? room.players.find((item) => item.id === current) : undefined;
        if (player) this.autoOne(room, player);
        room.pickIndex += 1;
        this.afterSnake(room);
      } else if (room.phase === "draft" && room.settings.mode === "free") {
        for (const player of room.players) {
          this.autoFill(room, player);
          player.ready = true;
        }
        this.finish(room);
      }
      changed.push(room.code);
    }
    return changed;
  }

  present(codeOrRoom: string | Room, youId: string | null, spectator: boolean): PublicRoom {
    const room = typeof codeOrRoom === "string" ? this.must(codeOrRoom) : codeOrRoom;
    const players = room.players.map((player) => this.publicPlayer(player));
    const taken = new Set<string>();
    if (room.settings.mode === "snake") {
      for (const player of room.players) {
        for (const id of player.slots) if (id) taken.add(id);
        if (player.coachId) taken.add(player.coachId);
      }
    }
    const known = Boolean(youId && room.players.some((player) => player.id === youId));
    return {
      code: room.code,
      phase: room.phase,
      settings: { ...room.settings },
      hostId: room.hostId,
      players,
      youId: known ? youId : null,
      spectator: !known || spectator,
      turnPlayerId: room.phase === "draft" && room.settings.mode === "snake" ? this.turnId(room) : null,
      deadline: room.deadline,
      pickIndex: room.pickIndex,
      takenIds: [...taken],
      results: room.results,
      commentary: room.commentary,
      serverNow: this.now(),
    };
  }

  private makeRoom(hostId: string, nickname: string, preferred?: string): Room {
    const wanted = preferred?.toUpperCase().replace(/[^A-Z0-9]/g, "") ?? "";
    let code = wanted.length >= 4 && wanted.length <= 6 ? wanted : randomCode();
    while (this.rooms.has(code)) code = randomCode();
    return {
      code,
      hostId,
      settings: { mode: "snake", pickSeconds: 0, freeMinutes: 0 },
      phase: "lobby",
      players: [this.member(hostId, nickname)],
      pickIndex: 0,
      deadline: null,
      results: null,
      commentary: null,
      createdAt: this.now(),
    };
  }

  private member(id: string, nickname: string): Member {
    return {
      id,
      nickname,
      connected: true,
      formationId: DEFAULT_FORMATION,
      formationLocked: false,
      slots: emptySlots(),
      coachId: null,
      ready: false,
    };
  }

  private publicPlayer(player: Member): PublicPlayer {
    return {
      id: player.id,
      nickname: player.nickname,
      connected: player.connected,
      formationId: player.formationId,
      formationLocked: player.formationLocked,
      slots: [...player.slots],
      coachId: player.coachId,
      ready: player.ready,
    };
  }

  private afterSnake(room: Room): void {
    if (room.settings.mode !== "snake" || room.phase !== "draft") return;
    if (room.players.every((player) => this.isFull(player))) {
      this.finish(room);
      return;
    }
    for (let hop = 0; hop <= room.players.length; hop++) {
      const id = this.turnId(room);
      const player = room.players.find((item) => item.id === id);
      if (player && !this.isFull(player)) {
        this.arm(room);
        return;
      }
      room.pickIndex += 1;
    }
    this.finish(room);
  }

  private finish(room: Room): void {
    if (room.phase === "results") return;
    for (const player of room.players) this.autoFill(room, player);
    const players = room.players.map((player) => this.publicPlayer(player));
    const ratings = players.map((player) =>
      rateSquad({
        playerId: player.id,
        formationId: player.formationId,
        slots: player.slots,
        coachId: player.coachId,
      }),
    );
    const coachPeaks = new Map(players.map((player) => [player.id, coachById.get(player.coachId ?? "")?.peak ?? ratingConfig.coachBaseline]));
    const nicks = new Map(players.map((player) => [player.id, player.nickname]));
    const seedText = [
      room.code,
      ...players.map((player) => [player.id, player.formationId, player.coachId ?? "", ...player.slots].join(",")),
    ].join("|");
    const results = buildResults(ratings, coachPeaks, seedText, nicks);
    room.results = results;
    room.commentary = { text: buildCommentary(players, results), source: "template" };
    room.phase = "results";
    room.deadline = null;
  }

  private autoFill(room: Room, player: Member): void {
    for (let step = 0; step < 16 && !this.isFull(player); step++) {
      const before = `${player.slots.join(".")}|${player.coachId}`;
      this.autoOne(room, player);
      if (`${player.slots.join(".")}|${player.coachId}` === before) return;
    }
  }

  private autoOne(room: Room, player: Member): void {
    const empty = player.slots.map((id, index) => (id ? -1 : index)).filter((index) => index >= 0);
    const blocked = this.blocked(room, player);
    if (empty.length) {
      const formation = formationOrDefault(player.formationId);
      let best: { id: string; slot: number; score: number } | null = null;
      for (const legend of legends) {
        if (blocked.has(legend.id)) continue;
        for (const slot of empty) {
          const score = legend.peak - positionPenalty(legend.positions, formation.slots[slot].pos);
          if (!best || score > best.score) best = { id: legend.id, slot, score };
        }
      }
      if (best) player.slots[best.slot] = best.id;
      return;
    }
    if (!player.coachId) {
      const coach = coaches.filter((item) => !blocked.has(item.id)).sort((a, b) => b.peak - a.peak)[0];
      if (coach) player.coachId = coach.id;
    }
  }

  private blocked(room: Room, player: Member): Set<string> {
    const blocked = new Set<string>();
    const source = room.settings.mode === "snake" ? room.players : [player];
    for (const item of source) {
      for (const id of item.slots) if (id) blocked.add(id);
      if (item.coachId) blocked.add(item.coachId);
    }
    return blocked;
  }

  private assertAvailable(room: Room, player: Member, refId: string): void {
    if (room.settings.mode !== "snake") return;
    for (const other of room.players) {
      if (other.id === player.id) continue;
      if (other.slots.includes(refId) || other.coachId === refId) {
        throw new GameError("Quem pegou primeiro levou.");
      }
    }
  }

  private arm(room: Room): void {
    if (room.phase === "formation") {
      if (room.players.every((player) => player.formationLocked)) return;
      if (room.settings.pickSeconds > 0) {
        if (!room.deadline) room.deadline = this.now() + room.settings.pickSeconds * 1000;
        return;
      }
      const stuck = room.players.some((player) => !player.formationLocked && !player.connected);
      room.deadline = stuck ? (room.deadline ?? this.now() + DISCONNECT_AUTOPICK_MS) : null;
      return;
    }
    if (room.phase !== "draft" || room.settings.mode !== "snake") return;
    const currentId = this.turnId(room);
    const current = room.players.find((player) => player.id === currentId);
    if (!current) {
      room.deadline = null;
      return;
    }
    if (room.settings.pickSeconds > 0) {
      if (!room.deadline) room.deadline = this.now() + room.settings.pickSeconds * 1000;
      return;
    }
    room.deadline = current.connected ? null : (room.deadline ?? this.now() + DISCONNECT_AUTOPICK_MS);
  }

  private turnId(room: Room): string | null {
    return snakePlayerId(
      room.players.map((player) => player.id),
      room.pickIndex,
    );
  }

  private isFull(player: Member): boolean {
    return player.slots.length === 11 && player.slots.every(Boolean) && Boolean(player.coachId);
  }

  private host(room: Room, playerId: string): void {
    if (room.hostId !== playerId) throw new GameError("Só o anfitrião mexe nisso.");
  }

  private player(room: Room, playerId: string): Member {
    const player = room.players.find((item) => item.id === playerId);
    if (!player) throw new GameError("Você não está nessa sala.");
    return player;
  }

  private must(code: string): Room {
    const room = this.rooms.get(this.cleanCode(code));
    if (!room) throw new GameError("Essa sala não existe ou já expirou.");
    return room;
  }

  private cleanCode(code: string): string {
    return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  private nick(raw: string): string {
    const nick = cleanNick(raw);
    if (!nick) throw new GameError("O apelido precisa ter de 2 a 16 letras.");
    return nick;
  }

  private dropIfLobbyingElsewhere(playerId: string): void {
    for (const room of this.rooms.values()) {
      if (!room.players.some((player) => player.id === playerId)) continue;
      if (room.phase === "lobby") this.leave(room.code, playerId);
      else throw new GameError(`Você ainda está na sala ${room.code}.`);
    }
  }

  private prune(): void {
    if (this.rooms.size <= MAX_ROOMS) return;
    const oldest = [...this.rooms.values()].sort((a, b) => a.createdAt - b.createdAt)[0];
    if (oldest) this.rooms.delete(oldest.code);
  }
}

export const bankNote = BANK_NOTE;

function emptySlots(): (string | null)[] {
  return Array.from({ length: 11 }, () => null);
}

export type { Mode };
