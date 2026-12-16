import { coachById, coaches } from "../data/coaches";
import { DEFAULT_FORMATION, formationById } from "../formations";
import { legendById, legends } from "../legends";
import { remapSlots } from "../ratings";
import { cleanNick, randomCode } from "../text";
import { buildCalendar, totalRounds } from "./calendar";
import { arrange, buildSoloClubs, dealSquads, emptySlots, freshCpuClubs, rosterIds } from "./clubs";
import {
  BUDGET_OPTIONS,
  DEFAULT_FRIENDS,
  DEFAULT_SOLO,
  FRIENDS_MAX,
  FRIENDS_MIN,
  RESERVE_OPTIONS,
  SOLO_SIZES,
  WINDOW_OPTIONS,
  dropCount,
  positionPrize,
  squadCap,
} from "./config";
import { ageSquads, exerciseOption, hireStaff, hydrate, playerVeto, promoteYouth, registerDrill, renew, returnLoans, reviewBoard, scout, sealDeal, setRoles, settleMatchday, takeJob, upgrade } from "./career";
import { ensureCompetitions, stepCompetitions } from "./cups";
import { closeTransferWindow, listAuction, openTransferWindow, placeBid, syncClock } from "./window";
import { lineCpu, resolveCpuProposal } from "./cpu";
import { LeagueError, buyFreeAgent, clubOrThrow, executeProposal, givePlayer, nextId, remember, sellClubPlayer } from "./market";
import { narrateRound } from "./round";
import { playRoundFixtures } from "./round";
import type { Club, ClubInput, LeagueDump, LeagueOp, LeagueSettings, Porte } from "./types";
import { coachValue, playerValue } from "./value";
import { clubOfPlayer, draftingCoach, nextRoundNumber, ownedCoaches, ownedPlayers, signingPrice, tableOf, turnClubId } from "./view";

export { LeagueError };

function cleanClub(input: ClubInput): ClubInput {
  const name = input.name.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 22) throw new LeagueError("O clube precisa de um nome curto.");
  const short = input.short.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
  if (short.length < 2) throw new LeagueError("A sigla do escudo tem 2 ou 3 letras.");
  if (!/^#[0-9a-fA-F]{6}$/.test(input.primary) || !/^#[0-9a-fA-F]{6}$/.test(input.secondary)) {
    throw new LeagueError("Escolhe as duas cores do escudo.");
  }
  return { name, short, primary: input.primary, secondary: input.secondary };
}

function settingsOf(base: LeagueSettings, partial?: Partial<LeagueSettings>): LeagueSettings {
  const budget = BUDGET_OPTIONS.includes(partial?.budget as (typeof BUDGET_OPTIONS)[number]) ? (partial!.budget as number) : base.budget;
  const reserves = RESERVE_OPTIONS.includes(partial?.reserves as (typeof RESERVE_OPTIONS)[number]) ? (partial!.reserves as number) : base.reserves;
  const turns = partial?.turns === 1 || partial?.turns === 2 ? partial.turns : base.turns;
  const clubs = SOLO_SIZES.includes(partial?.clubs as (typeof SOLO_SIZES)[number]) ? (partial!.clubs as number) : base.clubs;
  const porte: Porte = partial?.porte === "grande" || partial?.porte === "modesto" || partial?.porte === "medio" ? partial.porte : base.porte;
  const minutes = WINDOW_OPTIONS.includes(partial?.windowMinutes as (typeof WINDOW_OPTIONS)[number])
    ? (partial!.windowMinutes as number)
    : (base.windowMinutes ?? 5);
  return { budget, reserves, turns, clubs, porte, windowMinutes: minutes };
}

function blank(code: string, name: string, mode: LeagueDump["mode"], commissionerId: string, settings: LeagueSettings, now: number): LeagueDump {
  return {
    version: 2,
    code,
    name,
    mode,
    division: 1,
    commissionerId,
    settings,
    phase: "lobby",
    clubs: [],
    order: [],
    pickIndex: 0,
    proposals: [],
    history: [],
    fixtures: [],
    playedRounds: 0,
    notes: [],
    season: 1,
    createdAt: now,
    generation: 1,
    seq: 1,
  };
}

function humanClub(id: string, playerId: string, manager: string, input: ClubInput, budget: number): Club {
  return {
    id,
    playerId,
    controller: "human",
    manager,
    name: input.name,
    short: input.short,
    primary: input.primary,
    secondary: input.secondary,
    budget,
    formationId: DEFAULT_FORMATION,
    coachId: null,
    slots: emptySlots(),
    reserves: [],
    reputation: 3,
  };
}

export class LeagueStore {
  private leagues = new Map<string, LeagueDump>();

  constructor(private now: () => number = () => Date.now()) {}

  createFriends(playerId: string, manager: string, club: ClubInput, settings?: Partial<LeagueSettings>, preferredCode?: string): string {
    const nick = cleanNick(manager);
    if (!nick) throw new LeagueError("O apelido precisa ter entre 2 e 16 letras.");
    const code = this.freshCode(preferredCode);
    const dump = blank(code, "Liga dos amigos", "friends", playerId, settingsOf(DEFAULT_FRIENDS, settings), this.now());
    dump.clubs.push(humanClub(nextId(dump, "c"), playerId, nick, cleanClub(club), dump.settings.budget));
    this.leagues.set(code, dump);
    return code;
  }

  createSolo(playerId: string, manager: string, club: ClubInput, settings?: Partial<LeagueSettings>, preferredCode?: string): string {
    const nick = cleanNick(manager);
    if (!nick) throw new LeagueError("O apelido precisa ter entre 2 e 16 letras.");
    const code = this.freshCode(preferredCode);
    const tuned = settingsOf(DEFAULT_SOLO, settings);
    const dump = blank(code, "Série A", "solo", playerId, tuned, this.now());
    const human = humanClub(nextId(dump, "c"), playerId, nick, cleanClub(club), 0);
    dump.clubs = buildSoloClubs(human, tuned.clubs, tuned.porte, new Set([human.name]));
    dealSquads(dump.clubs, squadCap(tuned));
    dump.order = dump.clubs.map((item) => item.id);
    dump.fixtures = buildCalendar(dump.order, tuned.turns);
    dump.phase = "window";
    openTransferWindow(dump, this.now(), "pre");
    ensureCompetitions(dump);
    dump.notes.push({
      round: 0,
      text: "Temporada aberta. O elenco já está montado, uns mais fortes que outros, e alguns craques começaram sem clube. A janela está aberta antes da primeira rodada.",
    });
    this.leagues.set(code, dump);
    return code;
  }

  load(dump: LeagueDump) {
    if (dump.version !== 1 && dump.version !== 2) throw new LeagueError("Essa liga é de uma versão que este jogo não abre.");
    this.leagues.set(dump.code, hydrate(structuredClone(dump)));
  }

  dump(code: string): LeagueDump {
    return structuredClone(this.must(code));
  }

  /** Escolhe o melhor nome que o caixa permite. Serve para completar o draft e para o teste. */
  fillDraft(code: string) {
    const dump = this.must(code);
    let guard = 0;
    while (dump.phase === "draft" && guard < 400) {
      guard += 1;
      const clubId = turnClubId(dump);
      const club = clubId ? dump.clubs.find((item) => item.id === clubId) : undefined;
      if (!club) throw new LeagueError("O draft perdeu a vez.");
      const refId = this.bestRef(dump, club);
      this.pick(dump, club, refId);
    }
  }

  apply(code: string, playerId: string, op: LeagueOp) {
    const dump = this.must(code);
    if (dump.phase === "window" || dump.phase === "season") syncClock(dump, this.now());
    switch (op.op) {
      case "join":
        return this.join(dump, playerId, op.manager, op.club);
      case "rename":
        return this.rename(dump, playerId, op.name);
      case "settings":
        return this.updateSettings(dump, playerId, op.settings);
      case "start":
        return this.start(dump, playerId);
      case "pick":
        return this.pick(dump, this.mine(dump, playerId), op.refId);
      case "formation":
        return this.formation(dump, this.mine(dump, playerId), op.formationId);
      case "swap":
        return this.swap(dump, this.mine(dump, playerId), op.from, op.to);
      case "bench":
        return this.bench(dump, this.mine(dump, playerId), op.slot, op.reserveId);
      case "buy":
        return buyFreeAgent(dump, this.mine(dump, playerId), op.playerId);
      case "sell":
        return sellClubPlayer(dump, this.mine(dump, playerId), op.playerId);
      case "propose":
        return this.propose(dump, this.mine(dump, playerId), op);
      case "answer":
        return this.answer(dump, this.mine(dump, playerId), op);
      case "renew":
        return renew(dump, this.mine(dump, playerId), op.playerId, op.wage, op.years);
      case "upgrade":
        return upgrade(dump, this.mine(dump, playerId), op.part);
      case "tactic":
        this.mine(dump, playerId).tactic = op.mentality;
        return;
      case "roles":
        return setRoles(this.mine(dump, playerId), op.captain, op.penalty, op.freekick);
      case "staff":
        return hireStaff(dump, this.mine(dump, playerId), op.role);
      case "drill":
        return registerDrill(dump, this.mine(dump, playerId), op.scored);
      case "exercise":
        return exerciseOption(dump, this.mine(dump, playerId), op.playerId);
      case "train":
        this.mine(dump, playerId).focus = op.focus;
        return;
      case "scout":
        return scout(dump, this.mine(dump, playerId));
      case "promote":
        return promoteYouth(dump, this.mine(dump, playerId), op.playerId);
      case "job":
        return takeJob(dump, playerId, op.clubId);
      case "play":
        return this.play(dump, playerId, op.count ?? 1);
      case "newSeason":
        return this.newSeason(dump, playerId);
      case "tick":
        return syncClock(dump, this.now());
      case "closeWindow":
        this.commissioner(dump, playerId);
        return closeTransferWindow(dump);
      case "auction":
        return listAuction(dump, this.mine(dump, playerId), op.playerId, this.now());
      case "bid":
        return placeBid(dump, this.mine(dump, playerId), op.auctionId, op.amount, this.now());
      case "transfer":
        return this.transfer(dump, playerId, op.playerId);
      case "kick":
        return this.kick(dump, playerId, op.clubId);
      case "leave":
        return this.leave(dump, playerId);
      default:
        throw new LeagueError("Ação desconhecida.");
    }
  }

  private join(dump: LeagueDump, playerId: string, manager: string, input: ClubInput) {
    if (dump.mode !== "friends") throw new LeagueError("Nessa liga os outros clubes são da banca.");
    if (dump.clubs.some((club) => club.playerId === playerId)) return;
    if (dump.phase !== "lobby") throw new LeagueError("A liga já começou. Abre o backup neste celular ou pede o link de novo com o mesmo aparelho.");
    if (dump.clubs.length >= FRIENDS_MAX) throw new LeagueError("A liga já tem 8 clubes.");
    const nick = cleanNick(manager);
    if (!nick) throw new LeagueError("O apelido precisa ter entre 2 e 16 letras.");
    const club = cleanClub(input);
    if (dump.clubs.some((item) => item.name.toLowerCase() === club.name.toLowerCase())) {
      throw new LeagueError("Já tem um clube com esse nome.");
    }
    dump.clubs.push(humanClub(nextId(dump, "c"), playerId, nick, club, dump.settings.budget));
  }

  private rename(dump: LeagueDump, playerId: string, name: string) {
    this.commissioner(dump, playerId);
    if (dump.phase !== "lobby") throw new LeagueError("O nome da liga trava quando o draft começa.");
    const clean = name.replace(/\s+/g, " ").trim();
    if (clean.length < 2 || clean.length > 32) throw new LeagueError("Escolhe um nome curto para a liga.");
    dump.name = clean;
  }

  private updateSettings(dump: LeagueDump, playerId: string, partial: Partial<LeagueSettings>) {
    this.commissioner(dump, playerId);
    if (dump.phase !== "lobby" || dump.mode !== "friends") throw new LeagueError("As regras só mudam antes do draft.");
    dump.settings = settingsOf(dump.settings, partial);
    for (const club of dump.clubs) club.budget = dump.settings.budget;
  }

  private start(dump: LeagueDump, playerId: string) {
    this.commissioner(dump, playerId);
    if (dump.mode !== "friends" || dump.phase !== "lobby") throw new LeagueError("O draft já foi.");
    if (dump.clubs.length < FRIENDS_MIN) throw new LeagueError("Chama mais um clube. O mínimo é 2.");
    for (const club of dump.clubs) {
      club.budget = dump.settings.budget;
      club.slots = emptySlots();
      club.reserves = [];
      club.coachId = null;
      club.formationId = DEFAULT_FORMATION;
    }
    dump.order = dump.clubs.map((club) => club.id);
    dump.pickIndex = 0;
    dump.phase = "draft";
  }

  private pick(dump: LeagueDump, club: Club, refId: string) {
    if (dump.phase !== "draft") throw new LeagueError("Não é hora de contratar no draft.");
    if (turnClubId(dump) !== club.id) throw new LeagueError("Não é a vez desse clube.");
    const coachTurn = draftingCoach(dump);
    if (coachTurn) {
      const coach = coachById.get(refId);
      if (!coach) throw new LeagueError("Escolhe um técnico.");
      if (ownedCoaches(dump).has(coach.id)) throw new LeagueError("Esse técnico já tem clube.");
      const price = signingPrice(club, dump, coach.id, true);
      if (price === null) throw new LeagueError(`O caixa não fecha com ${coach.name}.`);
      club.budget -= price;
      club.coachId = coach.id;
      remember(dump, "draft", `${club.name} contratou ${coach.name} para o banco por ${price}.`);
    } else {
      const legend = legendById.get(refId);
      if (!legend) throw new LeagueError("Escolhe um jogador.");
      if (ownedPlayers(dump).has(legend.id)) throw new LeagueError("Esse nome já foi.");
      const price = signingPrice(club, dump, legend.id, false);
      if (price === null) throw new LeagueError(`O caixa não fecha com ${legend.name}. Guarda dinheiro para o resto do elenco.`);
      club.budget -= price;
      givePlayer(club, legend.id);
      remember(dump, "draft", `${club.name} contratou ${legend.name} por ${price}.`);
    }
    dump.pickIndex += 1;
    const done = dump.pickIndex >= dump.clubs.length * (squadCap(dump.settings) + 1);
    if (done) this.openSeason(dump);
  }

  private openSeason(dump: LeagueDump) {
    for (const club of dump.clubs) {
      const lined = arrange(rosterIds(club), club.formationId);
      club.slots = lined.slots;
      club.reserves = lined.reserves;
    }
    dump.fixtures = buildCalendar(dump.order, dump.settings.turns);
    dump.playedRounds = 0;
    dump.phase = "window";
    dump.midDone = false;
    openTransferWindow(dump, this.now(), "pre");
    ensureCompetitions(dump);
  }

  private formation(dump: LeagueDump, club: Club, formationId: string) {
    if (dump.phase !== "window" && dump.phase !== "season") throw new LeagueError("A formação não muda agora.");
    if (!formationById.has(formationId)) throw new LeagueError("Essa formação não existe.");
    club.formationId = formationId;
    club.slots = remapSlots(club.slots, formationId);
  }

  private swap(dump: LeagueDump, club: Club, from: number, to: number) {
    this.lineupOpen(dump);
    if (from === to) return;
    if (!club.slots[from] && !club.slots[to]) return;
    if (from < 0 || to < 0 || from > 10 || to > 10) throw new LeagueError("Essa vaga não existe.");
    const next = [...club.slots];
    [next[from], next[to]] = [next[to], next[from]];
    club.slots = next;
  }

  private bench(dump: LeagueDump, club: Club, slot: number, reserveId: string) {
    this.lineupOpen(dump);
    if (!club.reserves.includes(reserveId)) throw new LeagueError("Esse jogador não está no banco.");
    if (slot < 0 || slot > 10) throw new LeagueError("Essa vaga não existe.");
    const current = club.slots[slot];
    club.reserves = club.reserves.filter((id) => id !== reserveId);
    club.slots = club.slots.map((id, index) => (index === slot ? reserveId : id));
    if (current) club.reserves.push(current);
  }

  private propose(dump: LeagueDump, from: Club, op: Extract<LeagueOp, { op: "propose" }>) {
    const { toId, cash, playersOut, playersIn } = op;
    if (dump.phase !== "window" || dump.windowKind === "shut") throw new LeagueError("A janela está fechada.");
    const to = clubOrThrow(dump, toId);
    if (to.id === from.id) throw new LeagueError("Proposta é para outro clube.");
    const money = Math.max(0, Math.round(cash));
    const uniqueOut = [...new Set(playersOut)];
    const uniqueIn = [...new Set(playersIn)];
    if (!uniqueOut.length && !uniqueIn.length) throw new LeagueError("A proposta precisa de um jogador.");
    if (uniqueOut.some((id) => uniqueIn.includes(id))) throw new LeagueError("O mesmo nome não entra dos dois lados.");
    for (const id of uniqueOut) if (!from.slots.includes(id) && !from.reserves.includes(id)) throw new LeagueError("Você só oferece quem está no seu elenco.");
    for (const id of uniqueIn) if (!to.slots.includes(id) && !to.reserves.includes(id)) throw new LeagueError("Esse jogador não está no outro clube.");
    if (from.budget < money) throw new LeagueError("O caixa não cobre a proposta.");
    const proposal = {
      id: nextId(dump, "p"),
      fromId: from.id,
      toId: to.id,
      cash: money,
      playersOut: uniqueOut,
      playersIn: uniqueIn,
      status: "pending" as const,
      waitingOn: to.id,
      wage: op.wage,
      years: op.years,
      bonus: op.bonus,
      sellOn: op.sellOn,
      loan: op.loan,
      buyOption: op.loan && op.buyOption ? Math.max(0, Math.round(op.buyOption)) : undefined,
      talks: 1,
    };
    dump.proposals.push(proposal);
    if (to.controller === "cpu") resolveCpuProposal(dump, proposal);
  }

  private answer(dump: LeagueDump, club: Club, op: Extract<LeagueOp, { op: "answer" }>) {
    const proposal = dump.proposals.find((item) => item.id === op.proposalId);
    if (!proposal || proposal.status !== "pending") throw new LeagueError("Essa proposta não está mais na mesa.");
    if (proposal.waitingOn !== club.id) throw new LeagueError("A vez da resposta é do outro clube.");
    if (op.decision === "reject") {
      proposal.status = "rejected";
      return;
    }
    if (op.decision === "counter") {
      proposal.cash = Math.max(0, Math.round(op.cash ?? proposal.cash));
      if (op.wage !== undefined) proposal.wage = Math.max(0, Math.round(op.wage));
      if (op.years !== undefined) proposal.years = Math.max(1, Math.min(5, Math.round(op.years)));
      if (op.bonus !== undefined) proposal.bonus = Math.max(0, Math.round(op.bonus));
      if (op.sellOn !== undefined) proposal.sellOn = Math.max(0, Math.min(30, Math.round(op.sellOn)));
      proposal.talks = (proposal.talks ?? 1) + 1;
      proposal.waitingOn = proposal.waitingOn === proposal.toId ? proposal.fromId : proposal.toId;
      const target = clubOrThrow(dump, proposal.waitingOn);
      if (target.controller === "cpu") resolveCpuProposal(dump, proposal);
      return;
    }
    const veto = playerVeto(dump, proposal);
    if (veto) throw new LeagueError(veto);
    executeProposal(dump, proposal);
    if (proposal.wage !== undefined || proposal.loan) sealDeal(dump, proposal);
  }

  private play(dump: LeagueDump, playerId: string, count: number) {
    this.commissioner(dump, playerId);
    if (dump.windowKind !== "shut") closeTransferWindow(dump);
    const laps = Math.max(1, Math.min(8, Math.round(count)));
    for (let lap = 0; lap < laps; lap++) {
      if (dump.phase === "season") throw new LeagueError(lap === 0 ? "A temporada acabou. Abre a próxima." : "A temporada acabou no meio do avanço.");
      if (dump.phase !== "window") throw new LeagueError("Ainda não dá para jogar a rodada.");
      for (const club of dump.clubs) if (club.controller === "cpu") lineCpu(club);
      const round = nextRoundNumber(dump);
      if (round === null) {
        dump.phase = "season";
        break;
      }
      const played = playRoundFixtures(dump, round);
      settleMatchday(dump, played);
      dump.playedRounds = round;
      const finished = round >= totalRounds(dump.fixtures);
      const cupText = stepCompetitions(dump, finished);
      const text = `${narrateRound(dump, round, played)}${cupText ? `\n\n${cupText}` : ""}`;
      dump.notes.unshift({ round, text });
      dump.notes = dump.notes.slice(0, 12);
      if (finished) {
        dump.phase = "season";
        break;
      }
      const half = Math.ceil(totalRounds(dump.fixtures) / 2);
      if (!dump.midDone && round >= half) {
        openTransferWindow(dump, this.now(), "mid");
        break;
      }
      dump.phase = "window";
    }
  }

  private newSeason(dump: LeagueDump, playerId: string) {
    this.commissioner(dump, playerId);
    if (dump.phase !== "season") throw new LeagueError("A temporada ainda não acabou.");
    const table = tableOf(dump);
    const g4 = dump.division === 1 ? table.slice(0, 4).map((row) => row.clubId) : [];
    table.forEach((row, index) => {
      const club = dump.clubs.find((item) => item.id === row.clubId);
      if (club) club.budget += positionPrize(index + 1);
    });
    returnLoans(dump);
    reviewBoard(dump);
    ageSquads(dump);
    const champion = dump.clubs.find((club) => club.id === table[0]?.clubId)?.name ?? "O campeão";
    if (dump.mode === "solo") this.promote(dump, table.map((row) => row.clubId));
    dump.libQualified = g4.filter((id) => dump.clubs.some((club) => club.id === id));
    dump.notes.unshift({
      round: 0,
      text: `Fim da temporada ${dump.season}. ${champion} fica com a taça.${dump.division === 2 ? " A Série B está em disputa." : ""} A premiação já entrou no caixa.`,
    });
    dump.season += 1;
    dump.name = dump.mode === "solo" ? (dump.division === 2 ? "Série B" : "Série A") : dump.name;
    dump.order = dump.clubs.map((club) => club.id);
    dump.fixtures = buildCalendar(dump.order, dump.settings.turns);
    dump.cup = [];
    dump.cupRound = 0;
    dump.copa = undefined;
    dump.lib = undefined;
    dump.guests = [];
    dump.auctions = [];
    dump.midDone = false;
    dump.playedRounds = 0;
    dump.proposals = [];
    dump.phase = "window";
    openTransferWindow(dump, this.now(), "pre");
    ensureCompetitions(dump);
    dump.notes = dump.notes.slice(0, 12);
  }

  private promote(dump: LeagueDump, orderedIds: string[]) {
    const human = dump.clubs.find((club) => club.controller === "human");
    if (!human) return;
    const falling = new Set(orderedIds.slice(-dropCount(dump.clubs.length)));
    const humanDown = falling.has(human.id);
    const place = orderedIds.indexOf(human.id);
    const names = new Set(dump.clubs.map((club) => club.name));
    if (dump.division === 1 && humanDown) {
      const fresh = freshCpuClubs(11, names, dump.seq);
      dump.seq += fresh.length + 1;
      this.stock(fresh, new Set([...rosterIds(human), human.coachId ?? ""]));
      dump.clubs = [human, ...fresh];
      dump.division = 2;
      return;
    }
    if (dump.division === 2 && place >= 0 && place < 2) {
      const fresh = freshCpuClubs(dump.settings.clubs - 1, names, dump.seq);
      dump.seq += fresh.length + 1;
      this.stock(fresh, new Set([...rosterIds(human), human.coachId ?? ""]));
      dump.clubs = [human, ...fresh];
      dump.division = 1;
      return;
    }
    const stay = dump.clubs.filter((club) => club.id === human.id || !falling.has(club.id));
    const owned = new Set<string>();
    for (const club of stay) {
      for (const id of rosterIds(club)) owned.add(id);
      if (club.coachId) owned.add(club.coachId);
    }
    const fresh = freshCpuClubs(dump.clubs.length - stay.length, new Set(stay.map((club) => club.name)), dump.seq);
    dump.seq += fresh.length + 1;
    this.stock(fresh, owned);
    dump.clubs = [...stay, ...fresh];
  }

  private stock(clubs: Club[], excluded: Set<string>) {
    dealSquads(clubs, 16, excluded);
  }

  private transfer(dump: LeagueDump, playerId: string, nextPlayerId: string) {
    this.commissioner(dump, playerId);
    const club = dump.clubs.find((item) => item.playerId === nextPlayerId && item.controller === "human");
    if (!club) throw new LeagueError("Escolhe um clube de verdade para assumir a comissão.");
    dump.commissionerId = nextPlayerId;
    dump.generation += 1;
  }

  private kick(dump: LeagueDump, playerId: string, clubId: string) {
    this.commissioner(dump, playerId);
    if (dump.phase !== "lobby") throw new LeagueError("Só dá para tirar um clube antes do draft.");
    if (clubId === dump.clubs.find((club) => club.playerId === playerId)?.id) throw new LeagueError("O comissário fica.");
    dump.clubs = dump.clubs.filter((club) => club.id !== clubId);
  }

  private leave(dump: LeagueDump, playerId: string) {
    if (dump.mode === "solo") return;
    if (dump.phase !== "lobby") throw new LeagueError("No meio da temporada, exporta o backup em vez de sair.");
    const club = clubOfPlayer(dump, playerId);
    if (!club) return;
    dump.clubs = dump.clubs.filter((item) => item.id !== club.id);
    if (dump.commissionerId === playerId) dump.commissionerId = dump.clubs[0]?.playerId ?? playerId;
  }

  private lineupOpen(dump: LeagueDump) {
    if (dump.phase !== "window" && dump.phase !== "season") throw new LeagueError("A escalação abre na janela.");
  }

  private commissioner(dump: LeagueDump, playerId: string) {
    if (dump.commissionerId !== playerId) throw new LeagueError("Só o comissário faz isso.");
  }

  private mine(dump: LeagueDump, playerId: string): Club {
    const club = clubOfPlayer(dump, playerId);
    if (!club || club.controller !== "human") throw new LeagueError("Esse celular não dirige um clube.");
    return club;
  }

  private must(code: string): LeagueDump {
    const dump = this.leagues.get(code.trim().toUpperCase());
    if (!dump) throw new LeagueError("Não achei essa liga neste celular.");
    return hydrate(dump);
  }

  private freshCode(preferred?: string): string {
    const wanted = preferred?.toUpperCase().replace(/[^A-Z0-9]/g, "") ?? "";
    let code = wanted.length >= 4 && wanted.length <= 6 ? wanted : randomCode();
    while (this.leagues.has(code)) code = randomCode();
    return code;
  }

  private bestRef(dump: LeagueDump, club: Club): string {
    if (draftingCoach(dump)) {
      const coach = [...coaches]
        .filter((item) => !ownedCoaches(dump).has(item.id) && signingPrice(club, dump, item.id, true) !== null)
        .sort((a, b) => b.peak - a.peak)[0];
      if (!coach) throw new LeagueError("Não há técnico que caiba no caixa.");
      return coach.id;
    }
    const owned = ownedPlayers(dump);
    const holes = formationById.get(club.formationId)?.slots.map((slot, index) => (club.slots[index] ? null : slot.pos)).filter((pos): pos is NonNullable<typeof pos> => Boolean(pos)) ?? [];
    const options = legends
      .filter((legend) => !owned.has(legend.id) && signingPrice(club, dump, legend.id, false) !== null)
      .map((legend) => {
        const fit = holes.length ? Math.min(...holes.map((pos) => posPenalty(legend.positions, pos))) : 0;
        return { id: legend.id, fit, peak: legend.peak };
      })
      .sort((a, b) => a.fit - b.fit || b.peak - a.peak);
    if (!options[0]) throw new LeagueError("Ninguém cabe no caixa.");
    return options[0].id;
  }
}

function posPenalty(positions: import("../types").Pos[], slot: import("../types").Pos): number {
  return positions.includes(slot) ? 0 : 1;
}
