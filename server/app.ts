import { createServer, type Server as HttpServer } from "node:http";
import path from "node:path";
import express, { type Express } from "express";
import { Server, type Socket } from "socket.io";
import { coaches } from "../shared/data/coaches";
import { legends } from "../shared/legends";
import { GameError, RoomStore } from "./store";
import type { PublicRoom, RoomSettings } from "../shared/types";

const AI_SYSTEM = [
  "Você é o comentarista de um jogo entre amigos chamado Draft de Lendas.",
  "Fale português do Brasil, no ritmo de transmissão: empolgado, claro, bem-humorado, sem ofensa.",
  "Não invente jogador, nota ou placar. Use só os dados recebidos.",
  "Escreva de 3 a 5 parágrafos curtos.",
  "Comece por quem teve a maior nota de time. Compare os outros elencos, diga o que cada um acertou e onde o time ficou curto.",
  "Feche com o campeonato de campo neutro e cite os placares exatamente como vieram.",
  "Não use hashtag. Não diga que é uma inteligência artificial.",
].join(" ");

export interface GameServer {
  app: Express;
  httpServer: HttpServer;
  io: Server;
  store: RoomStore;
  close: () => Promise<void>;
}

export function createGameServer(now?: () => number): GameServer {
  const store = new RoomStore(now);
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, { cors: { origin: "*" } });
  const links = new Map<string, number>();
  const aiStarted = new Set<string>();

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, legends: legends.length, coaches: coaches.length });
  });

  if (process.env.NODE_ENV === "production") {
    const dist = path.resolve(process.cwd(), "dist");
    app.use(express.static(dist));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api") || req.path.startsWith("/socket.io")) return next();
      res.sendFile(path.join(dist, "index.html"));
    });
  }

  const linkKey = (code: string, playerId: string) => `${code}:${playerId}`;

  const release = (socket: { data: Record<string, unknown> }) => {
    const code = socket.data.code;
    const playerId = socket.data.playerId;
    if (typeof code !== "string" || typeof playerId !== "string") return;
    const key = linkKey(code, playerId);
    const left = (links.get(key) ?? 1) - 1;
    if (left <= 0) {
      links.delete(key);
      store.setConnected(code, playerId, false);
    } else {
      links.set(key, left);
    }
    delete socket.data.code;
    delete socket.data.playerId;
  };

  const attach = (socket: Socket, code: string, playerId: string) => {
    if (socket.data.code === code && socket.data.playerId === playerId) {
      store.setConnected(code, playerId, true);
      void socket.join(code);
      return;
    }
    release(socket);
    void socket.join(code);
    socket.data.code = code;
    socket.data.playerId = playerId;
    const key = linkKey(code, playerId);
    links.set(key, (links.get(key) ?? 0) + 1);
    store.setConnected(code, playerId, true);
  };

  const broadcast = (code: string) => {
    let room: PublicRoom;
    try {
      room = store.present(code, null, true);
    } catch {
      io.to(code).emit("room:error", { message: "Essa sala não existe mais." });
      return;
    }
    if (room.phase === "results") {
      if (!aiStarted.has(code)) {
        aiStarted.add(code);
        void narrateWithAi(store, code, room).then((updated) => {
          if (updated) broadcast(code);
        });
      }
    } else {
      aiStarted.delete(code);
    }
    const sockets = io.sockets.adapter.rooms.get(code);
    if (!sockets) return;
    for (const id of sockets) {
      const socket = io.sockets.sockets.get(id);
      if (!socket) continue;
      const youId = typeof socket.data.playerId === "string" ? socket.data.playerId : null;
      socket.emit("room:state", store.present(code, youId, !youId));
    }
  };

  io.on("connection", (socket) => {
    const done = (ack: unknown, fn: () => string | undefined) => {
      try {
        const code = fn();
        if (typeof ack === "function") ack({ ok: true, code });
        if (code) broadcast(code);
      } catch (error) {
        if (typeof ack === "function") ack({ ok: false, error: messageOf(error) });
      }
    };

    socket.on("room:create", (payload: Payload, ack: unknown) => {
      done(ack, () => {
        const room = store.create(needId(payload?.playerId), String(payload?.nickname ?? ""));
        attach(socket, room.code, needId(payload?.playerId));
        return room.code;
      });
    });

    socket.on("room:join", (payload: Payload, ack: unknown) => {
      done(ack, () => {
        const room = store.join(String(payload?.code ?? ""), needId(payload?.playerId), String(payload?.nickname ?? ""));
        attach(socket, room.code, needId(payload?.playerId));
        return room.code;
      });
    });

    socket.on("room:resume", (payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = String(payload?.code ?? "");
        const playerId = needId(payload?.playerId);
        const room = store.resume(code, playerId);
        attach(socket, room.code, playerId);
        return room.code;
      });
    });

    socket.on("room:watch", (payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = String(payload?.code ?? "");
        store.watch(code);
        release(socket);
        void socket.join(code);
        socket.data.watching = code;
        return code;
      });
    });

    socket.on("room:settings", (payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = boundCode(socket);
        store.updateSettings(code, boundPlayer(socket), payload?.settings as RoomSettings);
        return code;
      });
    });

    socket.on("room:shuffle", (_payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = boundCode(socket);
        store.shuffle(code, boundPlayer(socket));
        return code;
      });
    });

    socket.on("room:kick", (payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = boundCode(socket);
        store.kick(code, boundPlayer(socket), needId(payload?.targetId));
        return code;
      });
    });

    socket.on("room:leave", (_payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = boundCode(socket);
        const playerId = boundPlayer(socket);
        store.leave(code, playerId);
        release(socket);
        void socket.leave(code);
        socket.emit("room:left");
        return code;
      });
    });

    socket.on("room:start", (_payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = boundCode(socket);
        store.start(code, boundPlayer(socket));
        return code;
      });
    });

    socket.on("room:formation", (payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = boundCode(socket);
        store.setFormation(code, boundPlayer(socket), String(payload?.formationId ?? ""), Boolean(payload?.lock));
        return code;
      });
    });

    socket.on("room:pick", (payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = boundCode(socket);
        const slot = payload?.slot === "auto" || payload?.slot === "coach" ? payload.slot : Number(payload?.slot);
        store.pick(code, boundPlayer(socket), String(payload?.refId ?? ""), slot);
        return code;
      });
    });

    socket.on("room:swap", (payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = boundCode(socket);
        store.swap(code, boundPlayer(socket), Number(payload?.from), Number(payload?.to));
        return code;
      });
    });

    socket.on("room:lock", (_payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = boundCode(socket);
        store.lock(code, boundPlayer(socket));
        return code;
      });
    });

    socket.on("room:force", (_payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = boundCode(socket);
        store.forceFinish(code, boundPlayer(socket));
        return code;
      });
    });

    socket.on("room:rematch", (_payload: Payload, ack: unknown) => {
      done(ack, () => {
        const code = boundCode(socket);
        store.rematch(code, boundPlayer(socket));
        return code;
      });
    });

    socket.on("disconnect", () => {
      const code = typeof socket.data.code === "string" ? socket.data.code : "";
      release(socket);
      if (code) broadcast(code);
    });
  });

  const timer = setInterval(() => {
    for (const code of store.tick()) broadcast(code);
  }, 400);
  timer.unref?.();

  return {
    app,
    httpServer,
    io,
    store,
    close: () =>
      new Promise((resolve) => {
        clearInterval(timer);
        io.close();
        httpServer.close(() => resolve());
      }),
  };
}

type Payload = {
  playerId?: string;
  nickname?: string;
  code?: string;
  targetId?: string;
  formationId?: string;
  lock?: boolean;
  refId?: string;
  slot?: number | "auto" | "coach";
  from?: number;
  to?: number;
  settings?: RoomSettings;
};

function boundCode(socket: { data: Record<string, unknown> }): string {
  if (typeof socket.data.code !== "string") throw new GameError("Entra numa sala primeiro.");
  return socket.data.code;
}

function boundPlayer(socket: { data: Record<string, unknown> }): string {
  if (typeof socket.data.playerId !== "string") throw new GameError("Entra numa sala primeiro.");
  return socket.data.playerId;
}

function needId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9-]{8,80}$/.test(value)) {
    throw new GameError("Não deu para reconhecer este celular.");
  }
  return value;
}

function messageOf(error: unknown): string {
  return error instanceof GameError ? error.message : "Não deu para completar.";
}

async function narrateWithAi(store: RoomStore, code: string, room: PublicRoom): Promise<boolean> {
  const key = process.env.LLM_API_KEY || process.env.OPENAI_API_KEY;
  if (!key || !room.results || !room.commentary) return false;
  const base = (process.env.LLM_BASE_URL || process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.LLM_MODEL || process.env.OPENAI_MODEL || "gpt-4o-mini";
  const brief = roomBrief(room);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.8,
        messages: [
          { role: "system", content: AI_SYSTEM },
          { role: "user", content: JSON.stringify(brief) },
        ],
      }),
    });
    if (!response.ok) return false;
    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) return false;
    store.setCommentary(code, text, "ai");
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function roomBrief(room: PublicRoom) {
  const nick = new Map(room.players.map((player) => [player.id, player.nickname]));
  return {
    vencedorNotaDeTime: nick.get(room.results?.winnerId ?? ""),
    campeaoCampoNeutro: nick.get(room.results?.simWinnerId ?? ""),
    times: room.results?.ratings.map((rating) => ({
      apelido: nick.get(rating.playerId),
      notaElenco: rating.squad,
      notaTime: rating.team,
      equilibrio: rating.balance,
      tecnico: rating.coachBonus,
      defesa: rating.def,
      meio: rating.mid,
      ataque: rating.att,
      goleiro: rating.gk,
      estrela: rating.star,
      acertos: rating.strengths,
      curto: rating.weaknesses,
    })),
    placares: room.results?.matches.map((match) => ({
      mandante: nick.get(match.homeId),
      golsMandante: match.homeGoals,
      visitante: nick.get(match.awayId),
      golsVisitante: match.awayGoals,
    })),
  };
}
