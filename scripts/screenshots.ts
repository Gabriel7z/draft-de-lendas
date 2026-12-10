import { mkdir } from "node:fs/promises";
import { chromium, type Page } from "playwright-core";
import { io, type Socket } from "socket.io-client";
import { snakePlayerId } from "../shared/turn";
import { demoQueues } from "./demo-match";

const base = process.env.DRAFT_URL ?? "http://127.0.0.1:3788";
const ids = ["player-nando", "player-biaaa", "player-caio1"];
const nicks = ["Nando", "Bia", "Caio"];

async function main() {
  await mkdir("/tmp/draft-shots", { recursive: true });
  const queues = demoQueues();
  const lists = [queues.nando, queues.bia, queues.caio];
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: "pt-BR",
  });
  await page.addInitScript((pid) => localStorage.setItem("draft-lendas-pid", pid), ids[0]);
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Criar sala" }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "/tmp/draft-shots/01-home.png" });

  await page.getByPlaceholder("Como a mesa te chama").fill("Nando");
  await page.getByRole("button", { name: "Criar sala" }).click();
  const landed = await Promise.race([
    page.locator(".code-big").waitFor({ timeout: 8000 }).then(() => "lobby"),
    page.locator(".toast").waitFor({ timeout: 8000 }).then(async () => `toast:${await page.locator(".toast").innerText()}`),
  ]).catch(async () => `stuck:${await page.locator("body").innerText()}`);
  if (landed !== "lobby") throw new Error(landed);
  const code = (await page.locator(".code-big").innerText()).trim();

  const bia = await connect(ids[1]);
  const caio = await connect(ids[2]);
  const nando = await connect(ids[0]);
  await emit(bia, "room:join", { playerId: ids[1], nickname: "Bia", code });
  await emit(caio, "room:join", { playerId: ids[2], nickname: "Caio", code });
  await emit(nando, "room:resume", { code, playerId: ids[0] });
  await page.getByText("Caio").waitFor();
  await page.screenshot({ path: "/tmp/draft-shots/02-lobby.png" });

  await page.getByRole("button", { name: "Começar" }).click();
  await page.getByRole("button", { name: "4-1-2-3" }).click();
  await page.getByRole("button", { name: "É essa formação" }).click();
  await emit(bia, "room:formation", { formationId: "433", lock: true });
  await emit(caio, "room:formation", { formationId: "4231", lock: true });
  await page.locator(".search").waitFor();

  const sockets = [nando, bia, caio];
  let pickIndex = 0;
  const play = async (count: number) => {
    for (let step = 0; step < count; step++) {
      const who = snakePlayerId(ids, pickIndex);
      const index = ids.indexOf(who ?? "");
      const pick = lists[index].shift();
      if (!who || !pick) throw new Error(`Sem escolha no índice ${pickIndex}`);
      await emit(sockets[index], "room:pick", { refId: pick.id, slot: pick.slot });
      pickIndex += 1;
    }
  };

  await play(6);
  await page.locator(".shirt-slot", { hasText: "CR7" }).waitFor();
  await page.locator(".search").fill("Kaka");
  await page.locator(".person", { hasText: "Kaká" }).waitFor();
  await page.screenshot({ path: "/tmp/draft-shots/03-draft.png" });
  await page.locator(".person", { hasText: "Kaká" }).click();
  lists[0].shift();
  pickIndex += 1;
  await page.locator("[data-slot='4']", { hasText: "KAKÁ" }).waitFor();
  await page.screenshot({ path: "/tmp/draft-shots/04-campo.png" });
  await drag(page, "[data-slot='4']", "[data-slot='1']");
  await page.locator("[data-slot='1']", { hasText: "KAKÁ" }).waitFor();
  await drag(page, "[data-slot='1']", "[data-slot='4']");
  await page.locator("[data-slot='4']", { hasText: "KAKÁ" }).waitFor();

  while (lists.some((list) => list.length)) await play(1);
  await page.getByText("Melhor time", { exact: true }).waitFor();
  await page.screenshot({ path: "/tmp/draft-shots/05-resultado.png" });
  await page.screenshot({ path: "/tmp/draft-shots/05-completo.png", fullPage: true });
  await page.getByRole("button", { name: /Nando/ }).click();
  await page.locator(".team-card .pitch").scrollIntoViewIfNeeded();
  await page.locator(".team-card").screenshot({ path: "/tmp/draft-shots/06-campo-nando.png" });

  console.log("sala", code, "apelidos", nicks.join(", "));
  await browser.close();
  for (const socket of sockets) socket.close();
}

async function drag(page: Page, fromSel: string, toSel: string) {
  const from = await page.locator(fromSel).boundingBox();
  const to = await page.locator(toSel).boundingBox();
  if (!from || !to) throw new Error(`Sem área para arrastar ${fromSel} até ${toSel}`);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 18 });
  await page.mouse.up();
}

function connect(playerId: string) {
  return new Promise<Socket>((resolve, reject) => {
    const socket = io(base, { transports: ["websocket"] });
    socket.on("connect", () => resolve(socket));
    socket.on("connect_error", reject);
    void playerId;
  });
}

function emit(socket: Socket, event: string, payload: object = {}) {
  return new Promise<void>((resolve, reject) => {
    socket.timeout(8000).emit(event, payload, (err: Error | null, res: { ok?: boolean; error?: string }) => {
      if (err) reject(err);
      else if (!res?.ok) reject(new Error(res?.error ?? event));
      else resolve();
    });
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
