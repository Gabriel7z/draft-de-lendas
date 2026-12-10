import { ratingConfig } from "./config";
import { coachById } from "./data/coaches";
import { bandOf, formationOrDefault, positionPenalty, POS_LABEL } from "./formations";
import { legendById } from "./legends";
import type { Pos, TeamRating } from "./types";

export interface SquadInput {
  playerId: string;
  formationId: string;
  slots: (string | null)[];
  coachId: string | null;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function avg(nums: number[]): number {
  if (!nums.length) return 0;
  return nums.reduce((s, n) => s + n, 0) / nums.length;
}

export function rateSquad(input: SquadInput): TeamRating {
  const formation = formationOrDefault(input.formationId);
  const raw: number[] = [];
  const effective: number[] = [];
  const byBand: Record<"gk" | "def" | "mid" | "att", number[]> = { gk: [], def: [], mid: [], att: [] };
  const penalties: TeamRating["penalties"] = [];
  let star = "Elenco incompleto";
  let starPeak = -1;

  formation.slots.forEach((slot, index) => {
    const id = input.slots[index];
    const legend = id ? legendById.get(id) : undefined;
    if (!legend) return;
    const penalty = positionPenalty(legend.positions, slot.pos);
    const eff = Math.max(40, legend.peak - penalty);
    raw.push(legend.peak);
    effective.push(eff);
    byBand[bandOf(slot.pos)].push(eff);
    if (penalty > 0) {
      penalties.push({ slotIndex: index, name: legend.name, pos: slot.pos, penalty });
    }
    if (legend.peak > starPeak) {
      starPeak = legend.peak;
      star = legend.name;
    }
  });

  const squad = round1(avg(raw));
  const effectiveAvg = avg(effective);
  const gk = round1(avg(byBand.gk));
  const def = round1(avg(byBand.def));
  const mid = round1(avg(byBand.mid));
  const att = round1(avg(byBand.att));

  const lineVals = [def, mid, att].filter((n) => n > 0);
  const spread = lineVals.length >= 2 ? Math.max(...lineVals) - Math.min(...lineVals) : 0;
  let balance = 0;
  if (lineVals.length >= 2) {
    if (spread <= ratingConfig.balanceFullSpread) balance = ratingConfig.balanceFullBonus;
    else if (spread <= ratingConfig.balanceOkSpread) balance = ratingConfig.balanceOkBonus;
    else if (spread >= ratingConfig.balanceBadSpread) balance = -ratingConfig.balanceBadPenalty;
  }

  const coach = input.coachId ? coachById.get(input.coachId) : undefined;
  const coachBonus = coach
    ? round1((coach.peak - ratingConfig.coachBaseline) * ratingConfig.coachWeight)
    : -ratingConfig.missingCoachPenalty;

  const filled = raw.length;
  const missingPenalty = (11 - filled) * 4;
  let team = effectiveAvg + balance + coachBonus - missingPenalty;
  if (!Number.isFinite(team)) team = 0;
  team = Math.min(ratingConfig.teamScoreCap, Math.max(0, team));

  return {
    playerId: input.playerId,
    squad,
    effective: round1(effectiveAvg),
    balance: round1(balance),
    coachBonus: round1(coachBonus),
    team: round1(team),
    gk,
    def,
    mid,
    att,
    strengths: strengthsOf({ gk, def, mid, att, penalties, coachName: coach?.name, coachPeak: coach?.peak, star, filled }),
    weaknesses: weaknessesOf({ gk, def, mid, att, penalties, coachName: coach?.name, coachPeak: coach?.peak, filled, spread }),
    penalties,
    star,
  };
}

function strengthsOf(info: {
  gk: number;
  def: number;
  mid: number;
  att: number;
  penalties: TeamRating["penalties"];
  coachName?: string;
  coachPeak?: number;
  star: string;
  filled: number;
}): string[] {
  const out: string[] = [];
  if (info.filled === 11 && info.star !== "Elenco incompleto") {
    out.push(`${info.star} é o ponto mais alto do elenco.`);
  }
  if (info.filled === 11 && info.penalties.length === 0) {
    out.push("Todo mundo está na função em que foi enorme. A formação veste o elenco.");
  }
  if (info.att >= 91) out.push("Ataque de Copa do Mundo: chega pouco e resolve.");
  if (info.mid >= 91) out.push("O meio-campo segura a bola e escolhe a hora de acelerar.");
  if (info.def >= 90) out.push("A defesa é de final: espaço, só se pedir licença.");
  if (info.gk >= 91) out.push("Goleiro de decisão, daqueles que mudam a série.");
  if ((info.coachPeak ?? 0) >= 92 && info.coachName) {
    out.push(`Na beira do campo, ${info.coachName} é técnico de época.`);
  }
  return out.slice(0, 3);
}

function weaknessesOf(info: {
  gk: number;
  def: number;
  mid: number;
  att: number;
  penalties: TeamRating["penalties"];
  coachName?: string;
  coachPeak?: number;
  filled: number;
  spread: number;
}): string[] {
  const out: string[] = [];
  if (info.filled < 11) out.push("O elenco não fechou os onze. Assim não tem nota cheia.");
  const lines = [
    { name: "defesa", value: info.def },
    { name: "meio", value: info.mid },
    { name: "ataque", value: info.att },
  ].filter((line) => line.value > 0);
  if (lines.length >= 2) {
    lines.sort((a, b) => a.value - b.value);
    if (lines[lines.length - 1].value - lines[0].value >= 6) {
      out.push(`O time fica curto na ${lines[0].name}: a média dessa faixa fica em ${lines[0].value.toFixed(0)}.`);
    }
  }
  const heavy = info.penalties.filter((p) => p.penalty >= 8);
  if (heavy.length >= 2) {
    const sample = heavy
      .slice(0, 2)
      .map((p) => `${p.name} de ${POS_LABEL[p.pos].toLowerCase()}`)
      .join(" e ");
    out.push(`Tem peça fora de lugar: ${sample}. O talento está lá, o encaixe cobra pedágio.`);
  } else if (heavy.length === 1) {
    const one = heavy[0];
    out.push(`${one.name} joga de ${POS_LABEL[one.pos].toLowerCase()} e não é a função do auge.`);
  }
  if (info.gk > 0 && info.gk < 84) out.push("O gol pede um nome maior. No pico, esse goleiro fica abaixo do resto.");
  if (!info.coachName) out.push("Sem técnico, o time fica bonito no papel e sem dono na área técnica.");
  else if ((info.coachPeak ?? 100) < 84) {
    out.push(`${info.coachName} é nome de respeito, mas a nota de pico do banco fica abaixo da mesa.`);
  }
  return out.slice(0, 3);
}

export function emptySlots(slots: (string | null)[]): number[] {
  return slots.map((id, index) => (id ? -1 : index)).filter((index) => index >= 0);
}

export function remapSlots(slots: (string | null)[], formationId: string): (string | null)[] {
  const formation = formationOrDefault(formationId);
  const assigned = slots.filter((id): id is string => Boolean(id));
  assigned.sort((a, b) => (legendById.get(b)?.peak ?? 0) - (legendById.get(a)?.peak ?? 0));
  const next: (string | null)[] = formation.slots.map(() => null);
  const used = new Set<number>();
  for (const id of assigned) {
    const legend = legendById.get(id);
    if (!legend) continue;
    let best = -1;
    let bestPen = Infinity;
    formation.slots.forEach((slot, index) => {
      if (used.has(index)) return;
      const penalty = positionPenalty(legend.positions, slot.pos);
      if (penalty < bestPen) {
        bestPen = penalty;
        best = index;
      }
    });
    if (best >= 0) {
      used.add(best);
      next[best] = id;
    }
  }
  return next;
}

export function bestSlotFor(legendPositions: Pos[], formationId: string, slots: (string | null)[]): number {
  const formation = formationOrDefault(formationId);
  let best = -1;
  let bestPen = Infinity;
  formation.slots.forEach((slot, index) => {
    if (slots[index]) return;
    const penalty = positionPenalty(legendPositions, slot.pos);
    if (penalty < bestPen) {
      bestPen = penalty;
      best = index;
    }
  });
  return best;
}
