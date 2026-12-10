import { coachById } from "../../shared/data/coaches";
import { formationOrDefault } from "../../shared/formations";
import { legendById } from "../../shared/legends";
import { fmt } from "../../shared/text";
import type { PublicRoom } from "../../shared/types";
import { kitFor } from "./kits";
import { roomUrl } from "./links";
import { loadSession } from "./session";

export function resultText(room: PublicRoom): string {
  if (!room.results) return "Draft de Lendas";
  const nick = (id: string) => room.players.find((player) => player.id === id)?.nickname ?? "Alguém";
  const lines = [
    "Draft de Lendas",
    `Sala ${room.code}`,
    "",
    ...room.results.ranking.map((id, index) => {
      const rating = room.results!.ratings.find((item) => item.playerId === id);
      return `${index + 1}. ${nick(id)} — time ${fmt(rating?.team ?? 0)} · elenco ${fmt(rating?.squad ?? 0)}`;
    }),
    "",
    "Campo neutro:",
    ...room.results.matches.map(
      (match) => `${nick(match.homeId)} ${match.homeGoals} x ${match.awayGoals} ${nick(match.awayId)}`,
    ),
  ];
  return lines.join("\n");
}

function linkFor(code: string): string {
  const saved = loadSession();
  const token = saved && saved.code === code && saved.token ? saved.token : code;
  return roomUrl(token);
}

export async function shareLink(room: PublicRoom) {
  const url = linkFor(room.code);
  const text = resultText(room);
  if (navigator.share) {
    try {
      await navigator.share({ title: "Draft de Lendas", text, url });
      return;
    } catch {
      /* o usuário fechou a folha, ou o aparelho não aceitou o texto */
    }
  }
  await navigator.clipboard.writeText(`${text}\n${url}`);
}

export async function copyLink(code: string) {
  await navigator.clipboard.writeText(linkFor(code));
}

export async function downloadCard(room: PublicRoom) {
  const blob = await renderCard(room);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `draft-de-lendas-${room.code}.png`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function renderCard(room: PublicRoom): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1440;
  const ctx = canvas.getContext("2d");
  if (!ctx || !room.results) throw new Error("Sem resultado para desenhar.");
  const nick = (id: string) => room.players.find((player) => player.id === id)?.nickname ?? "Alguém";
  const winnerId = room.results.winnerId;
  const winnerIndex = room.players.findIndex((player) => player.id === winnerId);
  const winner = room.players[winnerIndex];
  const rating = room.results.ratings.find((item) => item.playerId === winnerId);
  const kit = kitFor(Math.max(0, winnerIndex));

  const bg = ctx.createLinearGradient(0, 0, 0, 1440);
  bg.addColorStop(0, "#123822");
  bg.addColorStop(0.35, "#07140e");
  bg.addColorStop(1, "#06110c");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1440);

  ctx.fillStyle = "#e7c56a";
  ctx.font = "64px Anton, Impact, sans-serif";
  ctx.fillText("DRAFT DE LENDAS", 72, 110);
  ctx.fillStyle = "#d7e2d6";
  ctx.font = "32px Outfit, sans-serif";
  ctx.fillText(`Sala ${room.code}`, 72, 158);

  ctx.fillStyle = "#f6f1e4";
  ctx.font = "72px Anton, Impact, sans-serif";
  ctx.fillText(winner?.nickname ?? "Campeão", 72, 250);
  ctx.fillStyle = "#e7c56a";
  ctx.font = "42px Outfit, sans-serif";
  const coach = coachById.get(winner?.coachId ?? "");
  ctx.fillText(
    `Nota de time ${fmt(rating?.team ?? 0)}   ·   elenco ${fmt(rating?.squad ?? 0)}${coach ? `   ·   ${coach.short}` : ""}`,
    72,
    310,
  );

  drawPitch(ctx, 72, 360, 936, 620, winner?.formationId ?? "433", winner?.slots ?? [], kit.shirt, kit.trim);

  ctx.fillStyle = "#f6f1e4";
  ctx.font = "36px Outfit, sans-serif";
  ctx.fillText("Classificação", 72, 1040);
  room.results.ranking.slice(0, 8).forEach((id, index) => {
    const row = room.results!.ratings.find((item) => item.playerId === id);
    ctx.fillStyle = index === 0 ? "#e7c56a" : "#f6f1e4";
    ctx.font = "34px Outfit, sans-serif";
    ctx.fillText(`${index + 1}. ${nick(id)}`, 72, 1100 + index * 38);
    ctx.fillText(fmt(row?.team ?? 0), 860, 1100 + index * 38);
  });

  return await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Não deu para gerar a imagem."))), "image/png");
  });
}

function drawPitch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  formationId: string,
  slots: (string | null)[],
  shirt: string,
  trim: string,
) {
  ctx.save();
  roundRect(ctx, x, y, w, h, 28);
  ctx.clip();
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#1b8a40" : "#167538";
    ctx.fillRect(x, y + (h / 8) * i, w, h / 8 + 1);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 28, y + 28, w - 56, h - 56);
  ctx.beginPath();
  ctx.moveTo(x + 28, y + h / 2);
  ctx.lineTo(x + w - 28, y + h / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 70, 0, Math.PI * 2);
  ctx.stroke();

  const formation = formationOrDefault(formationId);
  formation.slots.forEach((slot, index) => {
    const legend = legendById.get(slots[index] ?? "");
    const px = x + (slot.x / 100) * w;
    const py = y + (slot.y / 100) * h;
    ctx.fillStyle = shirt;
    ctx.strokeStyle = trim;
    ctx.lineWidth = 3;
    roundRect(ctx, px - 54, py - 28, 108, 44, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#14210b";
    ctx.font = "22px Outfit, sans-serif";
    ctx.textAlign = "center";
    const label = legend?.short ?? slot.pos;
    ctx.fillText(label.slice(0, 12), px, py + 6);
    ctx.textAlign = "left";
  });
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
