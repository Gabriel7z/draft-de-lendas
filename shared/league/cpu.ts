import { formationOrDefault, positionPenalty } from "../formations";
import { hashSeed } from "../simulate";
import { legendById } from "../legends";
import type { Pos } from "../types";
import { squadCap } from "./config";
import { nextRoundNumber, ownedPlayers } from "./view";
import { bargain } from "./career";
import { buyFreeAgent, demandRatio, executeProposal, nextId, sellClubPlayer, starsOf } from "./market";
import { playerValue } from "./value";
import { arrange, rosterCount, rosterIds } from "./clubs";
import type { Club, LeagueDump, Proposal } from "./types";

export function lineCpu(club: Club) {
  if (club.controller !== "cpu") return;
  const lined = arrange(rosterIds(club), club.formationId);
  club.slots = lined.slots;
  club.reserves = lined.reserves;
}

function worstSlot(club: Club): { eff: number; pos: Pos } | null {
  const formation = formationOrDefault(club.formationId);
  let worst: { eff: number; pos: Pos } | null = null;
  formation.slots.forEach((slot, index) => {
    const id = club.slots[index];
    const legend = id ? legendById.get(id) : undefined;
    const eff = legend ? legend.peak - positionPenalty(legend.positions, slot.pos) : 58;
    if (!worst || eff < worst.eff) worst = { eff, pos: slot.pos };
  });
  return worst;
}

function valueOf(id: string): number {
  const legend = legendById.get(id);
  return legend ? playerValue(legend) : 0;
}

/** A banca responde na hora. Número é o caixa da contraproposta. */
export function considerProposal(dump: LeagueDump, proposal: Proposal): "accept" | "reject" | number {
  const to = dump.clubs.find((club) => club.id === proposal.toId);
  const from = dump.clubs.find((club) => club.id === proposal.fromId);
  if (!to || !from || to.controller !== "cpu") return "reject";
  const incoming = proposal.playersOut.reduce((sum, id) => sum + valueOf(id), 0) + proposal.cash;
  const outgoingValue = proposal.playersIn.reduce((sum, id) => sum + valueOf(id), 0);
  if (!outgoingValue && !proposal.playersOut.length) return "reject";
  const stars = starsOf(to);
  const starPremium = proposal.playersIn.some((id) => stars.has(id)) ? outgoingValue * 0.35 : 0;
  const need = outgoingValue * demandRatio(to.reputation) + starPremium;
  if (incoming >= need) return "accept";
  if (incoming >= need * 0.82 && outgoingValue > 0) return Math.max(proposal.cash + 1, Math.ceil(need - (incoming - proposal.cash)));
  return "reject";
}

export function resolveCpuProposal(dump: LeagueDump, proposal: Proposal) {
  if (proposal.wage !== undefined || proposal.loan) {
    bargain(dump, proposal);
    return;
  }
  const decision = considerProposal(dump, proposal);
  if (decision === "accept") {
    executeProposal(dump, proposal);
    return;
  }
  if (decision === "reject") {
    proposal.status = "rejected";
    return;
  }
  proposal.cash = decision;
  proposal.waitingOn = proposal.fromId;
}

export function runCpuWindow(dump: LeagueDump) {
  const round = nextRoundNumber(dump) ?? dump.playedRounds + 1;
  const cpus = dump.clubs.filter((club) => club.controller === "cpu").sort((a, b) => a.id.localeCompare(b.id));
  for (const club of cpus) {
    lineCpu(club);
    const upgraded = upgrade(dump, club);
    if (!upgraded && hashSeed(`${dump.code}|${dump.season}|${round}|${club.id}`) % 3 === 0) bid(dump, club);
  }
}

function upgrade(dump: LeagueDump, club: Club): boolean {
  if (!club.reserves.length) return false;
  const worst = worstSlot(club);
  if (!worst) return false;
  const owned = ownedPlayers(dump);
  const candidate = [...legendById.values()]
    .filter((legend) => !owned.has(legend.id))
    .filter((legend) => positionPenalty(legend.positions, worst.pos) <= 5)
    .filter((legend) => playerValue(legend) <= club.budget + sellPriceOf(club))
    .filter((legend) => legend.peak - positionPenalty(legend.positions, worst.pos) >= worst.eff + 4)
    .sort((a, b) => b.peak - a.peak)[0];
  if (!candidate) return false;
  const cheap = [...club.reserves].sort((a, b) => valueOf(a) - valueOf(b))[0];
  sellClubPlayer(dump, club, cheap);
  if (club.budget < playerValue(candidate)) return true;
  if (rosterCount(club) >= squadCap(dump.settings)) return true;
  buyFreeAgent(dump, club, candidate.id);
  return true;
}

function sellPriceOf(club: Club): number {
  const cheap = [...club.reserves].sort((a, b) => valueOf(a) - valueOf(b))[0];
  return cheap ? Math.floor(valueOf(cheap) * 0.72) : 0;
}

function bid(dump: LeagueDump, club: Club) {
  const worst = worstSlot(club);
  if (!worst || !club.reserves.length) return;
  const cap = squadCap(dump.settings);
  for (const other of dump.clubs) {
    if (other.id === club.id || other.controller !== "cpu") continue;
    const stars = starsOf(other);
    const target = other.reserves
      .map((id) => legendById.get(id))
      .filter((legend): legend is NonNullable<typeof legend> => Boolean(legend))
      .filter((legend) => !stars.has(legend.id))
      .filter((legend) => positionPenalty(legend.positions, worst.pos) <= 5)
      .filter((legend) => legend.peak - positionPenalty(legend.positions, worst.pos) >= worst.eff + 6)
      .sort((a, b) => a.peak - b.peak)[0];
    if (!target) continue;
    const cash = Math.ceil(playerValue(target) * demandRatio(other.reputation));
    if (club.budget < cash && club.budget + sellPriceOf(club) < cash) continue;
    const proposal: Proposal = {
      id: nextId(dump, "p"),
      fromId: club.id,
      toId: other.id,
      cash,
      playersOut: [],
      playersIn: [target.id],
      status: "pending",
      waitingOn: other.id,
    };
    if (considerProposal(dump, proposal) !== "accept") continue;
    if (rosterCount(club) >= cap) {
      const cheap = [...club.reserves].sort((a, b) => valueOf(a) - valueOf(b))[0];
      if (!cheap) continue;
      sellClubPlayer(dump, club, cheap);
    }
    if (club.budget < cash || rosterCount(club) >= cap) continue;
    dump.proposals.push(proposal);
    executeProposal(dump, proposal);
    return;
  }
}
