import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { shortCode } from "../../shared/links";
import type { PublicRoom, RoomSettings } from "../../shared/types";
import { setRoomHash, tokenFromLocation } from "./links";
import { getPid, loadSession, saveSession } from "./session";
import type { Game } from "./useGame";

interface Ack {
  ok: boolean;
  error?: string;
  code?: string;
}

export function useServerGame(): Game {
  const socketRef = useRef<Socket | null>(null);
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const socket = io({ transports: ["websocket", "polling"] });
    socketRef.current = socket;

    const resume = () => {
      const token = tokenFromLocation();
      const saved = loadSession();
      if (!token || !saved || saved.code !== shortCode(token)) {
        setBooting(false);
        return;
      }
      socket.emit("room:resume", { code: saved.code, playerId: saved.playerId }, (res: Ack) => {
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
      setRoomHash(null);
    });
    socket.on("room:state", (state: PublicRoom) => {
      setRoom(state);
      setBooting(false);
      setRoomHash(state.code);
      if (state.youId) {
        const me = state.players.find((player) => player.id === state.youId);
        if (me) {
          saveSession({
            code: state.code,
            token: state.code,
            playerId: state.youId,
            nick: me.nickname,
            host: state.hostId === state.youId,
          });
        }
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
    join: (nickname: string, raw: string) => send("room:join", { playerId: pid(), nickname, code: shortCode(raw) }),
    watch: (raw: string) => send("room:watch", { code: shortCode(raw) }),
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
