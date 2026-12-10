import { levenshtein, norm } from "./text";

export interface Searchable {
  name: string;
  short: string;
  aliases: string[];
  peak: number;
}

function wordScore(word: string, fields: string[], tokens: string[]): number {
  let best = 0;
  for (const field of fields) {
    if (field === word) best = Math.max(best, 140);
    else if (field.startsWith(word)) best = Math.max(best, 100);
    else if (field.includes(word)) best = Math.max(best, 78);
  }
  const allow = word.length <= 4 ? 1 : 2;
  for (const token of tokens) {
    if (token === word) {
      best = Math.max(best, 130);
      continue;
    }
    if (token.startsWith(word)) {
      best = Math.max(best, 96);
      continue;
    }
    if (Math.abs(token.length - word.length) > allow) continue;
    const dist = levenshtein(word, token, allow);
    if (dist > allow) continue;
    if (dist > 0 && word.length <= 4 && token[0] !== word[0]) continue;
    if (dist === 2 && token[0] !== word[0]) continue;
    best = Math.max(best, dist === 1 ? 82 : 66);
  }
  return best;
}

export function searchPeople<T extends Searchable>(query: string, people: T[], limit = 20): T[] {
  const q = norm(query);
  if (!q) {
    return [...people].sort((a, b) => b.peak - a.peak || a.name.localeCompare(b.name, "pt")).slice(0, limit);
  }
  const words = q.split(/\s+/).filter(Boolean);
  const ranked: { item: T; score: number }[] = [];

  for (const person of people) {
    const fields = [norm(person.name), norm(person.short), ...person.aliases.map(norm)].filter(Boolean);
    const tokens = fields.flatMap((field) => field.split(/\s+/));
    let score = 0;
    let matched = true;
    for (const word of words) {
      const part = wordScore(word, fields, tokens);
      if (part < 60) {
        matched = false;
        break;
      }
      score += part;
    }
    if (!matched) continue;
    if (fields.includes(q)) score += 400;
    score += person.peak / 50;
    ranked.push({ item: person, score });
  }

  ranked.sort(
    (a, b) => b.score - a.score || b.item.peak - a.item.peak || a.item.name.localeCompare(b.item.name, "pt"),
  );
  return ranked.slice(0, limit).map((row) => row.item);
}
