import { legendsBack } from "./data/legends-back";
import { legendsExtra } from "./data/legends-extra";
import { legendsFront } from "./data/legends-front";
import { parseLegends } from "./data/rows";
import { POSITIONS, type Legend } from "./types";

export const legends: Legend[] = parseLegends([...legendsBack, ...legendsFront, ...legendsExtra]);

const ids = new Set<string>();
for (const legend of legends) {
  if (ids.has(legend.id)) throw new Error(`Lenda repetida: ${legend.name} (${legend.id})`);
  ids.add(legend.id);
  if (!Number.isInteger(legend.peak) || legend.peak < 75 || legend.peak > 99) {
    throw new Error(`Nota fora da escala: ${legend.name} (${legend.peak})`);
  }
  if (!legend.positions.length || legend.positions.some((pos) => !POSITIONS.includes(pos))) {
    throw new Error(`Posição inválida: ${legend.name} (${legend.positions.join(",")})`);
  }
  if (!legend.short || !legend.country || !legend.era) {
    throw new Error(`Ficha incompleta: ${legend.name}`);
  }
}

export const legendById = new Map(legends.map((legend) => [legend.id, legend]));
