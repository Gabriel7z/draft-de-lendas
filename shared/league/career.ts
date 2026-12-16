import { legendById, legends } from "../legends";
import { rateSquad } from "../ratings";
import { hashSeed, mulberry32 } from "../simulate";
import type { TeamRating } from "../types";
import { dropCount } from "./config";
import { playerName, rosterIds } from "./clubs";
import { LeagueError, executeProposal, givePlayer, nextId, remember } from "./market";
import type { Board, Club, Contract, Facilities, Fixture, LeagueDump, Mentality, Proposal, Youth } from "./types";
import { playerValue } from "./value";
import { tableOf } from "./view";

const PART_NAME = { stadium: "estádio", training: "centro de treino", youth: "categorias de base", medical: "departamento médico" } as const;

export function wageOf(peakValue: number): number {
  return Math.max(1, Math.round(peakValue / 36));
}

export function wageAsk(playerId: string, buyerReputation: number): number {
  const legend = legendById.get(playerId);
  if (!legend) return 1;
  let ask = wageOf(playerValue(legend));
  if (hashSeed(playerId) % 5 === 0) ask = Math.max(ask + 1, Math.round(ask * 1.4));
  if (buyerReputation <= 2) ask = Math.max(ask + 1, Math.round(ask * 1.15));
  return ask;
}

function startAge(playerId: string): number {
  const legend = legendById.get(playerId);
  const year = Number.parseInt(legend?.era ?? "1990", 10);
  const eraBump = Number.isFinite(year) ? (year % 5) - 2 : 0;
  return 26 + (hashSeed(playerId) % 6) + eraBump;
}

export function freshContract(playerId: string, wage?: number): Contract {
  return {
    wage: wage ?? wageAsk(playerId, 3),
    years: 3,
    bonus: 0,
    sellOn: 0,
    morale: 78,
    form: 80,
    fitness: 86,
    out: 0,
    age: startAge(playerId),
  };
}

function boardFor(club: Club, total: number, porte: LeagueDump["settings"]["porte"]): Board {
  const size = club.controller === "human" ? porte : club.reputation >= 4 ? "grande" : club.reputation <= 2 ? "modesto" : "medio";
  const target = size === "grande" ? Math.min(4, total) : size === "modesto" ? Math.max(1, total - dropCount(total)) : Math.max(1, Math.ceil(total / 2));
  const job = size === "grande" ? 72 : size === "modesto" ? 34 : 50;
  return { target, confidence: 70, job };
}

function facilitiesFor(club: Club, porte: LeagueDump["settings"]["porte"]): Facilities {
  const level = club.controller === "human" ? (porte === "grande" ? 3 : porte === "modesto" ? 1 : 2) : Math.max(1, Math.min(4, club.reputation - 1));
  return { stadium: level, training: level, youth: level, medical: level };
}

function cashFor(club: Club, porte: LeagueDump["settings"]["porte"]): number {
  if (club.controller === "human") return porte === "grande" ? 240 : porte === "modesto" ? 80 : 150;
  return 40 + club.reputation * 28;
}

function post(club: Club, dump: LeagueDump, text: string) {
  club.mail = [{ id: nextId(dump, "m"), text }, ...(club.mail ?? [])].slice(0, 8);
}

export function hydrate(dump: LeagueDump): LeagueDump {
  dump.version = 2;
  dump.seasons = dump.seasons ?? [];
  dump.offers = dump.offers ?? [];
  dump.cup = dump.cup ?? [];
  dump.cupRound = dump.cupRound ?? 0;
  for (const club of dump.clubs) {
    if (club.cash === undefined) club.cash = cashFor(club, dump.settings.porte);
    if (!club.facilities) club.facilities = facilitiesFor(club, dump.settings.porte);
    if (!club.board) club.board = boardFor(club, Math.max(dump.clubs.length, dump.settings.clubs), dump.settings.porte);
    club.mail = club.mail ?? [];
    club.youth = club.youth ?? [];
    club.tactic = club.tactic ?? "equilibrado";
    club.contracts = club.contracts ?? {};
    for (const id of rosterIds(club)) {
      if (!club.contracts[id]) club.contracts[id] = freshContract(id);
    }
    for (const id of Object.keys(club.contracts)) {
      if (!rosterIds(club).includes(id)) delete club.contracts[id];
    }
  }
  dump.auctions = dump.auctions ?? [];
  dump.guests = dump.guests ?? [];
  dump.honours = dump.honours ?? [];
  dump.libQualified = dump.libQualified ?? [];
  if (!dump.windowKind) dump.windowKind = dump.phase === "window" && dump.playedRounds === 0 ? "pre" : "shut";
  if (dump.windowKind !== "shut" && dump.windowClosesAt === undefined) {
    const minutes = dump.settings.windowMinutes === 1 || dump.settings.windowMinutes === 3 || dump.settings.windowMinutes === 10 ? dump.settings.windowMinutes : 5;
    dump.windowClosesAt = Date.now() + minutes * 60_000;
  }
  if (!dump.settings.windowMinutes) dump.settings.windowMinutes = 5;
  return dump;
}

export function feeNeed(dump: LeagueDump, proposal: Proposal): number {
  const to = dump.clubs.find((club) => club.id === proposal.toId);
  if (!to) return proposal.cash;
  const listed = (ids: string[]) => ids.reduce((sum, id) => sum + (legendById.has(id) ? playerValue(legendById.get(id)!) : 0), 0);
  const outgoing = Math.max(0, listed(proposal.playersIn) - listed(proposal.playersOut));
  const ratio = 1.12 - (5 - to.reputation) * 0.04;
  const stars = [...rosterIds(to)]
    .sort((a, b) => playerValue(legendById.get(b)!) - playerValue(legendById.get(a)!))
    .slice(0, 2);
  const premium = proposal.playersIn.some((id) => stars.includes(id)) ? outgoing * 0.35 : 0;
  return Math.max(1, Math.round(outgoing * ratio + premium));
}

/** Contraproposta da CPU quando a oferta traz salário, prazo ou empréstimo. A oferta antiga, sem salário, continua no caminho de sempre. */
export function bargain(dump: LeagueDump, proposal: Proposal) {
  const to = dump.clubs.find((club) => club.id === proposal.toId);
  const from = dump.clubs.find((club) => club.id === proposal.fromId);
  if (!to || !from) return;
  const cpu = to.controller === "cpu" ? to : from.controller === "cpu" ? from : null;
  if (!cpu || proposal.waitingOn !== cpu.id || proposal.status !== "pending") return;
  const playerId = proposal.playersIn[0];
  if (!playerId) {
    proposal.status = "rejected";
    return;
  }
  const talks = proposal.talks ?? 1;
  const fee = proposal.loan ? Math.max(2, Math.round(feeNeed(dump, proposal) * 0.18)) : feeNeed(dump, proposal);
  const ask = wageAsk(playerId, from.reputation);
  const wage = proposal.wage ?? 0;
  const moneyOk = proposal.cash >= fee;
  const wageOk = proposal.loan || wage >= ask;
  if (moneyOk && wageOk) {
    if (!proposal.loan && wage < ask) {
      refuse(dump, proposal, from, playerId, ask, talks);
      return;
    }
    executeProposal(dump, proposal);
    seal(dump, from, to, proposal);
    return;
  }
  if (talks >= 4) {
    proposal.status = "rejected";
    proposal.note = `${to.name} encerrou a conversa.`;
    post(from, dump, proposal.note);
    return;
  }
  proposal.cash = Math.max(proposal.cash, fee);
  proposal.wage = Math.max(wage, ask);
  proposal.years = proposal.years ?? (proposal.loan ? 1 : 3);
  proposal.talks = talks + 1;
  proposal.waitingOn = from.id;
  proposal.note = proposal.loan
    ? `${to.name} topa o empréstimo por ${proposal.cash}, com o salário de ${proposal.wage}.`
    : `${to.name} devolve a mesa: ${proposal.cash} de transferência, salário ${proposal.wage} por ${proposal.years} anos.`;
  post(from, dump, proposal.note);
}

function refuse(dump: LeagueDump, proposal: Proposal, from: Club, playerId: string, ask: number, talks: number) {
  if (talks >= 4) {
    proposal.status = "rejected";
    proposal.note = `${playerName(playerId)} recusou e o agente encerrou.`;
    return;
  }
  proposal.wage = ask;
  proposal.talks = talks + 1;
  proposal.waitingOn = from.id;
  proposal.note = `${playerName(playerId)} recusou. O agente exige salário ${ask}.`;
  post(from, dump, proposal.note);
}

export function playerVeto(dump: LeagueDump, proposal: Proposal): string | null {
  if (proposal.wage === undefined || proposal.loan) return null;
  const from = dump.clubs.find((club) => club.id === proposal.fromId);
  const playerId = proposal.playersIn[0];
  if (!from || !playerId) return null;
  const ask = wageAsk(playerId, from.reputation);
  if (proposal.wage >= ask) return null;
  return `${playerName(playerId)} recusou. O agente pede salário ${ask} por rodada.`;
}

function seal(dump: LeagueDump, from: Club, to: Club, proposal: Proposal) {
  for (const id of proposal.playersIn) {
    const previous = to.contracts?.[id];
    const next = freshContract(id, proposal.wage);
    next.years = proposal.years ?? 3;
    next.bonus = proposal.bonus ?? 0;
    next.sellOn = proposal.sellOn ?? 0;
    if (next.sellOn > 0) next.sellOnClub = to.id;
    if (proposal.loan) {
      next.loanFrom = to.id;
      if (proposal.buyOption && proposal.buyOption > 0) next.buyOption = Math.round(proposal.buyOption);
    }
    if (previous?.sellOnClub && previous.sellOn > 0 && !proposal.loan) {
      const owner = dump.clubs.find((club) => club.id === previous.sellOnClub);
      const owed = Math.round((proposal.cash * previous.sellOn) / 100);
      if (owner && owed > 0) owner.budget += owed;
      next.sellOn = previous.sellOn;
      next.sellOnClub = previous.sellOnClub;
    }
    from.contracts = from.contracts ?? {};
    from.contracts[id] = next;
    if (to.contracts) delete to.contracts[id];
  }
}

export function sealDeal(dump: LeagueDump, proposal: Proposal) {
  const from = dump.clubs.find((club) => club.id === proposal.fromId);
  const to = dump.clubs.find((club) => club.id === proposal.toId);
  if (!from || !to) return;
  seal(dump, from, to, proposal);
}

export function paySellOn(dump: LeagueDump, playerId: string, fee: number) {
  for (const club of dump.clubs) {
    const contract = club.contracts?.[playerId];
    if (!contract?.sellOnClub || contract.sellOn <= 0) continue;
    const parent = dump.clubs.find((item) => item.id === contract.sellOnClub);
    if (!parent || parent.id === club.id) continue;
    const cut = Math.round((fee * contract.sellOn) / 100);
    parent.budget += cut;
    if (cut > 0) post(parent, dump, `Cláusula de revenda: ${cut} por ${playerName(playerId)}.`);
  }
}

export function renew(dump: LeagueDump, club: Club, playerId: string, wage: number, years: number) {
  if (!rosterIds(club).includes(playerId)) throw new LeagueError("Esse jogador não está no elenco.");
  const ask = wageAsk(playerId, club.reputation);
  const morale = club.contracts?.[playerId]?.morale ?? 70;
  const need = morale < 60 ? ask + 1 : ask;
  if (wage < need || years < 1 || years > 5) {
    post(club, dump, `${playerName(playerId)} recusou a renovação. Quer salário ${need} e um prazo de verdade.`);
    throw new LeagueError(`${playerName(playerId)} recusou a renovação. O agente pede salário ${need}.`);
  }
  const contract = club.contracts?.[playerId] ?? freshContract(playerId, wage);
  contract.wage = wage;
  contract.years = years;
  contract.morale = Math.min(99, contract.morale + 6);
  club.contracts = club.contracts ?? {};
  club.contracts[playerId] = contract;
  remember(dump, "compra", `${club.name} renovou com ${playerName(playerId)} por ${years} ano${years > 1 ? "s" : ""}, salário ${wage}.`);
}

export function upgrade(dump: LeagueDump, club: Club, part: keyof Facilities) {
  const facilities = club.facilities ?? facilitiesFor(club, dump.settings.porte);
  club.facilities = facilities;
  const level = facilities[part];
  if (level >= 5) throw new LeagueError("Essa obra já está no topo.");
  const cost = level * 36;
  if ((club.cash ?? 0) < cost) throw new LeagueError(`A obra do ${PART_NAME[part]} custa ${cost} e o caixa operacional tem ${club.cash ?? 0}.`);
  club.cash = (club.cash ?? 0) - cost;
  facilities[part] = level + 1;
  post(club, dump, `A diretoria aprovou a obra do ${PART_NAME[part]}. Agora está no nível ${facilities[part]}.`);
}

export function scout(dump: LeagueDump, club: Club) {
  if ((club.cash ?? 0) < 6) throw new LeagueError("O olheiro custa 6 do caixa operacional.");
  const owned = new Set(dump.clubs.flatMap((item) => rosterIds(item)));
  for (const youth of club.youth ?? []) owned.add(youth.id);
  const pool = legends.filter((legend) => !owned.has(legend.id) && legend.peak >= 76 && legend.peak <= 88);
  if (!pool.length) throw new LeagueError("O olheiro não achou nome novo.");
  const pick = pool[hashSeed(`${dump.code}|${dump.seq}|${club.id}|olheiro`) % pool.length];
  club.cash = (club.cash ?? 0) - 6;
  const youth: Youth = { id: pick.id, potential: pick.peak };
  club.youth = [...(club.youth ?? []), youth].slice(-6);
  post(club, dump, `Olheiro: ${pick.name} tem potencial ${pick.peak} e ainda não tem clube.`);
}

export function promoteYouth(dump: LeagueDump, club: Club, playerId: string) {
  const youth = (club.youth ?? []).find((item) => item.id === playerId);
  if (!youth) throw new LeagueError("Esse jovem não está na base.");
  if (rosterIds(club).length >= 11 + dump.settings.reserves) throw new LeagueError("O elenco não tem vaga. Venda alguém antes.");
  club.youth = (club.youth ?? []).filter((item) => item.id !== playerId);
  givePlayer(club, playerId);
  club.contracts = club.contracts ?? {};
  const contract = freshContract(playerId, 1);
  contract.age = 18 + (hashSeed(playerId) % 3);
  contract.years = 4;
  club.contracts[playerId] = contract;
  remember(dump, "compra", `${club.name} promoveu ${playerName(playerId)} da base.`);
}

export function adjustedRating(club: Club): TeamRating {
  const blocked = new Set(
    Object.entries(club.contracts ?? {})
      .filter(([, contract]) => contract.out > 0)
      .map(([id]) => id),
  );
  const slots = club.slots.map((id) => (id && blocked.has(id) ? null : id));
  const rating = rateSquad({ playerId: club.id, formationId: club.formationId, slots, coachId: club.coachId });
  const active = rosterIds(club)
    .map((id) => club.contracts?.[id])
    .filter((contract): contract is Contract => Boolean(contract))
    .filter((contract) => contract.out <= 0);
  const form = active.length ? active.reduce((sum, contract) => sum + contract.form, 0) / active.length : 80;
  const tilt = club.tactic === "ataque" ? 1.1 : club.tactic === "defesa" ? -1.1 : 0;
  const lead = club.captain && slots.includes(club.captain) ? 0.3 : 0;
  const assistant = club.staff?.assistant ? 0.4 : 0;
  const bump = (form - 80) / 40 + tilt + lead + assistant;
  const gk = club.staff?.gk ? Math.min(100, rating.gk + 1.5) : rating.gk;
  return { ...rating, gk, team: Math.max(1, Math.min(100, rating.team + bump)) };
}

export function settleMatchday(dump: LeagueDump, played: Fixture[], economy = true) {
  const involved = new Set(played.flatMap((fixture) => [fixture.homeId, fixture.awayId]));
  for (const fixture of played) {
    const home = dump.clubs.find((club) => club.id === fixture.homeId) ?? dump.guests?.find((club) => club.id === fixture.homeId);
    const away = dump.clubs.find((club) => club.id === fixture.awayId) ?? dump.guests?.find((club) => club.id === fixture.awayId);
    if (!home || !away) continue;
    const rnd = mulberry32(hashSeed(`${dump.code}|lance|${dump.season}|${fixture.round}|${home.id}|${away.id}`));
    const events: string[] = [`${home.name} ${fixture.homeGoals ?? 0} a ${fixture.awayGoals ?? 0} ${away.name}.`];
    const sides = [home, away];
    for (const club of sides) {
      const goals = club.id === home.id ? fixture.homeGoals ?? 0 : fixture.awayGoals ?? 0;
      for (const scorer of fixture.scorers.filter((item) => item.clubId === club.id)) {
        const contract = club.contracts?.[scorer.playerId];
        if (contract?.bonus) club.cash = (club.cash ?? 0) - contract.bonus;
      }
      if (goals > 0) events.push(`Gol de ${playerName(fixture.scorers.find((item) => item.clubId === club.id)?.playerId ?? rosterIds(club)[0] ?? "")}.`);
    }
    const booked = rosterIds(home)[Math.floor(rnd() * Math.max(1, rosterIds(home).length))] ?? rosterIds(away)[0];
    if (booked && rnd() < 0.35) {
      const club = rnd() < 0.5 ? home : away;
      const contract = club.contracts?.[booked];
      if (contract && rnd() < 0.22) {
        contract.out = Math.max(contract.out, 1);
        events.push(`${playerName(booked)} está suspenso para a próxima.`);
      } else events.push(`Cartão para ${playerName(booked)}.`);
    }
    for (const club of sides) {
      if (economy && !club.guest) {
        const gate = club.id === home.id ? (club.facilities?.stadium ?? 1) * 6 + 4 : 0;
        const sponsor = Math.round((club.board?.job ?? 40) / 12) + (club.facilities?.stadium ?? 1);
        const wages = rosterIds(club).reduce((sum, id) => sum + (club.contracts?.[id]?.wage ?? 1), 0);
        club.cash = (club.cash ?? 0) + gate + sponsor - wages;
        if ((club.cash ?? 0) < 0) {
          club.cash = 0;
          for (const id of rosterIds(club)) {
            const contract = club.contracts?.[id];
            if (contract) contract.morale = Math.max(35, contract.morale - 4);
          }
          post(club, dump, "A folha não fechou. O moral do elenco caiu.");
        }
      }
      for (const id of rosterIds(club)) {
        const contract = club.contracts?.[id];
        if (!contract) continue;
        if (contract.out > 0) contract.out -= 1;
        const medical = club.facilities?.medical ?? 1;
        const risk = contract.fitness < 70 ? 0.08 : 0.03;
        if (rnd() < risk / medical && contract.out === 0) {
          contract.out = 1 + (rnd() < 0.4 ? 1 : 0);
          contract.fitness = Math.max(40, contract.fitness - 12);
          events.push(`${playerName(id)} saiu machucado e desfalca por ${contract.out} rodada${contract.out > 1 ? "s" : ""}.`);
        }
        const focus = club.focus;
        if (focus === "descanso") contract.fitness = Math.min(99, contract.fitness + 8);
        else if (focus === "fisico") contract.fitness = Math.min(99, contract.fitness + 3);
        else if (focus === "tatico") contract.form = Math.min(99, contract.form + 3);
        else contract.fitness = Math.max(50, contract.fitness - (club.staff?.fitness ? 1 : 2));
        const training = club.facilities?.training ?? 1;
        if (contract.age < 28) contract.form = Math.min(99, contract.form + training * 0.15);
        if (contract.age > 33) contract.form = Math.max(55, contract.form - 0.4);
      }
    }
    fixture.events = events.slice(0, 4);
  }
  for (const club of dump.clubs) {
    if (!involved.has(club.id)) continue;
    const mine = played.find((fixture) => fixture.homeId === club.id || fixture.awayId === club.id);
    if (!mine || club.controller !== "human") continue;
    const goals = mine.homeId === club.id ? mine.homeGoals : mine.awayGoals;
    const conceded = mine.homeId === club.id ? mine.awayGoals : mine.homeGoals;
    const tone = (goals ?? 0) > (conceded ?? 0) ? "A torcida aprovou." : (goals ?? 0) === conceded ? "O jogo passou em branco." : "A arquibancada cobrou.";
    post(club, dump, `${tone} ${mine.events?.[0] ?? ""}`.trim());
  }
}

export function buildCup(dump: LeagueDump) {
  const ids = dump.clubs.map((club) => club.id);
  const ties: Fixture[] = [];
  for (let index = 0; index + 1 < ids.length; index += 2) {
    ties.push({ round: 1, homeId: ids[index], awayId: ids[index + 1], homeGoals: null, awayGoals: null, scorers: [] });
  }
  if (ids.length % 2 === 1) ties.push({ round: 1, homeId: ids[ids.length - 1], awayId: "", homeGoals: 1, awayGoals: 0, scorers: [] });
  dump.cup = ties;
  dump.cupRound = 1;
}

export function cupTiesDue(dump: LeagueDump): Fixture[] {
  if (!dump.cup?.length || dump.playedRounds % 5 !== 0) return [];
  return dump.cup.filter((tie) => tie.awayId && tie.homeGoals === null && tie.round === dump.cupRound);
}

export function advanceCup(dump: LeagueDump): string {
  const open = dump.cup?.filter((tie) => tie.round === dump.cupRound && tie.homeGoals !== null && tie.awayId) ?? [];
  if (!open.length) return "";
  const winners = open.map((tie) => ((tie.homeGoals ?? 0) >= (tie.awayGoals ?? 0) ? tie.homeId : tie.awayId));
  const byes = dump.cup?.filter((tie) => tie.round === dump.cupRound && !tie.awayId).map((tie) => tie.homeId) ?? [];
  const alive = [...winners, ...byes];
  const sample = open[0];
  const home = dump.clubs.find((club) => club.id === sample.homeId)?.name ?? "Casa";
  const away = dump.clubs.find((club) => club.id === sample.awayId)?.name ?? "Fora";
  if (alive.length <= 1) {
    const name = dump.clubs.find((club) => club.id === alive[0])?.name ?? home;
    return `Copa: ${home} ${sample.homeGoals} a ${sample.awayGoals} ${away}. ${name} fica com a taça.`;
  }
  const next = (dump.cupRound ?? 1) + 1;
  for (let index = 0; index + 1 < alive.length; index += 2) {
    dump.cup?.push({ round: next, homeId: alive[index], awayId: alive[index + 1], homeGoals: null, awayGoals: null, scorers: [] });
  }
  if (alive.length % 2 === 1) dump.cup?.push({ round: next, homeId: alive[alive.length - 1], awayId: "", homeGoals: 1, awayGoals: 0, scorers: [] });
  dump.cupRound = next;
  return `Copa: ${home} ${sample.homeGoals} a ${sample.awayGoals} ${away}.`;
}

const STAFF_COST = { assistant: 18, fitness: 14, gk: 12 } as const;
const STAFF_NAME = { assistant: "auxiliar técnico", fitness: "preparador físico", gk: "treinador de goleiros" } as const;

export function hireStaff(dump: LeagueDump, club: Club, role: keyof typeof STAFF_COST) {
  club.staff = club.staff ?? {};
  if (club.staff[role]) throw new LeagueError(`O ${STAFF_NAME[role]} já está contratado.`);
  const cost = STAFF_COST[role];
  if ((club.cash ?? 0) < cost) throw new LeagueError("O caixa operacional não cobre a comissão técnica.");
  club.cash = (club.cash ?? 0) - cost;
  club.staff[role] = true;
  post(club, dump, `${club.name} contratou um ${STAFF_NAME[role]} por ${cost}.`);
}

export function setRoles(club: Club, captain: string, penalty: string, freekick: string) {
  const owned = new Set(rosterIds(club));
  for (const id of [captain, penalty, freekick]) {
    if (!owned.has(id)) throw new LeagueError("Esse nome não está no elenco.");
  }
  club.captain = captain;
  club.penaltyTaker = penalty;
  club.freeKickTaker = freekick;
}

export function registerDrill(dump: LeagueDump, club: Club, scored: boolean) {
  if (club.drillRound === dump.playedRounds) throw new LeagueError("A cobrança desta rodada já foi.");
  club.drillRound = dump.playedRounds;
  const taker = club.penaltyTaker && rosterIds(club).includes(club.penaltyTaker) ? club.penaltyTaker : rosterIds(club)[0];
  const contract = taker ? club.contracts?.[taker] : undefined;
  if (scored && contract) {
    contract.form = Math.min(99, contract.form + 2);
    contract.morale = Math.min(99, contract.morale + 1);
  }
  post(club, dump, scored && taker ? `Treino de cobrança: ${playerName(taker)} acertou o canto.` : "Treino de cobrança: a bola não entrou.");
}

export function exerciseOption(dump: LeagueDump, club: Club, playerId: string) {
  const contract = club.contracts?.[playerId];
  if (!contract?.loanFrom || !contract.buyOption) throw new LeagueError("Esse jogador não tem opção de compra.");
  if (club.budget < contract.buyOption) throw new LeagueError("O caixa de transferência não cobre a opção.");
  const price = contract.buyOption;
  const owner = dump.clubs.find((item) => item.id === contract.loanFrom);
  club.budget -= price;
  if (owner) owner.budget += price;
  delete contract.loanFrom;
  delete contract.buyOption;
  remember(dump, "compra", `${club.name} exerceu a opção e ficou com ${playerName(playerId)} por ${price}.`);
  post(club, dump, `${playerName(playerId)} assinou em definitivo por ${price}.`);
}

export function returnLoans(dump: LeagueDump) {
  for (const club of dump.clubs) {
    for (const id of [...rosterIds(club)]) {
      const contract = club.contracts?.[id];
      if (!contract?.loanFrom) continue;
      if (club.controller === "cpu" && contract.buyOption && club.budget >= contract.buyOption && hashSeed(`${dump.code}|opcao|${id}`) % 3 !== 0) {
        exerciseOption(dump, club, id);
        continue;
      }
      if (club.controller === "human" && contract.buyOption) {
        post(club, dump, `A opção de ${playerName(id)} por ${contract.buyOption} não foi exercida. Ele volta ao clube de origem.`);
      }
      const owner = dump.clubs.find((item) => item.id === contract.loanFrom);
      if (!owner) {
        delete contract.loanFrom;
        continue;
      }
      club.slots = club.slots.map((slot) => (slot === id ? null : slot));
      club.reserves = club.reserves.filter((item) => item !== id);
      owner.reserves = [...owner.reserves, id];
      owner.contracts = owner.contracts ?? {};
      delete contract.loanFrom;
      owner.contracts[id] = contract;
      if (club.contracts) delete club.contracts[id];
      post(owner, dump, `${playerName(id)} voltou do empréstimo.`);
    }
  }
}

export function ageSquads(dump: LeagueDump) {
  for (const club of dump.clubs) {
    for (const id of rosterIds(club)) {
      const contract = club.contracts?.[id];
      if (!contract) continue;
      contract.age += 1;
      contract.years = Math.max(0, contract.years - 1);
      if (contract.years === 0) post(club, dump, `O contrato de ${playerName(id)} venceu. Renove ou ele fica livre na próxima janela.`);
      if (contract.age >= 34) contract.form = Math.max(55, contract.form - 4);
      if (contract.age <= 23) contract.form = Math.min(99, contract.form + (club.facilities?.training ?? 1));
    }
    intake(dump, club);
  }
}

function intake(dump: LeagueDump, club: Club) {
  const owned = new Set(dump.clubs.flatMap((item) => [...rosterIds(item), ...(item.youth ?? []).map((youth) => youth.id)]));
  const pool = legends.filter((legend) => !owned.has(legend.id) && legend.peak >= 76 && legend.peak <= 86);
  if (!pool.length || (club.youth ?? []).length >= 6) return;
  const pick = pool[hashSeed(`${dump.code}|base|${dump.season}|${club.id}`) % pool.length];
  club.youth = [...(club.youth ?? []), { id: pick.id, potential: pick.peak }].slice(-6);
  if (club.controller === "human") post(club, dump, `A base revelou ${pick.name}, potencial ${pick.peak}.`);
}

export function reviewBoard(dump: LeagueDump) {
  const table = tableOf(dump);
  const champion = dump.clubs.find((club) => club.id === table[0]?.clubId)?.name ?? "O campeão";
  table.forEach((row, index) => {
    const club = dump.clubs.find((item) => item.id === row.clubId);
    if (!club?.board) return;
    const place = index + 1;
    if (place <= club.board.target) {
      club.board.confidence = Math.min(99, club.board.confidence + 12);
      club.board.job = Math.min(99, club.board.job + 4);
      post(club, dump, `A diretoria comemorou o ${place}º lugar. A meta era o ${club.board.target}º.`);
    } else {
      club.board.confidence = Math.max(1, club.board.confidence - 10 - (place - club.board.target) * 2);
      club.board.job = Math.max(1, club.board.job - 3);
      post(club, dump, `A diretoria cobrou o ${place}º lugar. A meta era o ${club.board.target}º. Confiança em ${club.board.confidence}.`);
    }
    if (club.controller === "human") {
      const titles = (dump.honours ?? []).filter((honour) => honour.season === dump.season).map((honour) => `${honour.title}: ${honour.winner}`);
      dump.seasons = [...(dump.seasons ?? []), { season: dump.season, champion, place, titles }].slice(-12);
    }
  });
  const human = dump.clubs.find((club) => club.controller === "human");
  if (!human?.board || dump.mode !== "solo") return;
  if (human.board.confidence >= 28) {
    const richer = dump.clubs.filter((club) => club.controller === "cpu" && club.reputation > human.reputation).slice(0, 2);
    dump.offers = richer.map((club) => ({ clubId: club.id, text: `${club.name} quer você no comando. Reputação ${human.board?.job}.` }));
    if (dump.offers.length) post(human, dump, dump.offers[0].text);
    dump.sacked = false;
    return;
  }
  const landing = dump.clubs.filter((club) => club.controller === "cpu").slice(-2);
  dump.sacked = true;
  dump.offers = landing.map((club) => ({ clubId: club.id, text: `A diretoria demitiu você. ${club.name} oferece o cargo.` }));
  post(human, dump, dump.offers[0]?.text ?? "A diretoria encerrou o ciclo.");
}

export function takeJob(dump: LeagueDump, playerId: string, clubId: string) {
  const offer = (dump.offers ?? []).find((item) => item.clubId === clubId);
  if (!offer) throw new LeagueError("Essa proposta de clube não está mais na mesa.");
  const next = dump.clubs.find((club) => club.id === clubId);
  const current = dump.clubs.find((club) => club.playerId === playerId);
  if (!next || !current) throw new LeagueError("Clube indisponível.");
  const manager = current.manager;
  current.controller = "cpu";
  current.playerId = `cpu:${current.id}`;
  current.manager = "Banca";
  next.controller = "human";
  next.playerId = playerId;
  next.manager = manager;
  dump.sacked = false;
  dump.offers = [];
  post(next, dump, `Você assume ${next.name}. A reputação veio junto.`);
}

export function mentalityName(value: Mentality): string {
  if (value === "defesa") return "Defensivo";
  if (value === "ataque") return "Ofensivo";
  return "Equilibrado";
}
