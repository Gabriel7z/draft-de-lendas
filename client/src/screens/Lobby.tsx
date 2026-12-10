import { useState } from "react";
import { FREE_MINUTE_OPTIONS, PICK_SECOND_OPTIONS } from "../../../shared/config";
import type { Game } from "../useGame";
import { copyLink } from "../share";

export function Lobby({ game }: { game: Game }) {
  const room = game.room!;
  const me = room.players.find((player) => player.id === room.youId);
  const host = room.youId === room.hostId;
  const [copied, setCopied] = useState(false);
  const [nick, setNick] = useState("");

  async function copy() {
    await copyLink(room.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  if (room.spectator || !me) {
    return (
      <main className="screen">
        <p className="eyebrow">Sala {room.code}</p>
        <h1 className="title">A mesa já está armada</h1>
        <p className="lede">Entra com um apelido se ainda couber, ou fica só olhando.</p>
        {room.phase === "lobby" ? (
          <section className="card">
            <label className="field">
              <span>Apelido</span>
              <input value={nick} maxLength={16} onChange={(event) => setNick(event.target.value)} />
            </label>
            <button className="btn gold" onClick={() => game.join(nick, room.code).catch(() => undefined)}>
              Entrar nessa sala
            </button>
          </section>
        ) : (
          <p className="fine">A rodada já começou. Você acompanha daqui.</p>
        )}
        <PlayerList game={game} />
      </main>
    );
  }

  return (
    <main className="screen">
      <p className="eyebrow">Sala</p>
      <div className="code-row">
        <h1 className="code-big">{room.code}</h1>
        <button className="btn ghost small" onClick={() => copy().catch(() => undefined)}>
          {copied ? "Link copiado" : "Copiar link"}
        </button>
      </div>
      <p className="lede">Manda o link no grupo. Cada amigo abre no próprio celular. As letras grandes são só o apelido da sala.</p>

      <PlayerList game={game} />

      <section className="card">
        <h2>Regras</h2>
        <div className="seg" role="group" aria-label="Modo">
          <button
            aria-pressed={room.settings.mode === "snake"}
            disabled={!host}
            onClick={() => game.settings({ ...room.settings, mode: "snake" }).catch(() => undefined)}
          >
            Serpentina
          </button>
          <button
            aria-pressed={room.settings.mode === "free"}
            disabled={!host}
            onClick={() => game.settings({ ...room.settings, mode: "free" }).catch(() => undefined)}
          >
            Livre
          </button>
        </div>
        <p className="hint">
          {room.settings.mode === "snake"
            ? "A vez vai e volta. Quem escolhe o nome primeiro leva, e ninguém repete."
            : "Todo mundo monta junto. Pode repetir craque: é a resenha do grupo, não um leilão."}
        </p>
        <h3>{room.settings.mode === "snake" ? "Tempo por escolha" : "Tempo para fechar"}</h3>
        <div className="chips">
          {(room.settings.mode === "snake" ? PICK_SECOND_OPTIONS : FREE_MINUTE_OPTIONS).map((value) => {
            const active = room.settings.mode === "snake" ? room.settings.pickSeconds === value : room.settings.freeMinutes === value;
            const label = value === 0 ? "Sem tempo" : room.settings.mode === "snake" ? `${value}s` : `${value} min`;
            return (
              <button
                key={value}
                className={active ? "chip on" : "chip"}
                disabled={!host}
                onClick={() =>
                  game
                    .settings(
                      room.settings.mode === "snake"
                        ? { ...room.settings, pickSeconds: value }
                        : { ...room.settings, freeMinutes: value },
                    )
                    .catch(() => undefined)
                }
              >
                {label}
              </button>
            );
          })}
        </div>
        {!host ? <p className="fine">Quem abriu a sala escolhe as regras.</p> : null}
      </section>

      {host ? (
        <div className="stack">
          <button className="btn ghost" onClick={() => game.shuffle().catch(() => undefined)}>
            Sortear a ordem
          </button>
          <button
            className="btn gold"
            disabled={room.players.length < 2}
            onClick={() => game.start().catch(() => undefined)}
          >
            {room.players.length < 2 ? "Falta gente" : "Começar"}
          </button>
        </div>
      ) : (
        <p className="waiting">Esperando {room.players.find((player) => player.id === room.hostId)?.nickname} começar.</p>
      )}
      <button className="text-btn" onClick={() => game.leave().catch(() => undefined)}>
        Sair da sala
      </button>
    </main>
  );
}

function PlayerList({ game }: { game: Game }) {
  const room = game.room!;
  const host = room.youId === room.hostId;
  return (
    <section className="card">
      <h2>
        Na mesa <span>{room.players.length}/8</span>
      </h2>
      <ol className="players">
        {room.players.map((player, index) => (
          <li key={player.id} className={player.connected ? "" : "off"}>
            <span className="order">{index + 1}</span>
            <span className="who">
              <strong>{player.nickname}</strong>
              <small>
                {player.id === room.hostId ? "Anfitrião" : "Na ordem do draft"}
                {player.id === room.youId ? " · você" : ""}
                {player.connected ? "" : " · caiu"}
              </small>
            </span>
            {host && player.id !== room.hostId ? (
              <button className="text-btn" onClick={() => game.kick(player.id).catch(() => undefined)}>
                Tirar
              </button>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
