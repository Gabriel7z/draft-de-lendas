export type LeagueMode = "friends" | "solo";
export type LeaguePhase = "lobby" | "draft" | "window" | "season";
export type Controller = "human" | "cpu";
export type Division = 1 | 2;
export type Porte = "grande" | "medio" | "modesto";

export interface LeagueSettings {
  /** Caixa inicial de cada clube no draft com amigos. */
  budget: number;
  /** Reservas além dos 11 titulares. */
  reserves: number;
  /** 1 = turno único, 2 = ida e volta. */
  turns: 1 | 2;
  /** Clubes na liga solo, incluindo o humano. */
  clubs: number;
  porte: Porte;
  /** Minutos da janela de pré-temporada e da janela do meio. O comissário escolhe. */
  windowMinutes?: number;
}

export interface ClubInput {
  name: string;
  short: string;
  primary: string;
  secondary: string;
}

export interface Club {
  id: string;
  playerId: string;
  controller: Controller;
  manager: string;
  name: string;
  short: string;
  primary: string;
  secondary: string;
  budget: number;
  formationId: string;
  coachId: string | null;
  slots: (string | null)[];
  reserves: string[];
  /** 5 cobra caro numa proposta, 1 aceita mais fácil. */
  reputation: number;
  /** Caixa operacional: folha, bilheteria, patrocínio e obras. O `budget` continua sendo o de transferência. */
  cash?: number;
  contracts?: Record<string, Contract>;
  facilities?: Facilities;
  board?: Board;
  mail?: Mail[];
  youth?: Youth[];
  tactic?: Mentality;
  focus?: TrainingFocus;
  /** Convidado de copa. Não entra na tabela da liga. */
  guest?: boolean;
  captain?: string;
  penaltyTaker?: string;
  freeKickTaker?: string;
  staff?: Staff;
  /** Rodada em que o treino de cobrança já foi feito. */
  drillRound?: number;
}

export type Mentality = "defesa" | "equilibrado" | "ataque";
export type StaffRole = "assistant" | "fitness" | "gk";

export interface Staff {
  assistant?: boolean;
  fitness?: boolean;
  gk?: boolean;
}
export type TrainingFocus = "fisico" | "tatico" | "descanso";
export type FacilityPart = "stadium" | "training" | "youth" | "medical";

export interface Contract {
  wage: number;
  years: number;
  bonus: number;
  sellOn: number;
  morale: number;
  form: number;
  fitness: number;
  /** Rodadas fora: lesão ou suspensão. */
  out: number;
  age: number;
  loanFrom?: string;
  sellOnClub?: string;
  /** Preço para ficar com o emprestado em definitivo. */
  buyOption?: number;
}

export interface Facilities {
  stadium: number;
  training: number;
  youth: number;
  medical: number;
}

export interface Board {
  /** Colocação máxima exigida. 1 é o título. */
  target: number;
  confidence: number;
  /** Reputação do diretor, de 1 a 99. Abre proposta de outro clube. */
  job: number;
}

export interface Mail {
  id: string;
  text: string;
}

export interface Youth {
  id: string;
  potential: number;
}

export interface SeasonRecord {
  season: number;
  champion: string;
  place: number;
  titles?: string[];
}

export type WindowKind = "pre" | "mid" | "shut";

export interface AuctionBid {
  clubId: string;
  amount: number;
  at: number;
}

export interface Auction {
  id: string;
  playerId: string;
  /** Vazio quando o nome está livre. */
  sellerId: string;
  min: number;
  endsAt: number;
  extensions: number;
  bids: AuctionBid[];
  status: "open" | "sold" | "void";
  note?: string;
}

export type CupRoundName = "oitavas" | "quartas" | "semi" | "final";

export interface KnockoutTie {
  id: string;
  round: CupRoundName;
  homeId: string;
  awayId: string;
  /** Próxima mão a jogar. 2 quer dizer que as duas já foram. */
  leg: 0 | 1 | 2;
  h1: number | null;
  a1: number | null;
  h2: number | null;
  a2: number | null;
  pens: string;
  winnerId: string;
}

export interface CupState {
  name: string;
  ties: KnockoutTie[];
  /** Ordem do sorteio, para a animação. */
  draw: string[];
}

export interface LibFixture {
  round: number;
  homeId: string;
  awayId: string;
  homeGoals: number | null;
  awayGoals: number | null;
}

export interface LibState {
  groups: { name: string; clubIds: string[] }[];
  fixtures: LibFixture[];
  stage: "groups" | "qf" | "sf" | "final" | "done";
  ties: KnockoutTie[];
  groupDay: number;
}

export interface JobOffer {
  clubId: string;
  text: string;
}

export type ProposalStatus = "pending" | "accepted" | "rejected" | "countered";

export interface Proposal {
  id: string;
  fromId: string;
  toId: string;
  /** Dinheiro que o clube de origem paga ao destino. */
  cash: number;
  /** Jogadores que a origem entrega. */
  playersOut: string[];
  /** Jogadores que a origem recebe. */
  playersIn: string[];
  status: ProposalStatus;
  /** Quem precisa aceitar, recusar ou contrapor. */
  waitingOn: string;
  /** Salário por rodada. Sem isso, a proposta antiga fecha só no valor. */
  wage?: number;
  years?: number;
  bonus?: number;
  sellOn?: number;
  loan?: boolean;
  /** Valor para comprar o emprestado no fim da temporada. */
  buyOption?: number;
  talks?: number;
  note?: string;
}

export interface Deal {
  id: string;
  round: number;
  kind: "draft" | "compra" | "venda" | "troca";
  text: string;
}

export interface ScorerEvent {
  playerId: string;
  clubId: string;
}

export interface Fixture {
  round: number;
  homeId: string;
  awayId: string;
  homeGoals: number | null;
  awayGoals: number | null;
  scorers: ScorerEvent[];
  events?: string[];
}

export interface RoundNote {
  round: number;
  text: string;
}

/** Foto completa da liga. Dá para guardar, exportar e, no futuro, mandar a um banco. */
export interface LeagueDump {
  version: 1 | 2;
  code: string;
  name: string;
  mode: LeagueMode;
  division: Division;
  commissionerId: string;
  settings: LeagueSettings;
  phase: LeaguePhase;
  clubs: Club[];
  order: string[];
  pickIndex: number;
  proposals: Proposal[];
  history: Deal[];
  fixtures: Fixture[];
  playedRounds: number;
  notes: RoundNote[];
  season: number;
  createdAt: number;
  generation: number;
  seq: number;
  cup?: Fixture[];
  cupRound?: number;
  seasons?: SeasonRecord[];
  offers?: JobOffer[];
  sacked?: boolean;
  windowKind?: WindowKind;
  windowClosesAt?: number;
  midDone?: boolean;
  auctions?: Auction[];
  guests?: Club[];
  copa?: CupState;
  lib?: LibState;
  /** G4 que entra na Libertadores desta temporada. */
  libQualified?: string[];
  honours?: { season: number; title: string; winner: string }[];
}

export type LeagueOp =
  | { op: "join"; manager: string; club: ClubInput }
  | { op: "rename"; name: string }
  | { op: "settings"; settings: Partial<LeagueSettings> }
  | { op: "start" }
  | { op: "pick"; refId: string }
  | { op: "formation"; formationId: string }
  | { op: "swap"; from: number; to: number }
  | { op: "bench"; slot: number; reserveId: string }
  | { op: "buy"; playerId: string }
  | { op: "sell"; playerId: string }
  | { op: "propose"; toId: string; cash: number; playersOut: string[]; playersIn: string[]; wage?: number; years?: number; bonus?: number; sellOn?: number; loan?: boolean; buyOption?: number }
  | { op: "roles"; captain: string; penalty: string; freekick: string }
  | { op: "staff"; role: StaffRole }
  | { op: "drill"; scored: boolean }
  | { op: "exercise"; playerId: string }
  | { op: "answer"; proposalId: string; decision: "accept" | "reject" | "counter"; cash?: number; wage?: number; years?: number; bonus?: number; sellOn?: number }
  | { op: "renew"; playerId: string; wage: number; years: number }
  | { op: "upgrade"; part: FacilityPart }
  | { op: "tactic"; mentality: Mentality }
  | { op: "train"; focus: TrainingFocus }
  | { op: "scout" }
  | { op: "promote"; playerId: string }
  | { op: "job"; clubId: string }
  | { op: "play"; count?: number }
  | { op: "newSeason" }
  | { op: "tick" }
  | { op: "closeWindow" }
  | { op: "auction"; playerId: string }
  | { op: "bid"; auctionId: string; amount: number }
  | { op: "transfer"; playerId: string }
  | { op: "kick"; clubId: string }
  | { op: "leave" };

export interface PendingAction {
  id: string;
  at: number;
  op: LeagueOp;
}

export interface LeagueSeat {
  playerId: string;
  userId: string;
}

export type LeagueRole = "commissioner" | "member" | "solo";

/** O que a camada de armazenamento guarda. O modo solo e o modo com amigos usam o mesmo formato. */
export interface StoredLeague {
  dump: LeagueDump;
  seats: LeagueSeat[];
  role: LeagueRole;
  token: string;
  updatedAt: number;
}
