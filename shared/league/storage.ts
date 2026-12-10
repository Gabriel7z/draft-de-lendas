import { hydrate } from "./career";
import type { PendingAction, StoredLeague } from "./types";

/**
 * Camada de armazenamento da liga.
 * Hoje o celular guarda em localStorage. Um banco na nuvem entra aqui,
 * implementando a mesma interface, sem mudar o mercado nem a simulação.
 */
export interface LeagueStorage {
  save(record: StoredLeague): Promise<void>;
  load(code: string): Promise<StoredLeague | null>;
  list(): Promise<StoredLeague[]>;
  remove(code: string): Promise<void>;
  savePending(code: string, actions: PendingAction[]): Promise<void>;
  loadPending(code: string): Promise<PendingAction[]>;
}

export class MemoryLeagueStorage implements LeagueStorage {
  private leagues = new Map<string, StoredLeague>();
  private pending = new Map<string, PendingAction[]>();

  async save(record: StoredLeague): Promise<void> {
    this.leagues.set(record.dump.code, structuredClone(record));
  }

  async load(code: string): Promise<StoredLeague | null> {
    const found = this.leagues.get(code);
    return found ? structuredClone(found) : null;
  }

  async list(): Promise<StoredLeague[]> {
    return [...this.leagues.values()]
      .map((record) => structuredClone(record))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async remove(code: string): Promise<void> {
    this.leagues.delete(code);
    this.pending.delete(code);
  }

  async savePending(code: string, actions: PendingAction[]): Promise<void> {
    this.pending.set(code, structuredClone(actions));
  }

  async loadPending(code: string): Promise<PendingAction[]> {
    return structuredClone(this.pending.get(code) ?? []);
  }
}

export function encodeBackup(record: StoredLeague): string {
  return JSON.stringify({ kind: "draft-de-lendas-liga", record });
}

export function decodeBackup(text: string): StoredLeague {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Esse arquivo não é uma liga do Draft de Lendas.");
  }
  const body = parsed as { kind?: string; record?: StoredLeague; dump?: StoredLeague["dump"] };
  const record = body.kind === "draft-de-lendas-liga" ? body.record : (body as StoredLeague);
  if (!record?.dump || (record.dump.version !== 1 && record.dump.version !== 2) || !record.dump.code || !Array.isArray(record.dump.clubs)) {
    throw new Error("Não reconheci essa liga. O arquivo precisa ter saído deste jogo.");
  }
  hydrate(record.dump);
  record.seats = Array.isArray(record.seats) ? record.seats : [];
  record.role = record.role ?? "member";
  record.token = record.token ?? "";
  record.updatedAt = record.updatedAt ?? Date.now();
  return record;
}
