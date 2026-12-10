import { legendById } from "../legends";
import { bestSlotFor } from "../ratings";
import { squadCap } from "./config";
import { arrange, playerName, rosterCount, rosterIds } from "./clubs";
import { playerValue, sellPrice } from "./value";
import type { Club, Deal, LeagueDump, Proposal } from "./types";

export class LeagueError extends Error {}

export function nextId(dump: LeagueDump, prefix: string): string {
  dump.seq += 1;
  return `${prefix}${dump.seq}`;
}

export function clubOrThrow(dump: LeagueDump, id: string): Club {
  const club = dump.clubs.find((item) => item.id === id);
  if (!club) throw new LeagueError("Esse clube não está na liga.");
  return club;
}

export function remember(dump: LeagueDump, kind: Deal["kind"], text: string) {
  dump.history.unshift({ id: nextId(dump, "h"), round: dump.playedRounds, kind, text });
  dump.history = dump.history.slice(0, 100);
}

export function owns(club: Club, playerId: string): boolean {
  return club.slots.includes(playerId) || club.reserves.includes(playerId);
}

export function takePlayer(club: Club, playerId: string) {
  if (!owns(club, playerId)) throw new LeagueError(`${playerName(playerId)} não está nesse clube.`);
  club.slots = club.slots.map((id) => (id === playerId ? null : id));
  club.reserves = club.reserves.filter((id) => id !== playerId);
}

export function givePlayer(club: Club, playerId: string) {
  const legend = legendById.get(playerId);
  if (!legend) throw new LeagueError("Esse nome não está no banco.");
  if (rosterCount(club) < 11) {
    const index = bestSlotFor(legend.positions, club.formationId, club.slots);
    if (index >= 0) {
      club.slots[index] = playerId;
      return;
    }
  }
  club.reserves.push(playerId);
  if (club.controller === "cpu") {
    const lined = arrange(rosterIds(club), club.formationId);
    club.slots = lined.slots;
    club.reserves = lined.reserves;
  }
}

function assertRoster(club: Club, next: number, cap: number) {
  if (next > cap) throw new LeagueError(`${club.name} não tem vaga no elenco.`);
  if (rosterCount(club) >= 11 && next < 11) throw new LeagueError(`${club.name} precisa ficar com os onze.`);
}

function windowShut(dump: LeagueDump) {
  if (dump.phase !== "window" || dump.windowKind === "shut") throw new LeagueError("A janela está fechada.");
}

export function sellClubPlayer(dump: LeagueDump, club: Club, playerId: string) {
  windowShut(dump);
  const legend = legendById.get(playerId);
  if (!legend) throw new LeagueError("Esse nome não está no banco.");
  if (!owns(club, playerId)) throw new LeagueError(`${legend.name} não joga no ${club.name}.`);
  assertRoster(club, rosterCount(club) - 1, squadCap(dump.settings));
  const cash = sellPrice(playerValue(legend));
  takePlayer(club, playerId);
  club.budget += cash;
  remember(dump, "venda", `${club.name} vendeu ${legend.name} ao mercado por ${cash}.`);
  dropProposals(dump, [playerId]);
}

export function buyFreeAgent(dump: LeagueDump, club: Club, playerId: string) {
  windowShut(dump);
  const legend = legendById.get(playerId);
  if (!legend) throw new LeagueError("Esse nome não está no banco.");
  if ([...dump.clubs, ...(dump.guests ?? [])].some((item) => owns(item, playerId))) throw new LeagueError(`${legend.name} já tem clube.`);
  const price = playerValue(legend);
  if (club.budget < price) throw new LeagueError(`O caixa não cobre os ${price} de ${legend.name}.`);
  assertRoster(club, rosterCount(club) + 1, squadCap(dump.settings));
  club.budget -= price;
  givePlayer(club, playerId);
  remember(dump, "compra", `${club.name} contratou ${legend.name}, que estava livre, por ${price}.`);
}

export function executeProposal(dump: LeagueDump, proposal: Proposal) {
  const from = clubOrThrow(dump, proposal.fromId);
  const to = clubOrThrow(dump, proposal.toId);
  const cap = squadCap(dump.settings);
  for (const id of proposal.playersOut) if (!owns(from, id)) throw new LeagueError("A proposta venceu: o elenco mudou.");
  for (const id of proposal.playersIn) if (!owns(to, id)) throw new LeagueError("A proposta venceu: o elenco mudou.");
  if (from.budget < proposal.cash) throw new LeagueError(`${from.name} não tem esse caixa.`);
  assertRoster(from, rosterCount(from) - proposal.playersOut.length + proposal.playersIn.length, cap);
  assertRoster(to, rosterCount(to) - proposal.playersIn.length + proposal.playersOut.length, cap);
  from.budget -= proposal.cash;
  to.budget += proposal.cash;
  for (const id of proposal.playersOut) {
    takePlayer(from, id);
    givePlayer(to, id);
  }
  for (const id of proposal.playersIn) {
    takePlayer(to, id);
    givePlayer(from, id);
  }
  proposal.status = "accepted";
  const incoming = proposal.playersIn.map(playerName).join(", ") || "ninguém";
  const outgoing = proposal.playersOut.map(playerName).join(", ");
  const cash = proposal.cash ? ` por ${proposal.cash}` : "";
  const extra = outgoing ? `, entregando ${outgoing}` : "";
  remember(dump, proposal.playersOut.length ? "troca" : "compra", `${from.name} fechou ${incoming} com ${to.name}${cash}${extra}.`);
  dropProposals(dump, [...proposal.playersIn, ...proposal.playersOut], proposal.id);
}

export function dropProposals(dump: LeagueDump, playerIds: string[], keepId?: string) {
  const hit = new Set(playerIds);
  for (const proposal of dump.proposals) {
    if (proposal.id === keepId || proposal.status !== "pending") continue;
    if ([...proposal.playersIn, ...proposal.playersOut].some((id) => hit.has(id))) proposal.status = "rejected";
  }
}

export function starsOf(club: Club): Set<string> {
  return new Set(
    rosterIds(club)
      .map((id) => ({ id, value: playerValue(legendById.get(id) ?? { peak: 0, positions: [] }) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 2)
      .map((item) => item.id),
  );
}

export function demandRatio(reputation: number): number {
  return 1.12 - (5 - Math.max(1, Math.min(5, reputation))) * 0.04;
}
