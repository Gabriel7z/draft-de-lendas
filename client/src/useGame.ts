import { useEffect, useRef, useState } from "react";
import type { PublicRoom, RoomSettings } from "../../shared/types";

export type { Session } from "./session";
export { tokenFromLocation as codeFromLocation } from "./links";

export interface Game {
  room: PublicRoom | null;
  error: string | null;
  connected: boolean;
  booting: boolean;
  clearError: () => void;
  create: (nickname: string) => Promise<void>;
  join: (nickname: string, code: string) => Promise<void>;
  watch: (code: string) => Promise<void>;
  settings: (settings: RoomSettings) => Promise<void>;
  shuffle: () => Promise<void>;
  kick: (targetId: string) => Promise<void>;
  leave: () => Promise<void>;
  start: () => Promise<void>;
  formation: (formationId: string, lock: boolean) => Promise<void>;
  pick: (refId: string, slot: number | "auto" | "coach") => Promise<void>;
  swap: (from: number, to: number) => Promise<void>;
  lock: () => Promise<void>;
  force: () => Promise<void>;
  rematch: () => Promise<void>;
}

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
