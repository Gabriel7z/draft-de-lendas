import { legendById } from "../legends";
import { squadCap } from "./config";
import { playerName, rosterCount, rosterIds } from "./clubs";
import { LeagueError, givePlayer, nextId, remember, sellClubPlayer, takePlayer } from "./market";
import { freshContract } from "./career";
import { runCpuWindow } from "./cpu";
import { playerValue, sellPrice } from "./value";
import type { Auction, Club, LeagueDump } from "./types";

const AUCTION_MS = 70_000;
const SNIPE_MS = 20_000;
const EXTRA_MS = 15_000;
const MAX_EXTENSIONS = 3;

export function windowMinutes(dump: LeagueDump): number {
  const value = dump.settings.windowMinutes ?? 5;
  return value === 1 || value === 3 || value === 5 || value === 10 ? value : 5;
}

export function marketOpen(dump: LeagueDump, now: number): boolean {
  return dump.phase === "window" && dump.windowKind !== "shut" && now < (dump.windowClosesAt ?? now + 1);
}

export function openTransferWindow(dump: LeagueDump, now: number, kind: "pre" | "mid") {
  dump.windowKind = kind;
  dump.windowClosesAt = now + windowMinutes(dump) * 60_000;
  if (kind === "mid") dump.midDone = true;
}

export function closeTransferWindow(dump: LeagueDump) {
  if (dump.windowKind === "shut") return;
  if (dump.mode === "solo") runCpuWindow(dump);
  for (const proposal of dump.proposals) if (proposal.status === "pending") proposal.status = "rejected";
  for (const auction of dump.auctions ?? []) if (auction.status === "open") finishAuction(dump, auction);
  dump.windowKind = "shut";
  dump.windowClosesAt = undefined;
}

export function syncClock(dump: LeagueDump, now: number) {
  if (dump.windowKind !== "shut" && dump.windowClosesAt !== undefined && now >= dump.windowClosesAt) closeTransferWindow(dump);
  for (const auction of dump.auctions ?? []) {
    if (auction.status !== "open") continue;
    if (dump.mode === "solo") cpuBid(dump, auction, now);
    if (now >= auction.endsAt) finishAuction(dump, auction);
  }
  dump.auctions = (dump.auctions ?? []).filter((auction) => auction.status === "open").concat((dump.auctions ?? []).filter((auction) => auction.status !== "open")).slice(0, 8);
}

export function listAuction(dump: LeagueDump, club: Club, playerId: string, now: number) {
  if (!marketOpen(dump, now)) throw new LeagueError("A janela está fechada.");
  if ((dump.auctions ?? []).some((auction) => auction.status === "open" && auction.playerId === playerId)) {
    throw new LeagueError("Esse nome já está em leilão.");
  }
  const legend = legendById.get(playerId);
  if (!legend) throw new LeagueError("Esse nome não está no banco.");
  const owned = [...dump.clubs, ...(dump.guests ?? [])].some((item) => rosterIds(item).includes(playerId));
  const mine = rosterIds(club).includes(playerId);
  if (owned && !mine) throw new LeagueError("Só o clube do jogador pode listá-lo.");
  if (mine && rosterCount(club) <= 11) throw new LeagueError("O elenco precisa ficar com os onze.");
  const min = mine ? sellPrice(playerValue(legend)) : Math.max(4, Math.round(playerValue(legend) * 0.7));
  const auction: Auction = {
    id: nextId(dump, "a"),
    playerId,
    sellerId: mine ? club.id : "",
    min,
    endsAt: now + AUCTION_MS,
    extensions: 0,
    bids: [],
    status: "open",
  };
  dump.auctions = [auction, ...(dump.auctions ?? [])].slice(0, 8);
  remember(dump, "venda", `${legend.name} foi a leilão. Lance mínimo ${min}.`);
}

export function placeBid(dump: LeagueDump, club: Club, auctionId: string, amount: number, now: number) {
  if (!marketOpen(dump, now)) throw new LeagueError("A janela está fechada.");
  const auction = (dump.auctions ?? []).find((item) => item.id === auctionId && item.status === "open");
  if (!auction) throw new LeagueError("Esse leilão já encerrou.");
  if (auction.sellerId === club.id) throw new LeagueError("Quem lista não dá lance.");
  const money = Math.round(amount);
  const floor = leading(auction)?.amount ?? auction.min - 1;
  if (money < auction.min || money <= floor) throw new LeagueError(`O lance precisa passar de ${Math.max(auction.min, floor + 1)}.`);
  if (club.budget < money) throw new LeagueError("O caixa não cobre o lance.");
  if (rosterCount(club) >= squadCap(dump.settings)) throw new LeagueError(`${club.name} não tem vaga no elenco.`);
  const previous = leading(auction);
  auction.bids.push({ clubId: club.id, amount: money, at: now });
  if (auction.endsAt - now <= SNIPE_MS && auction.extensions < MAX_EXTENSIONS) {
    auction.endsAt += EXTRA_MS;
    auction.extensions += 1;
  }
  if (previous && previous.clubId !== club.id) {
    const loser = dump.clubs.find((item) => item.id === previous.clubId);
    if (loser) {
      loser.mail = [{ id: nextId(dump, "m"), text: `Você foi superado no leilão de ${playerName(auction.playerId)}. O lance foi a ${money}.` }, ...(loser.mail ?? [])].slice(0, 8);
    }
  }
  if (dump.mode === "solo") cpuBid(dump, auction, now);
}

function leading(auction: Auction) {
  return auction.bids[auction.bids.length - 1];
}

function finishAuction(dump: LeagueDump, auction: Auction) {
  const order = [...auction.bids].reverse();
  for (const bid of order) {
    const buyer = dump.clubs.find((club) => club.id === bid.clubId);
    if (!buyer || buyer.budget < bid.amount) continue;
    if (rosterCount(buyer) >= squadCap(dump.settings)) {
      const cheap = [...buyer.reserves].filter((id) => id !== auction.playerId).sort((a, b) => playerValue(legendById.get(a)!) - playerValue(legendById.get(b)!))[0];
      if (!cheap) continue;
      sellClubPlayer(dump, buyer, cheap);
      if (rosterCount(buyer) >= squadCap(dump.settings) || buyer.budget < bid.amount) continue;
    }
    const seller = dump.clubs.find((club) => club.id === auction.sellerId);
    if (seller && !rosterIds(seller).includes(auction.playerId)) continue;
    if (!seller && dump.clubs.some((club) => rosterIds(club).includes(auction.playerId))) continue;
    if (seller) takePlayer(seller, auction.playerId);
    buyer.budget -= bid.amount;
    if (seller) seller.budget += bid.amount;
    givePlayer(buyer, auction.playerId);
    buyer.contracts = buyer.contracts ?? {};
    buyer.contracts[auction.playerId] = freshContract(auction.playerId);
    if (seller?.contracts) delete seller.contracts[auction.playerId];
    auction.status = "sold";
    auction.note = `${buyer.name} arrematou ${playerName(auction.playerId)} por ${bid.amount}.`;
    remember(dump, seller ? "venda" : "compra", auction.note);
    buyer.mail = [{ id: nextId(dump, "m"), text: auction.note }, ...(buyer.mail ?? [])].slice(0, 8);
    return;
  }
  auction.status = "void";
  auction.note = `${playerName(auction.playerId)} ficou sem comprador.`;
}

function cpuBid(dump: LeagueDump, auction: Auction, now: number) {
  if (auction.status !== "open" || now >= auction.endsAt) return;
  const legend = legendById.get(auction.playerId);
  if (!legend) return;
  const top = leading(auction);
  const next = Math.max(auction.min, (top?.amount ?? auction.min - 1) + 1);
  const willing = dump.clubs
    .filter((club) => club.controller === "cpu" && club.id !== auction.sellerId && club.id !== top?.clubId)
    .filter((club) => club.budget >= next && (rosterCount(club) < squadCap(dump.settings) || club.reserves.length > 0))
    .map((club) => ({ club, max: Math.round(playerValue(legend) * (0.92 + (5 - club.reputation) * 0.04)) }))
    .filter((item) => next <= item.max)
    .sort((a, b) => b.max - a.max);
  const pick = willing[0];
  if (!pick) return;
  auction.bids.push({ clubId: pick.club.id, amount: next, at: now });
  if (auction.endsAt - now <= SNIPE_MS && auction.extensions < MAX_EXTENSIONS) {
    auction.endsAt += EXTRA_MS;
    auction.extensions += 1;
  }
  if (top) {
    const loser = dump.clubs.find((club) => club.id === top.clubId);
    if (loser?.controller === "human") {
      loser.mail = [{ id: nextId(dump, "m"), text: `Você foi superado no leilão de ${playerName(auction.playerId)}. A banca ofereceu ${next}.` }, ...(loser.mail ?? [])].slice(0, 8);
    }
  }
}
