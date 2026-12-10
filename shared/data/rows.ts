import { slug } from "../text";
import type { Coach, Legend, Pos } from "../types";

export type LegendRow = [name: string, short: string, aliases: string, country: string, positions: string, peak: number, era: string];
export type CoachRow = [name: string, short: string, aliases: string, country: string, peak: number, era: string, style: string];

export function parseLegends(rows: LegendRow[]): Legend[] {
  return rows.map(([name, short, aliases, country, positions, peak, era]) => ({
    id: slug(name),
    name,
    short,
    aliases: aliases ? aliases.split("|") : [],
    country,
    positions: positions.split("|") as Pos[],
    peak,
    era,
  }));
}

export function parseCoaches(rows: CoachRow[]): Coach[] {
  return rows.map(([name, short, aliases, country, peak, era, style]) => ({
    id: `tecnico-${slug(name)}`,
    name,
    short,
    aliases: aliases ? aliases.split("|") : [],
    country,
    peak,
    era,
    style,
  }));
}
