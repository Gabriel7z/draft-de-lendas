import { useEffect, useRef, useState } from "react";
import { extractToken, setRoomHash, tokenFromLocation } from "../links";
import { clearSessionRoom, getPid, loadSession, saveSession } from "../session";
import type { Game } from "../useGame";
import { Mesh } from "./mesh";

export function useP2pGame(): Game {
  const meshRef = useRef<Mesh | null>(null);
  const [room, setRoom] = useState<Game["room"]>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const mesh = new Mesh({
      onState: (next) => {
        setRoom(next);
        setBooting(false);
        const saved = loadSession();
        if (next.youId) {
          const me = next.players.find((player) => player.id === next.youId);
          if (me && saved) {
            saveSession({ ...saved, code: next.code, nick: me.nickname, host: next.hostId === next.youId });
          }
        }
      },
      onError: (message) => setError(message),
      onLeft: () => {
        setRoom(null);
        clearSessionRoom();
        setRoomHash(null);
      },
      onConnection: setConnected,
    });
    meshRef.current = mesh;

    const token = tokenFromLocation();
    const saved = loadSession();
    const sameRoom = Boolean(token && saved && (saved.token === token || saved.code === token.split("~")[0]));
    const job = sameRoom && saved
      ? mesh.rejoin(saved.playerId, saved.nick, token, saved.host).catch((reason: unknown) => {
          setError(reason instanceof Error ? reason.message : "Não deu para voltar na sala.");
        })
      : Promise.resolve();
    void job.finally(() => setBooting(false));

    const onPop = () => {
      if (!tokenFromLocation()) void mesh.leave().catch(() => undefined);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      void mesh.close();
    };
  }, []);

  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(null), 5200);
    return () => window.clearTimeout(id);
  }, [error]);

  async function remember<T extends { code: string; token: string; playerId: string; nick: string; host: boolean }>(
    task: Promise<T>,
  ) {
    const opened = await task;
    saveSession(opened);
    setRoomHash(opened.token);
  }

  const mesh = () => {
    const current = meshRef.current;
    if (!current) throw new Error("Sem conexão.");
    return current;
  };

  const fail = async (task: Promise<unknown>) => {
    try {
      await task;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Não deu.";
      setError(message);
      throw reason instanceof Error ? reason : new Error(message);
    }
  };

  return {
    room,
    error,
    connected,
    booting,
    clearError: () => setError(null),
    create: async (nickname) => {
      await fail(remember(mesh().create(getPid(), nickname)));
    },
    join: async (nickname, raw) => {
      await fail(remember(mesh().join(getPid(), nickname, raw)));
    },
    watch: async (raw) => {
      const token = extractToken(raw);
      await fail(mesh().watch(token));
      setRoomHash(token);
    },
    settings: (settings) => fail(mesh().settings(settings)),
    shuffle: () => fail(mesh().shuffle()),
    kick: (targetId) => fail(mesh().kick(targetId)),
    leave: () => fail(mesh().leave()),
    start: () => fail(mesh().start()),
    formation: (formationId, lock) => fail(mesh().formation(formationId, lock)),
    pick: (refId, slot) => fail(mesh().pick(refId, slot)),
    swap: (from, to) => fail(mesh().swap(from, to)),
    lock: () => fail(mesh().lock()),
    force: () => fail(mesh().force()),
    rematch: () => fail(mesh().rematch()),
  };
}
