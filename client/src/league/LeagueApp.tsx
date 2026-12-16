import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { coaches } from "../../../shared/data/coaches";
import { formations } from "../../../shared/formations";
import { legendById, legends } from "../../../shared/legends";
import { wageAsk } from "../../../shared/league/career";
import { groupRows } from "../../../shared/league/cups";
import { BUDGET_OPTIONS, RESERVE_OPTIONS, SOLO_SIZES, WINDOW_OPTIONS } from "../../../shared/league/config";
import { coachName, playerName, rosterIds } from "../../../shared/league/clubs";
import { decodeBackup } from "../../../shared/league/storage";
import type { Club, ClubInput, FacilityPart, LeagueOp, LeagueSettings, StaffRole, TrainingFocus } from "../../../shared/league/types";
import { coachValue, playerValue, sellPrice } from "../../../shared/league/value";
import { clubById, draftingCoach, matchPreview, ownedCoaches, ownedPlayers, rateClub, scorersOf, signingPrice, tableOf, turnClubId } from "../../../shared/league/view";
import { searchPeople } from "../../../shared/search";
import { Pitch } from "../Pitch";
import { leagueTokenFromLocation, leagueUrl } from "../links";
import { Splash } from "../screens/Home";
import { useLeague } from "./useLeague";

const SWATCHES = ["#d90429", "#007a33", "#f4f7f2", "#0b4f9c", "#111111", "#e2231a", "#003da5", "#f2d024", "#6e2135", "#c47b3a"];

const PORTE_COPY: Record<NonNullable<LeagueSettings["porte"]>, string> = {
  modesto:
    "Clube pequeno. Caixa operacional curto, estádio e CT no nível 1, elenco mais fraco. A diretoria aceita a parte de baixo e a torcida cobra menos. A reputação começa baixa: outro clube só chama se o trabalho aparecer.",
  medio:
    "Clube médio. Caixa e estrutura no meio do caminho, meta perto da metade da tabela. Errar a colocação derruba a confiança. Abaixo de um limite, a diretoria demite e sobra convite de clube menor.",
  grande:
    "Clube grande. Mais caixa operacional, estrutura no nível 3 e elenco forte, com menos dinheiro de transferência porque o time já veio montado. A diretoria cobra o G4. A reputação alta abre proposta de clube ainda maior.",
};

const PARTS: { id: FacilityPart; label: string }[] = [
  { id: "stadium", label: "Estádio" },
  { id: "training", label: "Centro de treino" },
  { id: "youth", label: "Base" },
  { id: "medical", label: "Médico" },
];

type Intent = "friends" | "solo" | "link";
type Pane = "clube" | "mercado" | "tabela" | "copas" | "gestao" | "historico";

export function LeagueApp({ intent, onExit }: { intent: Intent; onExit: () => void }) {
  const league = useLeague(true);
  const dump = league.dump;
  const mine = dump?.clubs.find((club) => club.playerId === league.playerId) ?? null;
  const commissioner = Boolean(dump && dump.commissionerId === league.playerId);
  const [pane, setPane] = useState<Pane>("clube");
  const [busy, setBusy] = useState(false);

  async function go(op: LeagueOp) {
    setBusy(true);
    try {
      await league.act(op);
    } catch {
      /* o aviso fica no topo */
    } finally {
      setBusy(false);
    }
  }

  const actRef = useRef(league.act);
  actRef.current = league.act;
  const auctionOpen = (dump?.auctions ?? []).some((auction) => auction.status === "open");
  useEffect(() => {
    if (!dump || dump.phase !== "window") return;
    const id = window.setInterval(() => {
      const due = dump.windowKind !== "shut" && dump.windowClosesAt !== undefined && Date.now() >= dump.windowClosesAt;
      if (auctionOpen || due) void actRef.current({ op: "tick" }).catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(id);
  }, [dump, auctionOpen]);

  return (
    <div className="app">
      {league.error ? (
        <div className="toast" role="status">
          {league.error}
        </div>
      ) : null}
      {dump && dump.mode === "friends" && !league.connected && !league.booting ? <div className="offline">Sem o comissário agora. Dá para olhar o clube.</div> : null}
      {league.pending.length ? (
        <div className="offline">
          {league.pending.length} ação(ões) aguardando o comissário.{" "}
          <button className="btn small" onClick={() => void league.flush()}>
            Tentar de novo
          </button>
        </div>
      ) : null}
      {league.booting && !dump ? <Splash /> : null}
      {!dump && !league.booting ? <Setup intent={intent} league={league} onExit={onExit} /> : null}
      {dump && dump.phase === "lobby" ? (
        <Lobby dump={dump} mine={mine} commissioner={commissioner} token={league.token} busy={busy} go={go} backup={league.backup} onExit={onExit} />
      ) : null}
      {dump && dump.phase === "draft" && mine ? <DraftBoard dump={dump} mine={mine} busy={busy} go={go} /> : null}
      {dump && (dump.phase === "window" || dump.phase === "season") && mine ? (
        <Hub
          dump={dump}
          mine={mine}
          commissioner={commissioner}
          pane={pane}
          setPane={setPane}
          busy={busy}
          go={go}
          backup={league.backup}
          claim={league.claim}
          onExit={onExit}
        />
      ) : null}
    </div>
  );
}

function Setup({
  intent,
  league,
  onExit,
}: {
  intent: Intent;
  league: ReturnType<typeof useLeague>;
  onExit: () => void;
}) {
  const [mode, setMode] = useState<Intent>(intent);
  const [nick, setNick] = useState("");
  const [name, setName] = useState("");
  const [short, setShort] = useState("");
  const [primary, setPrimary] = useState(SWATCHES[0]);
  const [secondary, setSecondary] = useState(SWATCHES[4]);
  const [porte, setPorte] = useState<LeagueSettings["porte"]>("medio");
  const [clubs, setClubs] = useState<number>(20);
  const [turns, setTurns] = useState<1 | 2>(2);
  const [link, setLink] = useState(() => {
    const token = leagueTokenFromLocation();
    return token ? leagueUrl(token) : "";
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [claimIt, setClaimIt] = useState(false);
  const [claimClub, setClaimClub] = useState("");

  const club = useMemo<ClubInput>(() => ({ name, short: short || sigla(name), primary, secondary }), [name, short, primary, secondary]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    try {
      await task();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "Não deu para abrir a liga.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="screen">
      {notice ? (
        <div className="toast" role="status">
          {notice}
        </div>
      ) : null}
      <header className="brand">
        <p className="eyebrow">Modo liga</p>
        <h1>Seu clube</h1>
        <p className="lede">Você é o diretor. O caixa, o mercado e a tabela ficam neste celular.</p>
      </header>
      <div className="seg" role="tablist">
        <button type="button" aria-pressed={mode === "friends" || mode === "link"} onClick={() => setMode("friends")}>
          Com amigos
        </button>
        <button type="button" aria-pressed={mode === "solo"} onClick={() => setMode("solo")}>
          Liga solo
        </button>
      </div>

      <section className="card">
        <label className="field">
          <span>Apelido</span>
          <input value={nick} maxLength={16} placeholder="Como te chamam" onChange={(event) => setNick(event.target.value)} />
        </label>
        <label className="field">
          <span>Nome do clube</span>
          <input value={name} maxLength={22} placeholder="Nome inventado" onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field">
          <span>Sigla</span>
          <input value={short || sigla(name)} maxLength={3} onChange={(event) => setShort(event.target.value.toUpperCase())} />
        </label>
        <p className="fine">Cores da camisa. O escudo é só a sigla, sem logo.</p>
        <Swatches value={primary} onPick={setPrimary} label="Cor da camisa" />
        <Swatches value={secondary} onPick={setSecondary} label="Cor da faixa" />
        <div className="kit-preview">
          <Crest name={club.short || "FC"} primary={primary} secondary={secondary} hero />
          <p className="fine">{club.name || "Seu clube"} · {club.short || "FC"}</p>
        </div>
      </section>

      {mode === "solo" ? (
        <section className="card">
          <h2>Brasileirão inventado</h2>
          <p className="fine">Os rivais têm nomes fictícios e as cores de camisa dos clubes da Série A. Os jogadores são as lendas de verdade, já no elenco. Nada é baixado da internet.</p>
          <div className="chips">
            {(["modesto", "medio", "grande"] as const).map((item) => (
              <button key={item} className={porte === item ? "chip on" : "chip"} onClick={() => setPorte(item)}>
                {item === "modesto" ? "Modesto" : item === "medio" ? "Médio" : "Grande"}
              </button>
            ))}
          </div>
          <p className="fine">{PORTE_COPY[porte]}</p>
          <div className="chips">
            {SOLO_SIZES.map((size) => (
              <button key={size} className={clubs === size ? "chip on" : "chip"} onClick={() => setClubs(size)}>
                {size} clubes
              </button>
            ))}
          </div>
          <div className="chips">
            <button className={turns === 1 ? "chip on" : "chip"} onClick={() => setTurns(1)}>
              Turno único
            </button>
            <button className={turns === 2 ? "chip on" : "chip"} onClick={() => setTurns(2)}>
              Ida e volta
            </button>
          </div>
          <button
            className="btn gold"
            disabled={busy}
            onClick={() =>
              void run(() => league.createSolo(nick, club, { porte, clubs, turns, reserves: 5 }))
            }
          >
            Começar a temporada
          </button>
        </section>
      ) : (
        <section className="card">
          <button className="btn gold" disabled={busy} onClick={() => void run(() => league.createFriends(nick, club))}>
            Criar a liga
          </button>
          <label className="field">
            <span>Link da liga</span>
            <input value={link} placeholder="Cola o link do comissário" onChange={(event) => setLink(event.target.value)} />
          </label>
          <button className="btn ghost" disabled={busy} onClick={() => void run(() => league.join(nick, club, link))}>
            Entrar na liga
          </button>
        </section>
      )}

      {league.saved.length ? (
        <section className="card">
          <h2>Neste celular</h2>
          {league.saved.map((record) => (
            <button key={record.dump.code} className="btn ghost" onClick={() => void run(() => league.resume(record))}>
              {record.dump.name} · {record.dump.mode === "solo" ? "solo" : "amigos"} · temporada {record.dump.season}
            </button>
          ))}
        </section>
      ) : null}

      <section className="card">
        <h2>Backup</h2>
        <textarea className="search" rows={4} value={importText} placeholder="Cola o código da liga" onChange={(event) => setImportText(event.target.value)} />
        <label className="fine">
          <input type="checkbox" checked={claimIt} onChange={(event) => setClaimIt(event.target.checked)} /> Assumir a comissão neste celular
        </label>
        {claimIt && importText.trim() ? <ClaimPicker text={importText} value={claimClub} onChange={setClaimClub} /> : null}
        <button
          className="btn ghost"
          disabled={busy || !importText.trim()}
          onClick={() =>
            void run(async () => {
              const record = decodeBackup(importText);
              if (claimIt) await league.claim(record, claimClub || record.dump.clubs[0]?.id || "");
              else await league.resume(record);
            })
          }
        >
          Importar
        </button>
      </section>
      <button className="btn ghost" onClick={onExit}>
        Voltar ao draft rápido
      </button>
    </main>
  );
}

function Lobby({
  dump,
  commissioner,
  token,
  busy,
  go,
  backup,
  onExit,
}: {
  dump: NonNullable<ReturnType<typeof useLeague>["dump"]>;
  mine: Club | null;
  commissioner: boolean;
  token: string;
  busy: boolean;
  go: (op: LeagueOp) => Promise<void>;
  backup: () => string;
  onExit: () => void;
}) {
  const link = token ? leagueUrl(token) : "";
  return (
    <main className="screen">
      <header className="brand">
        <p className="eyebrow">Liga {dump.code}</p>
        <h1>{dump.name}</h1>
        <p className="lede">
          {dump.clubs.length} {dump.clubs.length === 1 ? "clube" : "clubes"}. O celular do comissário guarda a liga.
        </p>
      </header>
      {commissioner ? (
        <section className="card">
          <h2>Regras</h2>
          <div className="chips">
            {BUDGET_OPTIONS.map((budget) => (
              <button key={budget} className={dump.settings.budget === budget ? "chip on" : "chip"} onClick={() => void go({ op: "settings", settings: { budget } })}>
                Caixa {budget}
              </button>
            ))}
          </div>
          <div className="chips">
            {RESERVE_OPTIONS.map((reserves) => (
              <button key={reserves} className={dump.settings.reserves === reserves ? "chip on" : "chip"} onClick={() => void go({ op: "settings", settings: { reserves } })}>
                Elenco de {11 + reserves}
              </button>
            ))}
          </div>
          <div className="chips">
            <button className={dump.settings.turns === 1 ? "chip on" : "chip"} onClick={() => void go({ op: "settings", settings: { turns: 1 } })}>
              Turno único
            </button>
            <button className={dump.settings.turns === 2 ? "chip on" : "chip"} onClick={() => void go({ op: "settings", settings: { turns: 2 } })}>
              Ida e volta
            </button>
          </div>
          <div className="chips">
            {WINDOW_OPTIONS.map((minutes) => (
              <button
                key={minutes}
                className={(dump.settings.windowMinutes ?? 5) === minutes ? "chip on" : "chip"}
                onClick={() => void go({ op: "settings", settings: { windowMinutes: minutes } })}
              >
                Janela {minutes} min
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <section className="card">
        {dump.clubs.map((club) => (
          <div key={club.id} className="club-row">
            <Crest name={club.short} primary={club.primary} secondary={club.secondary} />
            <div>
              <strong>{club.name}</strong>
              <p className="fine">{club.manager}{club.playerId === dump.commissionerId ? " · comissário" : ""}</p>
            </div>
          </div>
        ))}
      </section>
      {link ? (
        <button className="btn gold" onClick={() => void navigator.clipboard.writeText(link)}>
          Copiar link
        </button>
      ) : null}
      <p className="fine">{link}</p>
      {commissioner ? (
        <button className="btn gold" disabled={busy || dump.clubs.length < 2} onClick={() => void go({ op: "start" })}>
          Começar o draft
        </button>
      ) : (
        <p className="fine">Esperando o comissário começar o draft.</p>
      )}
      <BackupBar text={backup()} code={dump.code} />
      <button className="btn ghost" onClick={onExit}>
        Fechar
      </button>
    </main>
  );
}

function DraftBoard({
  dump,
  mine,
  busy,
  go,
}: {
  dump: NonNullable<ReturnType<typeof useLeague>["dump"]>;
  mine: Club;
  busy: boolean;
  go: (op: LeagueOp) => Promise<void>;
}) {
  const coachTurn = draftingCoach(dump);
  const turn = turnClubId(dump);
  const mineTurn = turn === mine.id;
  const [query, setQuery] = useState("");
  const people = useMemo(() => {
    if (coachTurn) {
      const pool = coaches.filter((coach) => !ownedCoaches(dump).has(coach.id));
      const ranked = query.trim() ? searchPeople(query, pool, 12) : [...pool].sort((a, b) => b.peak - a.peak).slice(0, 12);
      const cheap = [...pool].sort((a, b) => coachValue(a) - coachValue(b)).slice(0, 6);
      return uniqueById([...ranked, ...cheap])
        .map((coach) => ({ id: coach.id, name: coach.name, meta: `nota ${coach.peak}`, price: signingPrice(mine, dump, coach.id, true) }))
        .filter((person) => person.price !== null)
        .slice(0, 16);
    }
    const pool = legends.filter((legend) => !ownedPlayers(dump).has(legend.id));
    const ranked = query.trim() ? searchPeople(query, pool, 16) : [...pool].sort((a, b) => b.peak - a.peak).slice(0, 16);
    const cheap = [...pool].sort((a, b) => playerValue(a) - playerValue(b)).slice(0, 8);
    return uniqueById([...ranked, ...cheap])
      .map((legend) => ({ id: legend.id, name: legend.name, meta: legend.positions.join("/"), price: signingPrice(mine, dump, legend.id, false) }))
      .filter((person) => person.price !== null)
      .slice(0, 16);
  }, [coachTurn, dump, mine, query]);

  return (
    <main className="screen">
      <header className="brand">
        <p className="eyebrow">{coachTurn ? "Técnico" : "Draft"}</p>
        <h1>{mineTurn ? "Sua vez" : "Aguardando"}</h1>
        <p className="lede">
          {clubById(dump, turn ?? "")?.name ?? "Alguém"} escolhe. Caixa {mine.budget}. Elenco {rosterIds(mine).length}.
        </p>
      </header>
      <input className="search" value={query} placeholder={coachTurn ? "Buscar técnico" : "Buscar lenda"} onChange={(event) => setQuery(event.target.value)} />
      <div className="list">
        {people.map((person) => (
          <button key={person.id} className="person pick" disabled={busy || !mineTurn || person.price === null} onClick={() => void go({ op: "pick", refId: person.id })}>
            <span>{person.name}</span>
            <small>
              {person.meta}
              {person.price === null ? " · não cabe" : ` · ${person.price}`}
            </small>
          </button>
        ))}
      </div>
    </main>
  );
}

function Hub({
  dump,
  mine,
  commissioner,
  pane,
  setPane,
  busy,
  go,
  backup,
  claim,
  onExit,
}: {
  dump: NonNullable<ReturnType<typeof useLeague>["dump"]>;
  mine: Club;
  commissioner: boolean;
  pane: Pane;
  setPane: (pane: Pane) => void;
  busy: boolean;
  go: (op: LeagueOp) => Promise<void>;
  backup: () => string;
  claim: (record: ReturnType<typeof decodeBackup>, clubId: string) => Promise<void>;
  onExit: () => void;
}) {
  const rating = rateClub(mine);
  const open = dump.phase === "window";
  const marketLive = open && dump.windowKind !== "shut";
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pane]);
  return (
    <main className="screen league-hub">
      <header className="clubhead">
        <Crest name={mine.short} primary={mine.primary} secondary={mine.secondary} hero />
        <div>
          <p className="eyebrow">{dump.mode === "solo" ? (dump.division === 2 ? "Série B" : "Série A") : dump.name} · temporada {dump.season}</p>
          <h1>{mine.name}</h1>
          <p className="status">{dump.phase === "season" ? "Temporada encerrada" : marketLive ? "Janela aberta" : "Janela fechada"}</p>
        </div>
      </header>
      <div className="meters">
        <div className="meter">
          <b>{mine.budget}</b>
          <span>Transferência</span>
        </div>
        <div className="meter">
          <b>{mine.cash ?? 0}</b>
          <span>Caixa</span>
        </div>
        <div className="meter">
          <b>{rating.team.toFixed(1)}</b>
          <span>Time</span>
        </div>
      </div>
      {dump.sacked ? <p className="hint">A diretoria encerrou o ciclo. Em Gestão há convite de outro clube.</p> : null}
      <WindowBanner dump={dump} commissioner={commissioner} busy={busy} go={go} />
      <div className="seg tabs" role="tablist">
        {(
          [
            ["clube", "Clube"],
            ["mercado", "Mercado"],
            ["tabela", "Tabela"],
            ["copas", "Copas"],
            ["gestao", "Gestão"],
            ["historico", "Histórico"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={pane === id} onClick={() => setPane(id)}>
            {label}
          </button>
        ))}
      </div>
      {pane === "clube" ? <ClubPane dump={dump} mine={mine} busy={busy} open={marketLive} go={go} /> : null}
      {pane === "mercado" ? <MarketPane dump={dump} mine={mine} busy={busy} open={marketLive} go={go} /> : null}
      {pane === "tabela" ? <TablePane dump={dump} mine={mine} commissioner={commissioner} busy={busy} open={open} go={go} /> : null}
      {pane === "copas" ? <CopasPane dump={dump} /> : null}
      {pane === "gestao" ? <GestaoPane dump={dump} mine={mine} busy={busy} go={go} /> : null}
      {pane === "historico" ? <HistoryPane dump={dump} commissioner={commissioner} busy={busy} go={go} backup={backup} claim={claim} /> : null}
      <button className="btn ghost" onClick={onExit}>
        Fechar
      </button>
    </main>
  );
}

function ClubPane({
  dump,
  mine,
  busy,
  open,
  go,
}: {
  dump: NonNullable<ReturnType<typeof useLeague>["dump"]>;
  mine: Club;
  busy: boolean;
  open: boolean;
  go: (op: LeagueOp) => Promise<void>;
}) {
  const [slot, setSlot] = useState<number | null>(null);
  const [reserve, setReserve] = useState<string | null>(null);
  const kit = { shirt: mine.primary, trim: mine.secondary, ink: inkOf(mine.primary) };
  const selectedPlayer = reserve ?? (slot !== null ? mine.slots[slot] : null);
  return (
    <section className="card">
      <div className="chips form-scroll">
        {formations.map((formation) => (
          <button key={formation.id} className={mine.formationId === formation.id ? "chip on" : "chip"} onClick={() => void go({ op: "formation", formationId: formation.id })}>
            {formation.name}
          </button>
        ))}
      </div>
      <div className="chips">
        {(["defesa", "equilibrado", "ataque"] as const).map((item) => (
          <button key={item} className={(mine.tactic ?? "equilibrado") === item ? "chip on" : "chip"} onClick={() => void go({ op: "tactic", mentality: item })}>
            {item === "defesa" ? "Defensivo" : item === "ataque" ? "Ofensivo" : "Equilibrado"}
          </button>
        ))}
      </div>
      <Pitch formationId={mine.formationId} slots={mine.slots} kit={kit} interactive selected={slot} showPeak onSelect={setSlot} onSwap={(from, to) => void go({ op: "swap", from, to })} />
      <h3>Banco</h3>
      <div className="chips">
        {mine.reserves.map((id) => (
          <button key={id} className={reserve === id ? "chip on reserve" : "chip reserve"} onClick={() => setReserve(id)}>
            {playerName(id)}
          </button>
        ))}
      </div>
      {slot !== null && reserve ? (
        <button className="btn gold" disabled={busy} onClick={() => void go({ op: "bench", slot, reserveId: reserve })}>
          Colocar no time
        </button>
      ) : null}
      {selectedPlayer && mine.contracts?.[selectedPlayer] ? (
        <ContractLine club={mine} playerId={selectedPlayer} busy={busy} go={go} />
      ) : null}
      <RolesBar mine={mine} busy={busy} go={go} />
      {rosterIds(mine)
        .filter((id) => mine.contracts?.[id]?.loanFrom && mine.contracts?.[id]?.buyOption)
        .map((id) => (
          <button key={id} className="btn gold" disabled={busy} onClick={() => void go({ op: "exercise", playerId: id })}>
            Exercer opção de {playerName(id)} · {mine.contracts?.[id]?.buyOption}
          </button>
        ))}
      <Cobranca busy={busy} taker={mine.penaltyTaker || mine.slots.find(Boolean) || rosterIds(mine)[0] || ""} go={go} />
      {open && selectedPlayer ? (
        <button className="btn ghost" disabled={busy} onClick={() => void go({ op: "sell", playerId: selectedPlayer })}>
          Vender ao mercado por {sellPrice(playerValue(legendById.get(selectedPlayer)!))}
        </button>
      ) : null}
      <p className="fine">Técnico: {coachName(mine.coachId)}. Arrasta as camisas para trocar as vagas.</p>
      <p className="fine">{dump.mode === "solo" ? "Os rivais usam nomes inventados e cores de camisa conhecidas. Os jogadores são reais." : "Cada amigo dirige o próprio clube."}</p>
    </section>
  );
}

function MarketPane({
  dump,
  mine,
  busy,
  open,
  go,
}: {
  dump: NonNullable<ReturnType<typeof useLeague>["dump"]>;
  mine: Club;
  busy: boolean;
  open: boolean;
  go: (op: LeagueOp) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<{ clubId: string; playerId: string } | null>(null);
  const [cash, setCash] = useState(0);
  const [wage, setWage] = useState(1);
  const [years, setYears] = useState(3);
  const [bonus, setBonus] = useState(0);
  const [sellOn, setSellOn] = useState(0);
  const [loan, setLoan] = useState(false);
  const [buyOption, setBuyOption] = useState(0);
  const [give, setGive] = useState<string[]>([]);
  const owned = useMemo(() => ownedPlayers(dump), [dump]);
  const free = useMemo(() => {
    const pool = legends.filter((legend) => !owned.has(legend.id));
    const found = query.trim()
      ? searchPeople(query, pool, 16)
      : [...pool]
          .sort((a, b) => {
            const affordableA = playerValue(a) <= mine.budget ? 0 : 1;
            const affordableB = playerValue(b) <= mine.budget ? 0 : 1;
            if (affordableA !== affordableB) return affordableA - affordableB;
            return b.peak - a.peak;
          })
          .slice(0, 12);
    return found;
  }, [owned, query]);
  const incoming = dump.proposals.filter((proposal) => proposal.status === "pending" && proposal.waitingOn === mine.id);

  return (
    <section className="card">
      <AuctionBoard dump={dump} mine={mine} busy={busy} open={open} free={free} go={go} />
      <h2>Livres</h2>
      <input className="search" value={query} placeholder="Buscar agente livre" onChange={(event) => setQuery(event.target.value)} />
      <div className="list">
        {free.map((legend) => {
          const price = playerValue(legend);
          return (
            <button key={legend.id} className="person free" disabled={busy || !open || price > mine.budget} onClick={() => void go({ op: "buy", playerId: legend.id })}>
              <span>{legend.name}</span>
              <small>
                {legend.positions.join("/")} · {price}
              </small>
            </button>
          );
        })}
      </div>
      <h2>Propostas</h2>
      {incoming.length === 0 ? <p className="fine">Nada esperando a sua resposta.</p> : null}
      {incoming.map((proposal) => {
        const from = clubById(dump, proposal.fromId);
        return (
          <div key={proposal.id} className="card">
            <p>
              {from?.name} oferece {proposal.cash} por {proposal.playersIn.map(playerName).join(", ") || "uma troca"}.
              {proposal.wage !== undefined ? ` Salário ${proposal.wage} por ${proposal.years ?? 3} anos.` : ""}
              {proposal.loan ? " Empréstimo." : ""}
            </p>
            {proposal.note ? <p className="hint">{proposal.note}</p> : null}
            {proposal.talks ? <p className="fine">Rodada {proposal.talks} da negociação.</p> : null}
            <div className="split">
              <button className="btn gold" disabled={busy} onClick={() => void go({ op: "answer", proposalId: proposal.id, decision: "accept" })}>
                Aceitar
              </button>
              <button className="btn ghost" disabled={busy} onClick={() => void go({ op: "answer", proposalId: proposal.id, decision: "reject" })}>
                Recusar
              </button>
              {proposal.wage !== undefined || proposal.loan ? (
                <button
                  className="btn ghost"
                  disabled={busy}
                  onClick={() =>
                    void go({
                      op: "answer",
                      proposalId: proposal.id,
                      decision: "counter",
                      cash,
                      wage,
                      years,
                      bonus,
                      sellOn,
                    })
                  }
                >
                  Contrapor
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
      <h2>Outros clubes</h2>
      {dump.clubs
        .filter((club) => club.id !== mine.id)
        .map((club) => (
          <div key={club.id}>
            <h3>
              {club.short} · {club.name}
            </h3>
            <div className="chips">
              {club.reserves.slice(0, 4).map((id) => (
                <button
                  key={id}
                  className={target?.playerId === id ? "chip on other-player" : "chip other-player"}
                  onClick={() => {
                    setTarget({ clubId: club.id, playerId: id });
                    const value = playerValue(legendById.get(id)!);
                    setCash(Math.min(value, mine.budget));
                  }}
                >
                  {playerName(id)} · {playerValue(legendById.get(id)!)}
                </button>
              ))}
            </div>
          </div>
        ))}
      {target && open ? (
        <div className="card">
          <label className="field">
            <span>Oferta em dinheiro</span>
            <input type="number" min={0} value={cash} onChange={(event) => setCash(Number(event.target.value))} />
          </label>
          <button
            className="btn gold"
            disabled={busy || cash > mine.budget}
            onClick={() => void go({ op: "propose", toId: target.clubId, cash, playersOut: [], playersIn: [target.playerId] })}
          >
            Enviar proposta
          </button>
          <label className="field">
            <span>Salário por rodada</span>
            <input type="number" min={1} value={wage} onChange={(event) => setWage(Number(event.target.value))} />
          </label>
          <label className="field">
            <span>Anos de contrato</span>
            <input type="number" min={1} max={5} value={years} onChange={(event) => setYears(Number(event.target.value))} />
          </label>
          <label className="field">
            <span>Bônus por gol</span>
            <input type="number" min={0} value={bonus} onChange={(event) => setBonus(Number(event.target.value))} />
          </label>
          <label className="field">
            <span>% de revenda</span>
            <input type="number" min={0} max={30} value={sellOn} onChange={(event) => setSellOn(Number(event.target.value))} />
          </label>
          <button type="button" className={loan ? "chip on" : "chip"} onClick={() => setLoan((value) => !value)}>
            {loan ? "Empréstimo" : "Contrato definitivo"}
          </button>
          {loan ? (
            <label className="field">
              <span>Opção de compra</span>
              <input type="number" min={0} value={buyOption} onChange={(event) => setBuyOption(Number(event.target.value))} />
            </label>
          ) : null}
          <p className="fine">Entregar na troca</p>
          <div className="chips">
            {mine.reserves.map((id) => (
              <button
                key={id}
                type="button"
                className={give.includes(id) ? "chip on" : "chip"}
                onClick={() => setGive((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))}
              >
                {playerName(id)}
              </button>
            ))}
          </div>
          <p className="fine">O agente pede cerca de {wageAsk(target.playerId, mine.reputation)} de salário. A banca desconta quem você entrega e responde conforme o caixa.</p>
          <button
            className="btn ghost"
            disabled={busy || cash > mine.budget}
            onClick={() =>
              void go({
                op: "propose",
                toId: target.clubId,
                cash,
                playersOut: give,
                playersIn: [target.playerId],
                wage,
                years,
                bonus,
                sellOn,
                loan,
                buyOption: loan ? buyOption : undefined,
              })
            }
          >
            Levar à mesa
          </button>
        </div>
      ) : null}
    </section>
  );
}

function TablePane({
  dump,
  mine,
  commissioner,
  busy,
  open,
  go,
}: {
  dump: NonNullable<ReturnType<typeof useLeague>["dump"]>;
  mine: Club;
  commissioner: boolean;
  busy: boolean;
  open: boolean;
  go: (op: LeagueOp) => Promise<void>;
}) {
  const table = tableOf(dump);
  const scorers = scorersOf(dump).slice(0, 8);
  const preview = matchPreview(dump, mine.id);
  return (
    <section className="card">
      {preview && open ? (
        <div className="preview">
          <p className="eyebrow">Pré-jogo</p>
          <h2>
            {preview.home ? "Em casa" : "Fora"} contra {preview.opponent}
          </h2>
          <p className="fine">
            Seu time {preview.mine.toFixed(1)} · eles {preview.team.toFixed(1)}. Ponto fraco: {preview.weak.replace(/\.\s*$/, "")}. Forma recente: {preview.form}.
          </p>
        </div>
      ) : null}
      <LiveMatch dump={dump} mine={mine} />
      <h2>Tabela</h2>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Clube</th>
            <th>P</th>
            <th>J</th>
            <th>SG</th>
          </tr>
        </thead>
        <tbody>
          {table.map((row, index) => {
            const club = clubById(dump, row.clubId);
            return (
              <tr key={row.clubId}>
                <td>{index + 1}</td>
                <td>{club?.name}</td>
                <td>{row.pts}</td>
                <td>{row.played}</td>
                <td>{row.gd}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <h3>Artilharia</h3>
      <ul className="fine-list">
        {scorers.map((row) => (
          <li key={row.playerId}>
            {playerName(row.playerId)} · {row.goals}
          </li>
        ))}
      </ul>
      {dump.notes[0] ? <p className="narration">{dump.notes[0].text}</p> : null}
      <h3>Lances</h3>
      <ul className="fine-list">
        {dump.fixtures
          .filter((fixture) => fixture.round === dump.playedRounds && fixture.events?.length)
          .flatMap((fixture) => fixture.events ?? [])
          .map((event, index) => (
            <li key={`${event}-${index}`}>{event}</li>
          ))}
      </ul>
      {commissioner && open ? (
        <div className="split">
          <button className="btn gold" disabled={busy} onClick={() => void go({ op: "play", count: 1 })}>
            Jogar rodada
          </button>
          <button className="btn ghost" disabled={busy} onClick={() => void go({ op: "play", count: 5 })}>
            Jogar as próximas 5
          </button>
        </div>
      ) : null}
      {commissioner && dump.phase === "season" ? (
        <button className="btn gold" disabled={busy} onClick={() => void go({ op: "newSeason" })}>
          Próxima temporada
        </button>
      ) : null}
    </section>
  );
}

function HistoryPane({
  dump,
  commissioner,
  busy,
  go,
  backup,
  claim,
}: {
  dump: NonNullable<ReturnType<typeof useLeague>["dump"]>;
  commissioner: boolean;
  busy: boolean;
  go: (op: LeagueOp) => Promise<void>;
  backup: () => string;
  claim: (record: ReturnType<typeof decodeBackup>, clubId: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [clubId, setClubId] = useState(dump.clubs.find((club) => club.controller === "human" && club.playerId !== dump.commissionerId)?.id ?? "");
  return (
    <section className="card">
      <h2>Títulos</h2>
      {(dump.honours ?? []).length === 0 ? <p className="fine">Nenhuma taça ainda.</p> : null}
      <ul className="fine-list">
        {(dump.honours ?? []).map((honour) => (
          <li key={`${honour.season}-${honour.title}`}>
            Temporada {honour.season}: {honour.winner} ficou com a {honour.title}.
          </li>
        ))}
      </ul>
      {(dump.seasons ?? []).map((season) => (
        <p key={season.season} className="fine">
          Temporada {season.season}: {season.champion} campeão, você em {season.place}º.
          {season.titles?.length ? ` ${season.titles.join(". ")}.` : ""}
        </p>
      ))}
      <h2>Transferências</h2>
      <ul className="fine-list">
        {dump.history.slice(0, 20).map((deal) => (
          <li key={deal.id}>{deal.text}</li>
        ))}
      </ul>
      <BackupBar text={backup()} code={dump.code} />
      {commissioner && dump.mode === "friends" ? (
        <>
          <h3>Passar a comissão</h3>
          <div className="chips">
            {dump.clubs
              .filter((club) => club.playerId !== dump.commissionerId)
              .map((club) => (
                <button key={club.id} className={clubId === club.id ? "chip on" : "chip"} onClick={() => setClubId(club.id)}>
                  {club.manager}
                </button>
              ))}
          </div>
          <button className="btn ghost" disabled={busy || !clubId} onClick={() => void go({ op: "transfer", playerId: dump.clubs.find((club) => club.id === clubId)?.playerId ?? "" })}>
            Passar a comissão
          </button>
        </>
      ) : null}
      <h3>Assumir noutro celular</h3>
      <textarea className="search" rows={3} value={text} placeholder="Cola um backup" onChange={(event) => setText(event.target.value)} />
      <button
        className="btn ghost"
        disabled={!text.trim()}
        onClick={() => {
          const record = decodeBackup(text);
          const id = record.dump.clubs.find((club) => club.controller === "human")?.id ?? record.dump.clubs[0].id;
          void claim(record, id);
        }}
      >
        Assumir a comissão neste celular
      </button>
    </section>
  );
}

function ContractLine({
  club,
  playerId,
  busy,
  go,
}: {
  club: Club;
  playerId: string;
  busy: boolean;
  go: (op: LeagueOp) => Promise<void>;
}) {
  const contract = club.contracts?.[playerId];
  if (!contract) return null;
  const ask = wageAsk(playerId, club.reputation);
  const status = contract.out > 0 ? `Fora por ${contract.out} rodada(s).` : `Forma ${contract.form} · moral ${contract.morale} · fôlego ${contract.fitness}.`;
  return (
    <div className="card">
      <p>
        {playerName(playerId)} · {contract.age} anos · salário {contract.wage} · {contract.years} ano(s) de contrato.
        {contract.loanFrom ? " Emprestado." : ""} {status}
      </p>
      <button className="btn ghost" disabled={busy} onClick={() => void go({ op: "renew", playerId, wage: Math.max(contract.wage, ask), years: Math.min(5, Math.max(contract.years, 2)) })}>
        Renovar por {Math.max(contract.wage, ask)}
      </button>
    </div>
  );
}

function GestaoPane({
  dump,
  mine,
  busy,
  go,
}: {
  dump: NonNullable<ReturnType<typeof useLeague>["dump"]>;
  mine: Club;
  busy: boolean;
  go: (op: LeagueOp) => Promise<void>;
}) {
  const wages = Object.values(mine.contracts ?? {}).reduce((sum, contract) => sum + contract.wage, 0);
  const facilities = mine.facilities ?? { stadium: 1, training: 1, youth: 1, medical: 1 };
  const board = mine.board;
  return (
    <>
    <section className="card">
      <h2>Finanças</h2>
      <div className="meters">
        <div className="meter">
          <b>{mine.cash ?? 0}</b>
          <span>Caixa</span>
        </div>
        <div className="meter">
          <b>{mine.budget}</b>
          <span>Transferência</span>
        </div>
        <div className="meter">
          <b>{wages}</b>
          <span>Folha</span>
        </div>
      </div>
      <p className="fine">Bilheteria em casa, conforme o estádio. Patrocínio segue a reputação. Premiação entra na transferência. Obra, olheiro e salário saem do caixa.</p>
    </section>
    <section className="card">
      <h2>Estrutura</h2>
      {PARTS.map((part) => {
        const level = facilities[part.id];
        const cost = level * 36;
        return (
          <div key={part.id} className="plant">
            <div>
              <p>
                {part.label} · nível {level}
              </p>
              <div className="pips" aria-hidden>
                {[1, 2, 3, 4, 5].map((step) => (
                  <i key={step} className={step <= level ? "on" : ""} />
                ))}
              </div>
            </div>
            <button className="btn ghost" disabled={busy || level >= 5} onClick={() => void go({ op: "upgrade", part: part.id })}>
              {level >= 5 ? "No topo" : `Melhorar · ${cost}`}
            </button>
          </div>
        );
      })}
      <h2>Comissão técnica</h2>
      <div className="chips">
        {(
          [
            ["assistant", "Auxiliar", 18],
            ["fitness", "Preparador", 14],
            ["gk", "Goleiros", 12],
          ] as const
        ).map(([role, label, cost]) => (
          <button
            key={role}
            className={mine.staff?.[role] ? "chip on" : "chip"}
            disabled={busy || Boolean(mine.staff?.[role])}
            onClick={() => void go({ op: "staff", role: role satisfies StaffRole })}
          >
            {mine.staff?.[role] ? `${label} no clube` : `Contratar ${label.toLowerCase()} · ${cost}`}
          </button>
        ))}
      </div>
      <h2>Treino</h2>
      <div className="chips">
        {(["fisico", "tatico", "descanso"] as const satisfies readonly TrainingFocus[]).map((item) => (
          <button key={item} className={(mine.focus ?? "tatico") === item ? "chip on" : "chip"} onClick={() => void go({ op: "train", focus: item })}>
            {item === "fisico" ? "Físico" : item === "tatico" ? "Tático" : "Descanso"}
          </button>
        ))}
      </div>
    </section>
    <section className="card">
      <h2>Diretoria</h2>
      <div className="meters">
        <div className="meter">
          <b>{board?.target ?? "—"}º</b>
          <span>Meta</span>
        </div>
        <div className="meter">
          <b>{board?.confidence ?? "—"}</b>
          <span>Confiança</span>
        </div>
        <div className="meter">
          <b>{board?.job ?? "—"}</b>
          <span>Reputação</span>
        </div>
      </div>
      <div className="bar" aria-hidden>
        <span style={{ width: `${board?.confidence ?? 0}%` }} />
      </div>
      <p className="fine">
        {dump.mode === "solo" ? "Se a confiança cair demais, a diretoria demite e outro clube chama." : "Entre amigos a diretoria cobra, sem tirar ninguém da liga."}
      </p>
      {(dump.offers ?? []).map((offer) => (
        <button key={offer.clubId} className="btn gold" disabled={busy} onClick={() => void go({ op: "job", clubId: offer.clubId })}>
          {offer.text}
        </button>
      ))}
      <h2>Base e olheiro</h2>
      <button className="btn ghost" disabled={busy} onClick={() => void go({ op: "scout" })}>
        Mandar olheiro · 6
      </button>
      <div className="chips">
        {(mine.youth ?? []).map((youth) => (
          <button key={youth.id} className="chip" disabled={busy} onClick={() => void go({ op: "promote", playerId: youth.id })}>
            {playerName(youth.id)} · potencial {youth.potential}
          </button>
        ))}
      </div>
      <h2>Mensagens</h2>
      <ul className="fine-list">
        {(mine.mail ?? []).map((mail) => (
          <li key={mail.id}>{mail.text}</li>
        ))}
      </ul>
      {(dump.seasons ?? []).length ? (
        <>
          <h2>Temporadas</h2>
          <ul className="fine-list">
            {dump.seasons?.map((season) => (
              <li key={season.season}>
                Temporada {season.season}: {season.place}º · campeão {season.champion}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
    </>
  );
}

function BackupBar({ text, code }: { text: string; code: string }) {
  return (
    <div className="split">
      <button className="btn ghost" onClick={() => void navigator.clipboard.writeText(text)}>
        Copiar backup
      </button>
      <button
        className="btn ghost"
        onClick={() => {
          const blob = new Blob([text], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `liga-${code}.json`;
          link.click();
          URL.revokeObjectURL(url);
        }}
      >
        Baixar arquivo
      </button>
    </div>
  );
}

function ClaimPicker({ text, value, onChange }: { text: string; value: string; onChange: (id: string) => void }) {
  let clubs: { id: string; name: string }[] = [];
  try {
    clubs = decodeBackup(text).dump.clubs.map((club) => ({ id: club.id, name: club.name }));
  } catch {
    return <p className="fine">O código ainda não fecha.</p>;
  }
  return (
    <div className="chips">
      {clubs.map((club) => (
        <button key={club.id} className={value === club.id ? "chip on" : "chip"} onClick={() => onChange(club.id)}>
          {club.name}
        </button>
      ))}
    </div>
  );
}

function Swatches({ value, onPick, label }: { value: string; onPick: (hex: string) => void; label: string }) {
  return (
    <div className="swatch-row">
      <span>{label}</span>
      <div className="chips" aria-label={label}>
        {SWATCHES.map((hex) => (
          <button key={label + hex} className={value === hex ? "swatch on" : "swatch"} style={{ background: hex }} aria-label={hex} onClick={() => onPick(hex)} />
        ))}
      </div>
    </div>
  );
}

function clockOf(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function WindowBanner({
  dump,
  commissioner,
  busy,
  go,
}: {
  dump: NonNullable<ReturnType<typeof useLeague>["dump"]>;
  commissioner: boolean;
  busy: boolean;
  go: (op: LeagueOp) => Promise<void>;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = (dump.windowClosesAt ?? now) - now;
  const waiting = dump.phase === "window" && dump.windowKind !== "shut" && left <= 0;
  let text = "Temporada encerrada. O mercado volta na pré-temporada.";
  if (dump.phase === "window" && dump.windowKind !== "shut" && left > 0) {
    const kind = dump.windowKind === "mid" ? "Janela do meio da temporada." : "Pré-temporada.";
    text = `${kind} Janela fecha em ${clockOf(left)}.`;
  } else if (waiting) {
    text = "Janela fecha em 0:00. Aguardando o comissário.";
  } else if (dump.phase === "window") {
    text = dump.midDone ? "Janela fechada. O mercado volta na pré-temporada." : "Janela fechada. O mercado volta no meio da temporada.";
  }
  return (
    <section className="card countdown">
      <p className="countdown-line">{text}</p>
      {commissioner && dump.phase === "window" && dump.windowKind !== "shut" ? (
        <button className="btn ghost" disabled={busy} onClick={() => void go({ op: "closeWindow" })}>
          Encerrar janela
        </button>
      ) : null}
    </section>
  );
}

function AuctionBoard({
  dump,
  mine,
  busy,
  open,
  free,
  go,
}: {
  dump: NonNullable<ReturnType<typeof useLeague>["dump"]>;
  mine: Club;
  busy: boolean;
  open: boolean;
  free: { id: string; name: string }[];
  go: (op: LeagueOp) => Promise<void>;
}) {
  const [now, setNow] = useState(Date.now());
  const [listed, setListed] = useState(mine.reserves[0] ?? mine.slots.find(Boolean) ?? "");
  const [amount, setAmount] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const beaten = (mine.mail ?? []).find((item) => item.text.includes("superado"));
  const openAuctions = (dump.auctions ?? []).filter((auction) => auction.status === "open");
  return (
    <div className="auction-board">
      <h2>Leilão</h2>
      {beaten ? <p className="hint">{beaten.text}</p> : null}
      {open ? (
        <>
          <label className="field">
            <span>Nome no leilão</span>
            <select value={listed} onChange={(event) => setListed(event.target.value)}>
              <optgroup label="Elenco">
                {rosterIds(mine).map((id) => (
                  <option key={id} value={id}>
                    {playerName(id)} · {legendById.get(id) ? playerValue(legendById.get(id)!) : ""}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Agentes livres">
                {free.slice(0, 6).map((legend) => (
                  <option key={legend.id} value={legend.id}>
                    {legend.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <button className="btn gold" disabled={busy || !listed} onClick={() => void go({ op: "auction", playerId: listed })}>
            Leiloar
          </button>
        </>
      ) : (
        <p className="fine">A janela está fechada. Proposta e leilão voltam na próxima janela.</p>
      )}
      {openAuctions.map((auction) => {
        const top = auction.bids[auction.bids.length - 1];
        const floor = Math.max(auction.min, (top?.amount ?? auction.min - 1) + 1);
        return (
          <div key={auction.id} className="card auction">
            <strong>{playerName(auction.playerId)}</strong>
            <p className="fine">
              Lance mínimo {auction.min}. {top ? `Maior lance ${top.amount}, de ${clubById(dump, top.clubId)?.name ?? "um clube"}.` : "Ainda sem lance."}
            </p>
            <p className="countdown-line">Encerra em {clockOf(auction.endsAt - now)}.</p>
            <ol className="bids">
              {[...auction.bids].reverse().map((bid, index) => (
                <li key={`${bid.clubId}-${bid.at}-${index}`}>
                  {clubById(dump, bid.clubId)?.name ?? "Clube"} · {bid.amount}
                </li>
              ))}
            </ol>
            {open ? (
              <div className="split">
                <input type="number" min={floor} value={amount || floor} onChange={(event) => setAmount(Number(event.target.value))} />
                <button className="btn gold" disabled={busy} onClick={() => void go({ op: "bid", auctionId: auction.id, amount: amount || floor })}>
                  Dar lance
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
      {(dump.auctions ?? [])
        .filter((auction) => auction.status !== "open" && auction.note)
        .slice(0, 3)
        .map((auction) => (
          <p key={auction.id} className="fine">
            {auction.note}
          </p>
        ))}
    </div>
  );
}

const ROUND_LABEL: Record<string, string> = { oitavas: "Oitavas", quartas: "Quartas", semi: "Semifinal", final: "Final" };

function CopasPane({ dump }: { dump: NonNullable<ReturnType<typeof useLeague>["dump"]> }) {
  const [drawn, setDrawn] = useState(false);
  const name = (id: string) => clubById(dump, id)?.name ?? "Clube";
  return (
    <section className="card">
      <h2>Copa do Brasil</h2>
      <p className="fine">Mata-mata de ida e volta, com pênaltis. Na liga solo entram clubes da Série A, da Série B e convidados. Entre amigos, a chave junta os clubes da liga e convidados da banca.</p>
      {dump.copa ? (
        <>
          <button className="btn gold" onClick={() => setDrawn(true)}>
            Sortear a chave
          </button>
          {drawn ? (
            <ol className="draw">
              {dump.copa.draw.map((id, index) => (
                <li key={id} style={{ animationDelay: `${index * 90}ms` }}>
                  {name(id)}
                </li>
              ))}
            </ol>
          ) : (
            <p className="fine">A chave já está definida. O sorteio mostra a ordem na tela.</p>
          )}
          <h3>Chave</h3>
          {dump.copa.ties.map((tie) => (
            <p key={tie.id} className="tie">
              {ROUND_LABEL[tie.round] ?? tie.round}: {name(tie.homeId)} {tie.h1 ?? "–"} a {tie.a1 ?? "–"}, volta {tie.h2 ?? "–"} a {tie.a2 ?? "–"} {name(tie.awayId)}
              {tie.pens ? ` · pênaltis ${tie.pens}` : ""}
              {tie.winnerId ? ` · passa ${name(tie.winnerId)}` : ""}
            </p>
          ))}
        </>
      ) : (
        <p className="fine">A Copa abre junto com a temporada.</p>
      )}
      <h2>Libertadores</h2>
      {dump.lib ? (
        <>
          <p className="fine">Fase de grupos e mata-mata. Os nomes dos clubes são inventados. As cores de camisa são as de verdade.</p>
          {dump.lib.groups.map((group) => (
            <div key={group.name}>
              <h3>Grupo {group.name}</h3>
              <table>
                <thead>
                  <tr>
                    <th>Clube</th>
                    <th>Pts</th>
                    <th>SG</th>
                  </tr>
                </thead>
                <tbody>
                  {groupRows(dump, group.clubIds).map((row) => (
                    <tr key={row.id}>
                      <td>{row.name}</td>
                      <td>{row.pts}</td>
                      <td>{row.gd}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          {dump.lib.ties.map((tie) => (
            <p key={tie.id} className="tie">
              {ROUND_LABEL[tie.round] ?? tie.round}: {name(tie.homeId)} {tie.h1 ?? "–"} a {tie.a1 ?? "–"}, volta {tie.h2 ?? "–"} a {tie.a2 ?? "–"} {name(tie.awayId)}
              {tie.pens ? ` · pênaltis ${tie.pens}` : ""}
              {tie.winnerId ? ` · passa ${name(tie.winnerId)}` : ""}
            </p>
          ))}
        </>
      ) : (
        <p className="fine">
          {dump.division === 1
            ? "O G4 desta Série A entra na Libertadores da temporada seguinte."
            : "A Libertadores espera uma temporada da Série A."}
        </p>
      )}
    </section>
  );
}

function RolesBar({
  mine,
  busy,
  go,
}: {
  mine: Club;
  busy: boolean;
  go: (op: LeagueOp) => Promise<void>;
}) {
  const names = rosterIds(mine);
  const [captain, setCaptain] = useState(mine.captain || names[0] || "");
  const [penalty, setPenalty] = useState(mine.penaltyTaker || names[0] || "");
  const [freekick, setFreekick] = useState(mine.freeKickTaker || names[0] || "");
  if (!names.length) return null;
  return (
    <div className="roles">
      <h3>Banco de cobranças</h3>
      <label className="field">
        <span>Capitão</span>
        <select value={captain} onChange={(event) => setCaptain(event.target.value)}>
          {names.map((id) => (
            <option key={id} value={id}>
              {playerName(id)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Pênalti</span>
        <select value={penalty} onChange={(event) => setPenalty(event.target.value)}>
          {names.map((id) => (
            <option key={id} value={id}>
              {playerName(id)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Falta</span>
        <select value={freekick} onChange={(event) => setFreekick(event.target.value)}>
          {names.map((id) => (
            <option key={id} value={id}>
              {playerName(id)}
            </option>
          ))}
        </select>
      </label>
      <button className="btn ghost" disabled={busy} onClick={() => void go({ op: "roles", captain, penalty, freekick })}>
        Confirmar o banco
      </button>
    </div>
  );
}

function Cobranca({
  busy,
  taker,
  go,
}: {
  busy: boolean;
  taker: string;
  go: (op: LeagueOp) => Promise<void>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [aim, setAim] = useState<{ x: number; y: number } | null>(null);
  const [result, setResult] = useState("");
  function release(event: PointerEvent<HTMLDivElement>) {
    if (busy) return;
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    setAim({ x, y });
    const inGoal = x > 0.18 && x < 0.82 && y > 0.12 && y < 0.62;
    const saved = inGoal && x > 0.4 && x < 0.6 && y > 0.28 && y < 0.55;
    const scored = inGoal && !saved;
    setResult(scored ? "Gol" : inGoal ? "Defesa do goleiro" : "Para fora");
    void go({ op: "drill", scored });
  }
  return (
    <div>
      <h3>Cobrança</h3>
      <p className="fine">Solte a bola dentro do gol, longe do goleiro. {taker ? `${playerName(taker)} cobra.` : ""} Uma cobrança por rodada.</p>
      <div className="strike" ref={box} onPointerUp={release}>
        <span className="keeper" />
        <span className="ball" style={aim ? { left: `${aim.x * 100}%`, top: `${aim.y * 100}%` } : undefined} />
      </div>
      {result ? <p className="countdown-line">{result}</p> : null}
    </div>
  );
}

function LiveMatch({ dump, mine }: { dump: NonNullable<ReturnType<typeof useLeague>["dump"]>; mine: Club }) {
  const fixture = dump.fixtures.find(
    (item) => item.round === dump.playedRounds && item.homeGoals !== null && (item.homeId === mine.id || item.awayId === mine.id),
  );
  const [step, setStep] = useState(0);
  useEffect(() => {
    setStep(0);
  }, [dump.playedRounds, fixture?.homeGoals, fixture?.awayGoals]);
  useEffect(() => {
    if (!fixture) return;
    const id = window.setInterval(() => setStep((current) => current + 1), 800);
    return () => window.clearInterval(id);
  }, [fixture, dump.playedRounds]);
  if (!fixture) return null;
  const homeName = clubById(dump, fixture.homeId)?.short ?? "Casa";
  const awayName = clubById(dump, fixture.awayId)?.short ?? "Fora";
  const timeline = ["Bola rolando.", ...fixture.scorers.map((scorer) => `Gol de ${playerName(scorer.playerId)}.`), "Apito final."];
  const shown = timeline.slice(0, Math.min(timeline.length, step + 1));
  const homeGoals = fixture.homeGoals;
  const awayGoals = fixture.awayGoals;
  return (
    <div className="live">
      <p className="eyebrow">Jogo ao vivo</p>
      <p className="live-score">
        {homeName} {homeGoals} a {awayGoals} {awayName}
      </p>
      <ul className="fine-list">
        {shown.map((line, index) => (
          <li key={`${line}-${index}`}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function Crest({ name, primary, secondary, hero }: { name: string; primary: string; secondary: string; hero?: boolean }) {
  return (
    <span className={hero ? "crest hero" : "crest"} style={{ background: primary, color: inkOf(primary), borderColor: secondary }} aria-hidden>
      {name.slice(0, 3)}
    </span>
  );
}

function inkOf(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  if (!Number.isFinite(n)) return "#f6f1e4";
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? "#1a1408" : "#f6f1e4";
}

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}

function sigla(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 3);
}
