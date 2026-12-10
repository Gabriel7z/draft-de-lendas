import { coachById } from "./data/coaches";
import { fmt } from "./text";
import type { PublicPlayer, Results } from "./types";

export function buildCommentary(players: PublicPlayer[], results: Results): string {
  const nick = new Map(players.map((p) => [p.id, p.nickname]));
  const rating = new Map(results.ratings.map((r) => [r.playerId, r]));
  const winner = results.winnerId;
  const wr = rating.get(winner)!;
  const ordered = results.ranking.map((id) => ({ id, nick: nick.get(id) ?? "Alguém", rating: rating.get(id)! }));
  const second = ordered[1];

  const paragraphs: string[] = [];
  const used = new Set<string>();
  const take = (lines: string[], star: string) => {
    const line = lines.find((item) => !item.includes(star) && !used.has(item));
    if (line) used.add(line);
    return line;
  };
  const winnerExtra = take(wr.strengths, wr.star) ?? "O conjunto fecha as três faixas.";
  paragraphs.push(
    `Abre o caderno e não tem mistério: ${ordered[0].nick} montou o melhor time da rodada, com ${fmt(wr.team)} de nota de time e ${fmt(wr.squad)} de média de pico. ${wr.star} puxa o elenco. ${winnerExtra}`,
  );

  if (second) {
    const gap = wr.team - second.rating.team;
    const perto = gap < 1.5 ? "chegou colado" : gap < 4 ? "ficou no retrovisor" : "montou time bom, mas a distância apareceu";
    const plus = take(second.rating.strengths, second.rating.star);
    const short = second.rating.weaknesses[0] ?? "O conjunto rende, sem um buraco óbvio.";
    paragraphs.push(`${second.nick} ${perto}, com ${fmt(second.rating.team)}. ${plus ? `${plus} ` : ""}${short}`);
  }

  const rest = ordered.slice(2);
  if (rest.length) {
    const bits = rest.map((row) => {
      const weak = row.rating.weaknesses[0];
      if (weak) return `${row.nick} (${fmt(row.rating.team)}): ${weak}`;
      return `${row.nick} (${fmt(row.rating.team)}) fechou sem buraco, e mesmo assim o pico médio fica atrás de quem juntou seleção de museu.`;
    });
    paragraphs.push(`No resto da mesa: ${bits.join(" ")}`);
  }

  const simNick = nick.get(results.simWinnerId) ?? "o campeão";
  const scores = results.matches
    .map((m) => `${nick.get(m.homeId)} ${m.homeGoals} a ${m.awayGoals} ${nick.get(m.awayId)}`)
    .join(", ");
  if (results.simWinnerId === winner) {
    paragraphs.push(
      `No campo neutro, com o mesmo sorteio para todo mundo, a bola concordou com o papel: ${simNick} também levou a taça relâmpago. Os placares: ${scores}.`,
    );
  } else {
    paragraphs.push(
      `No papel é ${nick.get(winner)}. No campo neutro, o campeonato de um turno virou para ${simNick}. Pode discordar do gramado, não do sorteio: ele é o mesmo em todos os celulares. Os placares: ${scores}.`,
    );
  }

  const coachNotes = ordered
    .map((row) => {
      const player = players.find((p) => p.id === row.id);
      const coach = player?.coachId ? coachById.get(player.coachId) : undefined;
      return coach ? `${row.nick} com ${coach.name}` : null;
    })
    .filter(Boolean);
  if (coachNotes.length) {
    paragraphs.push(`Na área técnica: ${coachNotes.join(", ")}. Quem quiser discutir a nota, a escala está aberta no arquivo do jogo. Aqui a resenha fica com quem montou o time.`);
  }

  return paragraphs.join("\n\n");
}
