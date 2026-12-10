import type { LeagueStorage } from "../../../shared/league/storage";
import type { PendingAction, StoredLeague } from "../../../shared/league/types";

const INDEX = "draft-lendas-ligas";

function key(code: string): string {
  return `draft-lendas-liga:${code}`;
}

function pendingKey(code: string): string {
  return `draft-lendas-liga-pend:${code}`;
}

function readIndex(): string[] {
  try {
    const raw = localStorage.getItem(INDEX);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Liga salva neste celular. Um banco na nuvem pode substituir esta classe sem mudar o jogo. */
export const browserLeagueStorage: LeagueStorage = {
  async save(record) {
    localStorage.setItem(key(record.dump.code), JSON.stringify(record));
    const index = readIndex().filter((code) => code !== record.dump.code);
    index.unshift(record.dump.code);
    localStorage.setItem(INDEX, JSON.stringify(index.slice(0, 12)));
  },
  async load(code) {
    try {
      const raw = localStorage.getItem(key(code));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StoredLeague;
      if (!parsed?.dump?.code) return null;
      return parsed;
    } catch {
      return null;
    }
  },
  async list() {
    const records: StoredLeague[] = [];
    for (const code of readIndex()) {
      const record = await this.load(code);
      if (record) records.push(record);
    }
    return records.sort((a, b) => b.updatedAt - a.updatedAt);
  },
  async remove(code) {
    localStorage.removeItem(key(code));
    localStorage.removeItem(pendingKey(code));
    localStorage.setItem(INDEX, JSON.stringify(readIndex().filter((item) => item !== code)));
  },
  async savePending(code, actions: PendingAction[]) {
    localStorage.setItem(pendingKey(code), JSON.stringify(actions));
  },
  async loadPending(code) {
    try {
      const raw = localStorage.getItem(pendingKey(code));
      const parsed = raw ? (JSON.parse(raw) as PendingAction[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },
};
