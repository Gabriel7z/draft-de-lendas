const PID_KEY = "draft-lendas-pid";
const SESSION_KEY = "draft-lendas-session";

export interface Session {
  code: string;
  token: string;
  playerId: string;
  nick: string;
  host: boolean;
}

export function getPid(): string {
  let id = localStorage.getItem(PID_KEY) ?? "";
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(PID_KEY, id);
  }
  return id;
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (!parsed.code || !parsed.playerId) return null;
    return {
      code: parsed.code,
      token: parsed.token || parsed.code,
      playerId: parsed.playerId,
      nick: parsed.nick ?? "",
      host: Boolean(parsed.host),
    };
  } catch {
    return null;
  }
}

export function saveSession(session: Session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSessionRoom() {
  const saved = loadSession();
  if (!saved) return;
  localStorage.setItem(SESSION_KEY, JSON.stringify({ ...saved, token: "", host: false }));
}
