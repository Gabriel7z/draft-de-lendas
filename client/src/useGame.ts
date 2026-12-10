import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { PublicRoom, RoomSettings } from "../../shared/types";

const PID_KEY = "draft-lendas-pid";
const SESSION_KEY = "draft-lendas-session";

export interface Session {
  code: string;
  playerId: string;
  nick: string;
}

export function getPid(): string {
  let id = localStorage.getItem(PID_KEY) ?? "";
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(PID_KEY, id);
  }
  return id;
}

export function codeFromLocation(): string {
  const match = location.pathname.match(/^\/s\/([A-Za-z0-9]{4,6})\/?$/);
  return match ? match[1].toUpperCase() : "";
}

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed.code || !parsed.playerId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveSession(session: Session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

interface Ack {
  ok: boolean;
  error?: string;
  code?: string;
}

export function useGame() {
  const socketRef = useRef<Socket | null>(null);
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const socket = io({ transports: ["websocket", "polling"] });
    socketRef.current = socket;

    const resume = () => {
      const code = codeFromLocation();
      const saved = loadSession();
      if (!code || !saved || saved.code !== code) {
        setBooting(false);
        return;
      }
      socket.emit("room:resume", { code, playerId: saved.playerId }, (res: Ack) => {
        if (!res?.ok) setError(res?.error ?? "Não deu para voltar na sala.");
        setBooting(false);
      });
    };

    socket.on("connect", () => {
      setConnected(true);
      resume();
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("room:left", () => {
      setRoom(null);
      if (location.pathname !== "/") history.pushState({}, "", "/");
    });
    socket.on("room:state", (state: PublicRoom) => {
      setRoom(state);
      setBooting(false);
      const url = `/s/${state.code}`;
      if (location.pathname !== url) history.pushState({ code: state.code }, "", url);
      if (state.youId) {
        const me = state.players.find((player) => player.id === state.youId);
        if (me) saveSession({ code: state.code, playerId: state.youId, nick: me.nickname });
      }
    });
    socket.on("room:error", (payload: { message?: string }) => {
      setError(payload.message ?? "A sala caiu.");
    });

    return () => {
      socket.close();
    };
  }, []);

  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(null), 4600);
    return () => window.clearTimeout(id);
  }, [error]);

  async function send(event: string, payload: object = {}) {
    const socket = socketRef.current;
    if (!socket) throw new Error("Sem conexão.");
    const res = await new Promise<Ack>((resolve, reject) => {
      socket.timeout(8000).emit(event, payload, (err: Error | null, body: Ack) => {
        if (err) reject(new Error("O servidor não respondeu."));
        else resolve(body);
      });
    });
    if (!res?.ok) {
      const message = res?.error ?? "Não deu.";
      setError(message);
      throw new Error(message);
    }
  }

  const pid = () => getPid();

  return {
    room,
    error,
    connected,
    booting,
    clearError: () => setError(null),
    create: (nickname: string) => send("room:create", { playerId: pid(), nickname }),
    join: (nickname: string, code: string) => send("room:join", { playerId: pid(), nickname, code }),
    watch: (code: string) => send("room:watch", { code }),
    settings: (settings: RoomSettings) => send("room:settings", { settings }),
    shuffle: () => send("room:shuffle"),
    kick: (targetId: string) => send("room:kick", { targetId }),
    leave: () => send("room:leave"),
    start: () => send("room:start"),
    formation: (formationId: string, lock: boolean) => send("room:formation", { formationId, lock }),
    pick: (refId: string, slot: number | "auto" | "coach") => send("room:pick", { refId, slot }),
    swap: (from: number, to: number) => send("room:swap", { from, to }),
    lock: () => send("room:lock"),
    force: () => send("room:force"),
    rematch: () => send("room:rematch"),
  };
}

export type Game = ReturnType<typeof useGame>;

export function useRemaining(serverNow: number, deadline: number | null): number | null {
  const skew = useRef(serverNow - Date.now());
  const seen = useRef(serverNow);
  const [now, setNow] = useState(() => Date.now());
  if (seen.current !== serverNow) {
    seen.current = serverNow;
    skew.current = serverNow - Date.now();
  }
  useEffect(() => {
    if (!deadline) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [deadline]);
  if (!deadline) return null;
  return Math.max(0, deadline - (now + skew.current));
}
