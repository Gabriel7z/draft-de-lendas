import { coachById } from "../shared/data/coaches";
import { fmt } from "../shared/text";
import { playDemo } from "./demo-match";

const room = playDemo();
const nick = (id: string) => room.players.find((player) => player.id === id)?.nickname ?? "?";

console.log(room.commentary?.text);
console.log("\nRanking:");
for (const [index, id] of (room.results?.ranking ?? []).entries()) {
  const rating = room.results?.ratings.find((item) => item.playerId === id);
  const player = room.players.find((item) => item.id === id);
  const coach = coachById.get(player?.coachId ?? "");
  console.log(`${index + 1}. ${nick(id)}  time ${fmt(rating?.team ?? 0)}  elenco ${fmt(rating?.squad ?? 0)}  técnico ${coach?.name ?? "—"}`);
}
console.log("\nCampo neutro:");
for (const match of room.results?.matches ?? []) {
  console.log(`${nick(match.homeId)} ${match.homeGoals} x ${match.awayGoals} ${nick(match.awayId)}`);
}
