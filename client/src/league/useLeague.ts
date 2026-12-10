import { useEffect, useRef, useState } from "react";
import { LeagueError, LeagueStore } from "../../../shared/league/store";
import { encodeBackup } from "../../../shared/league/storage";
import type { ClubInput, LeagueDump, LeagueOp, LeagueSeat, LeagueSettings, PendingAction, StoredLeague } from "../../../shared/league/types";
import { shortCode } from "../../../shared/links";
import { leagueTokenFromLocation, setLeagueHash } from "../links";
import { LeagueMesh } from "../p2p/leagueMesh";
import { getPid } from "../session";
import { browserLeagueStorage } from "./browserStorage";

export function useLeague(active: boolean) {
  const playerId = useRef(getPid()).current;
  const meshRef = useRef<LeagueMesh | null>(null);
  const soloRef = useRef<LeagueStore | null>(null);
  const [dump, setDump] = useState<LeagueDump | null>(null);
  const [seats, setSeats] = useState<LeagueSeat[]>([]);
  const [saved, setSaved] = useState<StoredLeague[]>([]);
  const [pending, setPending] = useState<PendingAction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [booting, setBooting] = useState(true);
  const [token, setToken] = useState("");
  const tokenRef = useRef("");

  async function refreshSaved() {
    setSaved(await browserLeagueStorage.list());
  }

  async function persist(next: LeagueDump, nextSeats: LeagueSeat[], role: StoredLeague["role"], nextToken: string) {
    await browserLeagueStorage.save({ dump: next, seats: nextSeats, role, token: nextToken, updatedAt: Date.now() });
    await refreshSaved();
  }

  useEffect(() => {
    if (!active) return;
    const mesh = new LeagueMesh({
      onState: (next, nextSeats) => {
        setDump(next);
        setSeats(nextSeats);
        const role = next.mode === "solo" ? "solo" : next.commissionerId === playerId ? "commissioner" : "member";
        void persist(next, nextSeats, role, tokenRef.current);
        setBooting(false);
      },
      onError: (message) => setError(message),
      onLeft: () => {
        setDump(null);
        setLeagueHash(null);
      },
      onConnection: setConnected,
    });
    meshRef.current = mesh;
    void refreshSaved();
    const hash = leagueTokenFromLocation();
    const job = (async () => {
      if (!hash) return;
      const records = await browserLeagueStorage.list();
      const known = records.find((record) => record.token === hash || record.dump.code === shortCode(hash));
      if (!known || !known.dump.clubs.some((club) => club.playerId === playerId)) return;
      const opened = await mesh.rejoin(playerId, hash);
      tokenRef.current = opened.token;
      setToken(opened.token);
      setLeagueHash(opened.token);
    })();
    void job.catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Não deu para abrir a liga.")).finally(() => setBooting(false));
    return () => {
      void mesh.close();
    };
    // The token used on the first save is filled in after rejoin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(null), 5200);
    return () => window.clearTimeout(id);
  }, [error]);

  async function rememberFriends(task: Promise<{ code: string; token: string; host: boolean }>) {
    const opened = await task;
    tokenRef.current = opened.token;
    setToken(opened.token);
    setLeagueHash(opened.token);
    const record = await browserLeagueStorage.load(opened.code);
    if (record) {
      record.token = opened.token;
      record.role = opened.host ? "commissioner" : "member";
      await browserLeagueStorage.save(record);
      await refreshSaved();
    }
  }

  function soloStore(): LeagueStore {
    if (!soloRef.current) soloRef.current = new LeagueStore(() => Date.now());
    return soloRef.current;
  }

  async function createFriends(manager: string, club: ClubInput, settings?: Partial<LeagueSettings>) {
    const mesh = meshRef.current;
    if (!mesh) throw new Error("Sem conexão.");
    await rememberFriends(mesh.create(playerId, manager, club, settings));
  }

  async function createSolo(manager: string, club: ClubInput, settings?: Partial<LeagueSettings>) {
    const store = soloStore();
    const code = store.createSolo(playerId, manager, club, settings);
    const next = store.dump(code);
    const nextSeats = [{ playerId, userId: "local" }];
    setDump(next);
    setSeats(nextSeats);
    setConnected(true);
    setToken("");
    setLeagueHash(null);
    await persist(next, nextSeats, "solo", "");
  }

  async function join(manager: string, club: ClubInput, raw: string) {
    const mesh = meshRef.current;
    if (!mesh) throw new Error("Sem conexão.");
    await rememberFriends(mesh.join(playerId, manager, club, raw));
  }

  async function resume(record: StoredLeague) {
    if (record.dump.mode === "solo" || record.role === "solo") {
      const store = soloStore();
      store.load(structuredClone(record.dump));
      const next = store.dump(record.dump.code);
      setDump(next);
      setSeats(record.seats);
      setConnected(true);
      tokenRef.current = "";
      setToken("");
      await persist(next, record.seats, "solo", "");
      return;
    }
    if (!record.token) throw new Error("Essa cópia não tem o link. Pede o link novo ao comissário.");
    const mesh = meshRef.current;
    if (!mesh) throw new Error("Sem conexão.");
    await rememberFriends(mesh.rejoin(playerId, record.token));
  }

  async function claim(record: StoredLeague, clubId: string) {
    const mesh = meshRef.current;
    if (!mesh) throw new Error("Sem conexão.");
    await rememberFriends(mesh.claim(playerId, record.dump, clubId));
  }

  async function act(op: LeagueOp) {
    if (!dump) throw new Error("Nenhuma liga aberta.");
    if (dump.mode === "solo") {
      const store = soloStore();
      try {
        store.dump(dump.code);
      } catch {
        store.load(structuredClone(dump));
      }
      try {
        store.apply(dump.code, playerId, op);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Não deu para concluir.");
        throw reason;
      }
      const next = store.dump(dump.code);
      setDump(next);
      await persist(next, seats, "solo", "");
      return;
    }
    const mesh = meshRef.current;
    if (!mesh) throw new Error("Sem conexão.");
    try {
      await mesh.act(playerId, op);
    } catch (reason) {
      if (reason instanceof LeagueError) {
        setError(reason.message);
        throw reason;
      }
      const item: PendingAction = { id: `${Date.now()}`, at: Date.now(), op };
      const next = [...pending, item];
      setPending(next);
      await browserLeagueStorage.savePending(dump.code, next);
      setError("Sem o comissário agora. A ação ficou pendente neste celular.");
    }
  }

  async function flush() {
    if (!dump || !pending.length || dump.mode === "solo") return;
    const mesh = meshRef.current;
    if (!mesh) return;
    const left: PendingAction[] = [];
    for (const item of pending) {
      try {
        await mesh.act(playerId, item.op);
      } catch (reason) {
        if (reason instanceof LeagueError) setError(reason.message);
        else left.push(item);
      }
    }
    setPending(left);
    await browserLeagueStorage.savePending(dump.code, left);
  }

  function backup(): string {
    if (!dump) return "";
    const role = dump.mode === "solo" ? "solo" : dump.commissionerId === playerId ? "commissioner" : "member";
    return encodeBackup({ dump, seats, role, token, updatedAt: Date.now() });
  }

  return {
    playerId,
    dump,
    saved,
    pending,
    error,
    connected: dump?.mode === "solo" ? true : connected,
    booting,
    token,
    clearError: () => setError(null),
    createFriends,
    createSolo,
    join,
    resume,
    claim,
    act,
    flush,
    backup,
    refreshSaved,
  };
}
