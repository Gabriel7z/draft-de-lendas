import { mkdir } from "node:fs/promises";
import { chromium, type Page } from "playwright-core";

const base = process.env.DRAFT_URL ?? "http://127.0.0.1:4173/draft-de-lendas/";
const shot = process.env.SHOT ?? "/opt/cursor/artifacts";

async function main() {
  await mkdir(shot, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-features=WebRtcHideLocalIpsWithMdns"],
  });
  const phones = await Promise.all(
    [
      { nick: "Nando", club: "Norte FC" },
      { nick: "Bia", club: "Serra EC" },
      { nick: "Caio", club: "Rio Clube" },
    ].map(async (who) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "pt-BR" });
      const page = await context.newPage();
      page.on("pageerror", (error) => console.log(who.nick, "pageerror", error.message));
      page.on("console", (msg) => {
        if (msg.type() === "error") console.log(who.nick, "console", msg.text());
      });
      return { ...who, page };
    }),
  );
  const [host, ...guests] = phones;

  await host.page.goto(base, { waitUntil: "domcontentloaded" });
  await host.page.getByRole("button", { name: "Liga" }).click();
  await host.page.screenshot({ path: `${shot}/liga_aba.png` });
  await host.page.getByRole("button", { name: "Liga com amigos" }).click();
  await host.page.getByPlaceholder("Como te chamam").fill(host.nick);
  await host.page.getByPlaceholder("Nome inventado").fill(host.club);
  await host.page.getByRole("button", { name: "Criar a liga" }).click();
  await host.page.getByRole("button", { name: "Começar o draft" }).waitFor({ timeout: 40000 });
  const token = await host.page.evaluate(() => decodeURIComponent(location.hash.replace(/^#l\//, "")));
  if (!token.includes("~")) throw new Error(`Link da liga incompleto: ${token}`);
  console.log("liga", token.split("~")[0]);

  await Promise.all(
    guests.map(async ({ nick, club, page }) => {
      await page.goto(`${base}#l/${token}`, { waitUntil: "domcontentloaded" });
      await page.getByPlaceholder("Como te chamam").fill(nick);
      await page.getByPlaceholder("Nome inventado").fill(club);
      await page.getByRole("button", { name: "Entrar na liga" }).click();
      await page.getByText("Esperando o comissário").waitFor({ timeout: 45000 });
    }),
  );
  await host.page.getByText("Caio").waitFor({ timeout: 15000 });
  await host.page.getByRole("button", { name: "Elenco de 14" }).click();
  await host.page.screenshot({ path: `${shot}/liga_lobby.png` });
  await host.page.getByRole("button", { name: "Começar o draft" }).click();
  await host.page.getByRole("heading", { name: "Sua vez" }).waitFor({ timeout: 20000 });
  await host.page.screenshot({ path: `${shot}/liga_draft.png` });

  await Promise.all(phones.map(({ nick, page }) => draftUntilDone(nick, page)));
  await host.page.getByText("janela aberta").waitFor({ timeout: 20000 });
  console.log("draft fechado");

  const hostReserves = await host.page.locator(".reserve").count();
  console.log("reservas do anfitrião", hostReserves, await host.page.locator(".reserve").allInnerTexts());
  await host.page.locator(".reserve").first().click();
  await host.page.getByRole("button", { name: /Vender ao mercado/ }).click();
  await host.page.waitForFunction((count) => document.querySelectorAll(".reserve").length < count, hostReserves, { timeout: 8000 }).catch(async (error) => {
    console.log("toast", await host.page.locator(".toast").allInnerTexts());
    console.log("ainda", await host.page.locator(".reserve").allInnerTexts());
    console.log((await host.page.locator("body").innerText()).slice(0, 1800));
    await host.page.screenshot({ path: `${shot}/liga_venda_falhou.png` });
    throw error;
  });
  await host.page.getByRole("button", { name: "Mercado", exact: true }).click();
  await host.page.locator(".other-player").first().click();
  await host.page.getByRole("button", { name: "Enviar proposta" }).click();
  const bia = phones[1].page;
  await bia.getByRole("button", { name: "Mercado", exact: true }).click();
  await bia.getByRole("button", { name: "Aceitar" }).waitFor({ timeout: 20000 });
  await bia.screenshot({ path: `${shot}/liga_proposta.png` });
  await bia.getByRole("button", { name: "Aceitar" }).click();
  await bia.getByText("Nada esperando").waitFor({ timeout: 20000 });
  await host.page.getByRole("button", { name: "Histórico", exact: true }).click();
  await host.page.getByText("fechou").waitFor({ timeout: 20000 });

  const caio = phones[2].page;
  await caio.getByRole("button", { name: "Clube", exact: true }).click();
  const caioReserves = await caio.locator(".reserve").count();
  await caio.locator(".reserve").first().click();
  await caio.getByRole("button", { name: /Vender ao mercado/ }).click();
  await caio.waitForFunction((count) => document.querySelectorAll(".reserve").length < count, caioReserves);
  await caio.getByRole("button", { name: "Mercado", exact: true }).click();
  await caio.locator(".free:not([disabled])").first().click();
  await caio.getByRole("button", { name: "Histórico", exact: true }).click();
  await caio.getByText("que estava livre").waitFor({ timeout: 20000 });
  console.log("mercado fechado");

  await host.page.getByRole("button", { name: "Tabela", exact: true }).click();
  await host.page.getByRole("button", { name: "Jogar rodada" }).click();
  await host.page.getByText(/Rodada 1/).waitFor({ timeout: 20000 });
  await host.page.getByRole("button", { name: "Jogar rodada" }).click();
  await host.page.getByText(/Rodada 2/).waitFor({ timeout: 20000 });
  await host.page.screenshot({ path: `${shot}/liga_tabela.png` });
  console.log("duas rodadas");

  const soloContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "pt-BR" });
  const solo = await soloContext.newPage();
  solo.on("pageerror", (error) => console.log("solo pageerror", error.message));
  await solo.goto(base, { waitUntil: "domcontentloaded" });
  await solo.getByRole("button", { name: "Liga" }).click();
  await solo.getByRole("button", { name: "Liga solo" }).click();
  await solo.getByPlaceholder("Como te chamam").fill("Duda");
  await solo.getByPlaceholder("Nome inventado").fill("Meu Clube");
  await solo.getByRole("button", { name: "10 clubes" }).click();
  await solo.getByRole("button", { name: "Começar a temporada" }).click();
  await solo.getByText("janela aberta").waitFor({ timeout: 20000 });
  await solo.screenshot({ path: `${shot}/liga_solo_clube.png` });
  await solo.getByRole("button", { name: "Tabela", exact: true }).click();
  await solo.getByRole("button", { name: "Jogar as próximas 5" }).click();
  await solo.getByText(/Rodada/).waitFor({ timeout: 20000 });
  await solo.screenshot({ path: `${shot}/liga_solo_tabela.png` });
  const names = await solo.locator("tbody td:nth-child(2)").allInnerTexts();
  console.log("tabela solo", names.join(" | "));
  console.log("liga solo jogada");

  await browser.close();
}

async function draftUntilDone(nick: string, page: Page) {
  const start = Date.now();
  let picks = 0;
  while (Date.now() - start < 180000) {
    if (await page.getByRole("button", { name: "Tabela" }).count()) {
      console.log(nick, "escolheu", picks);
      return;
    }
    const button = page.locator(".pick:not([disabled])").first();
    if (!(await button.count())) {
      await page.waitForTimeout(250);
      if ((Date.now() - start) % 15000 < 300) console.log(nick, "espera", await page.locator("h1").innerText().catch(() => "?"));
      continue;
    }
    const before = await page.locator(".lede").innerText().catch(() => "");
    await button.click();
    picks += 1;
    await page
      .waitForFunction((prev) => document.querySelector(".lede")?.textContent !== prev, before, { timeout: 8000 })
      .catch(() => undefined);
  }
  await page.screenshot({ path: `${shot}/liga_draft_travou_${nick}.png` }).catch(() => undefined);
  console.log(nick, "parou em", await page.locator("h1").innerText().catch(() => "?"), await page.locator(".lede").innerText().catch(() => "?"));
  throw new Error(`${nick} não fechou o draft`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
