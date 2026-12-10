import { useMemo, useState } from "react";
import { coaches } from "../../../shared/data/coaches";
import { formations, formationOrDefault, POS_LABEL, positionPenalty } from "../../../shared/formations";
import { legends } from "../../../shared/legends";
import { searchPeople } from "../../../shared/search";
import { snakePlayerId } from "../../../shared/turn";
import type { Coach, Legend } from "../../../shared/types";
import { kitFor } from "../kits";
import { Pitch } from "../Pitch";
import { useRemaining, type Game } from "../useGame";

export function Draft({ game }: { game: Game }) {
  const room = game.room!;
  const me = room.players.find((player) => player.id === room.youId);
  const view = me ?? room.players.find((player) => player.id === room.turnPlayerId) ?? room.players[0];
  const viewIndex = room.players.findIndex((player) => player.id === view.id);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"players" | "coaches">("players");
  const [selected, setSelected] = useState<number | "coach" | null>(null);
  const formation = formationOrDefault(view.formationId);
  const selectedPos = typeof selected === "number" ? formation.slots[selected]?.pos : null;
  const remaining = useRemaining(room.serverNow, room.deadline);
  const myTurn = room.settings.mode === "free" || room.turnPlayerId === room.youId;
  const canPick = Boolean(me) && !me?.ready && room.phase === "draft" && myTurn;
  const taken = useMemo(() => {
    const ids = new Set(room.takenIds);
    for (const id of view.slots) if (id) ids.add(id);
    if (view.coachId) ids.add(view.coachId);
    return ids;
  }, [room.takenIds, view.slots, view.coachId]);

  const players = useMemo(() => {
    if (tab !== "players") return [];
    if (!query && selectedPos) {
      return [...legends]
        .sort(
          (a, b) =>
            positionPenalty(a.positions, selectedPos) - positionPenalty(b.positions, selectedPos) || b.peak - a.peak,
        )
        .slice(0, 24);
    }
    return searchPeople(query, legends, 24);
  }, [query, selectedPos, tab]);

  const coachList = useMemo(() => (tab === "coaches" ? searchPeople(query, coaches, 24) : []), [query, tab]);
  const coach = coaches.find((item) => item.id === view.coachId);
  const filled = view.slots.filter(Boolean).length + (view.coachId ? 1 : 0);
  const upcoming =
    room.phase === "draft" && room.settings.mode === "snake"
      ? [1, 2, 3]
          .map((step) => snakePlayerId(room.players.map((player) => player.id), room.pickIndex + step))
          .map((id) => room.players.find((player) => player.id === id)?.nickname)
          .filter(Boolean)
      : [];

  async function choose(id: string, kind: "players" | "coaches") {
    const slot = kind === "coaches" ? "coach" : typeof selected === "number" ? selected : "auto";
    try {
      await game.pick(id, slot);
      setQuery("");
    } catch {
      /* aviso no topo */
    }
  }

  return (
    <main className="draft">
      <header className="turnbar">
        <div>
          <strong>{headline(room.phase, myTurn, room.players.find((player) => player.id === room.turnPlayerId)?.nickname, me?.nickname)}</strong>
          <small>
            {room.settings.mode === "snake" ? "Serpentina" : "Livre"} · {filled}/12
            {upcoming.length ? ` · depois ${upcoming.join(", ")}` : ""}
          </small>
        </div>
        {remaining !== null ? <span className="clock">{formatClock(remaining)}</span> : <span className="code-pill">{room.code}</span>}
      </header>

      <div className="form-scroll" role="listbox" aria-label="Formação">
        {formations.map((item) => (
          <button
            key={item.id}
            className={item.id === view.formationId ? "chip on" : "chip"}
            disabled={!me || me.ready}
            onClick={() => game.formation(item.id, false).catch(() => undefined)}
          >
            {item.name}
          </button>
        ))}
      </div>

      <div className="pitch-wrap">
        <Pitch
          formationId={view.formationId}
          slots={view.slots}
          kit={kitFor(viewIndex)}
          interactive={Boolean(me) && !me?.ready}
          selected={typeof selected === "number" ? selected : null}
          onSelect={(index) => {
            setSelected(index);
            setTab("players");
          }}
          onSwap={(from, to) => game.swap(from, to).catch(() => undefined)}
        />
      </div>

      <button
        className={selected === "coach" ? "coach-btn on" : "coach-btn"}
        disabled={!me || me.ready}
        onClick={() => {
          setSelected("coach");
          setTab("coaches");
        }}
      >
        <span>Técnico</span>
        <strong>{coach ? coach.name : "Escolher"}</strong>
      </button>

      {room.phase === "formation" && me ? (
        <div className="confirm">
          <p>{formation.hint}</p>
          {me.formationLocked ? (
            <p className="waiting">Formação confirmada. Esperando o resto da mesa.</p>
          ) : (
            <button className="btn gold" onClick={() => game.formation(view.formationId, true).catch(() => undefined)}>
              É essa formação
            </button>
          )}
          <Waiting roomPlayers={room.players} />
        </div>
      ) : (
        <section className="dock">
          {!me ? <p className="hint">Você está só acompanhando {view.nickname}.</p> : null}
          {me && !myTurn && room.phase === "draft" ? (
            <p className="hint">Vez de {room.players.find((player) => player.id === room.turnPlayerId)?.nickname}. Dá para arrastar o seu time enquanto espera.</p>
          ) : null}
          {me?.ready ? <p className="hint">Elenco fechado. Quando todo mundo fechar, sai o resultado.</p> : null}
          <div className="seg">
            <button aria-pressed={tab === "players"} onClick={() => setTab("players")}>
              Jogadores
            </button>
            <button aria-pressed={tab === "coaches"} onClick={() => setTab("coaches")}>
              Técnicos
            </button>
          </div>
          <input
            className="search"
            value={query}
            placeholder={tab === "coaches" ? "Buscar técnico ou apelido" : "Nome, apelido ou erro de digitação"}
            enterKeyHint="search"
            autoCorrect="off"
            autoCapitalize="none"
            disabled={!canPick}
            onChange={(event) => setQuery(event.target.value)}
          />
          {selectedPos ? <p className="fine">Vaga: {POS_LABEL[selectedPos]}. Toque num nome para escalar.</p> : null}
          <div className="results">
            {tab === "players"
              ? players.map((legend) => (
                  <PersonButton
                    key={legend.id}
                    person={legend}
                    detail={`${legend.positions.map((pos) => POS_LABEL[pos]).slice(0, 2).join(" · ")} · ${legend.country} · ${legend.era}`}
                    blocked={taken.has(legend.id)}
                    disabled={!canPick || taken.has(legend.id)}
                    onClick={() => choose(legend.id, "players")}
                  />
                ))
              : coachList.map((item) => (
                  <PersonButton
                    key={item.id}
                    person={item}
                    detail={`${item.style} · ${item.country}`}
                    blocked={taken.has(item.id)}
                    disabled={!canPick || taken.has(item.id)}
                    onClick={() => choose(item.id, "coaches")}
                  />
                ))}
            {tab === "players" && players.length === 0 ? <p className="fine">Ninguém com esse nome. Tenta o apelido.</p> : null}
          </div>
          {room.settings.mode === "free" && me && !me.ready ? (
            <div className="split tight">
              <button className="btn gold" disabled={filled < 12} onClick={() => game.lock().catch(() => undefined)}>
                Fechar elenco
              </button>
              {room.youId === room.hostId ? (
                <button className="btn ghost" onClick={() => game.force().catch(() => undefined)}>
                  Encerrar
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      )}
    </main>
  );
}

function PersonButton({
  person,
  detail,
  blocked,
  disabled,
  onClick,
}: {
  person: Legend | Coach;
  detail: string;
  blocked: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button className="person" disabled={disabled} onClick={onClick}>
      <b className={person.peak >= 96 ? "peak gold" : person.peak >= 90 ? "peak good" : "peak"}>{person.peak}</b>
      <span>
        <strong>{person.name}</strong>
        <small>{blocked ? "Já foi" : detail}</small>
      </span>
    </button>
  );
}

function Waiting({ roomPlayers }: { roomPlayers: { nickname: string; formationLocked: boolean }[] }) {
  const pending = roomPlayers.filter((player) => !player.formationLocked).map((player) => player.nickname);
  if (!pending.length) return null;
  return <p className="fine">Falta confirmar: {pending.join(", ")}</p>;
}

function headline(phase: string, myTurn: boolean, turnName?: string, me?: string) {
  if (phase === "formation") return "Escolhe a formação";
  if (myTurn) return me ? `Sua vez, ${me}` : "Sua vez";
  return `Vez de ${turnName ?? "alguém"}`;
}

function formatClock(ms: number) {
  const total = Math.ceil(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
