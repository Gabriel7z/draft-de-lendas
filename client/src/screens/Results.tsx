import { useState } from "react";
import { BANK_NOTE } from "../../../shared/config";
import { coachById } from "../../../shared/data/coaches";
import { formationOrDefault, POS_LABEL } from "../../../shared/formations";
import { fmt } from "../../../shared/text";
import { kitFor } from "../kits";
import { Pitch } from "../Pitch";
import { copyLink, downloadCard, resultText, shareLink } from "../share";
import type { Game } from "../useGame";

export function Results({ game }: { game: Game }) {
  const room = game.room!;
  const results = room.results!;
  const [focus, setFocus] = useState(results.winnerId);
  const [note, setNote] = useState("");
  const nick = (id: string) => room.players.find((player) => player.id === id)?.nickname ?? "Alguém";
  const focusIndex = Math.max(0, room.players.findIndex((player) => player.id === focus));
  const focusPlayer = room.players[focusIndex];
  const rating = results.ratings.find((item) => item.playerId === focus) ?? results.ratings[0];
  const winner = results.ratings.find((item) => item.playerId === results.winnerId);
  const coach = coachById.get(focusPlayer.coachId ?? "");
  const sameChampion = results.winnerId === results.simWinnerId;

  async function flash(action: () => Promise<void>, message: string) {
    try {
      await action();
      setNote(message);
      window.setTimeout(() => setNote(""), 1600);
    } catch {
      setNote("Não deu para compartilhar agora.");
    }
  }

  return (
    <main className="screen results">
      <p className="eyebrow">Resultado da sala {room.code}</p>
      <section className="champion">
        <p>Melhor time</p>
        <h1>{nick(results.winnerId)}</h1>
        <strong>{fmt(winner?.team ?? 0)}</strong>
        <small>nota de time · elenco {fmt(winner?.squad ?? 0)}</small>
      </section>

      <ol className="rank">
        {results.ranking.map((id, index) => {
          const row = results.ratings.find((item) => item.playerId === id);
          return (
            <li key={id} className={id === focus ? "on" : ""}>
              <button onClick={() => setFocus(id)}>
                <b>{index + 1}</b>
                <span>
                  <strong>{nick(id)}</strong>
                  <small>
                    time {fmt(row?.team ?? 0)} · elenco {fmt(row?.squad ?? 0)}
                  </small>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <article className="comment">
        <header>
          <span>Comentarista</span>
          <small>{room.commentary?.source === "ai" ? "Narrado com IA" : "Texto do jogo"}</small>
        </header>
        <p>{room.commentary?.text}</p>
      </article>

      <section className="card team-card">
        <h2>{focusPlayer.nickname}</h2>
        <p className="fine">
          {formationOrDefault(focusPlayer.formationId).name}
          {coach ? ` · ${coach.name}` : " · sem técnico"}
        </p>
        <Pitch formationId={focusPlayer.formationId} slots={focusPlayer.slots} kit={kitFor(focusIndex)} showPeak />
        <dl className="breakdown">
          <div>
            <dt>Elenco</dt>
            <dd>{fmt(rating.squad)}</dd>
          </div>
          <div>
            <dt>Com a formação</dt>
            <dd>{fmt(rating.effective)}</dd>
          </div>
          <div>
            <dt>Equilíbrio</dt>
            <dd>{signed(rating.balance)}</dd>
          </div>
          <div>
            <dt>Técnico</dt>
            <dd>{signed(rating.coachBonus)}</dd>
          </div>
        </dl>
        <ul className="notes">
          {rating.strengths.map((line) => (
            <li key={line} className="good">
              {line}
            </li>
          ))}
          {rating.weaknesses.map((line) => (
            <li key={line} className="bad">
              {line}
            </li>
          ))}
        </ul>
        {rating.penalties.length ? (
          <ul className="fine-list">
            {rating.penalties.map((item) => (
              <li key={`${item.slotIndex}-${item.name}`}>
                {item.name} de {POS_LABEL[item.pos].toLowerCase()} perde {item.penalty} no encaixe.
              </li>
            ))}
          </ul>
        ) : (
          <p className="fine">Ninguém fora da posição natural.</p>
        )}
      </section>

      <section className="card">
        <h2>Campo neutro</h2>
        <p className="hint">
          {sameChampion
            ? `${nick(results.simWinnerId)} também levou o campeonato de um turno.`
            : `No papel é ${nick(results.winnerId)}. No gramado neutro, ${nick(results.simWinnerId)} levou a taça.`}
        </p>
        <ul className="matches">
          {results.matches.map((match) => (
            <li key={`${match.homeId}-${match.awayId}`}>
              <span>{nick(match.homeId)}</span>
              <strong>
                {match.homeGoals} × {match.awayGoals}
              </strong>
              <span>{nick(match.awayId)}</span>
            </li>
          ))}
        </ul>
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>PJ</th>
              <th>GM</th>
              <th>SG</th>
              <th>PTS</th>
            </tr>
          </thead>
          <tbody>
            {results.table.map((row) => (
              <tr key={row.playerId}>
                <td>{nick(row.playerId)}</td>
                <td>{row.played}</td>
                <td>{row.gf}</td>
                <td>{row.gd}</td>
                <td>{row.pts}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="fine">O sorteio dos gols é o mesmo em todos os celulares. Semente {results.seed}.</p>
      </section>

      <details className="card disclosure">
        <summary>Como a nota é calculada</summary>
        <p>A nota de elenco é a média dos picos, sem olhar onde cada um joga.</p>
        <p>A nota de time parte da média já com o desconto de quem está fora de posição, soma o equilíbrio entre defesa, meio e ataque, e o ajuste do técnico. Ela não passa de 100.</p>
        <p>{BANK_NOTE}</p>
      </details>

      <div className="sharebar">
        <button className="btn gold" onClick={() => flash(() => shareLink(room), "Pronto para mandar")}>
          Compartilhar
        </button>
        <button className="btn ghost" onClick={() => flash(() => downloadCard(room), "Imagem baixada")}>
          Imagem
        </button>
        <button className="btn ghost" onClick={() => flash(async () => navigator.clipboard.writeText(resultText(room)), "Texto copiado")}>
          Texto
        </button>
        <button className="btn ghost" onClick={() => flash(() => copyLink(room.code), "Link copiado")}>
          Link
        </button>
      </div>
      {note ? <p className="fine center">{note}</p> : null}
      {room.youId === room.hostId ? (
        <button className="btn ghost" onClick={() => game.rematch().catch(() => undefined)}>
          Jogar de novo
        </button>
      ) : null}
    </main>
  );
}

function signed(value: number) {
  const text = fmt(Math.abs(value));
  if (value > 0) return `+${text}`;
  if (value < 0) return `-${text}`;
  return text;
}
