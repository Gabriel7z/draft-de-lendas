import { mkdir } from "node:fs/promises";
import { chromium, type Page } from "playwright-core";

const base = process.env.DRAFT_URL ?? "http://127.0.0.1:4173/draft-de-lendas/";
const shot = "/tmp/draft-shots";

async function main() {
  await mkdir(shot, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-features=WebRtcHideLocalIpsWithMdns"],
  });
  const pages = await Promise.all(
    ["Nando", "Bia", "Caio"].map(async (nick) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "pt-BR" });
      const page = await context.newPage();
      page.on("pageerror", (error) => console.log(nick, "pageerror", error.message));
      return { nick, page };
    }),
  );
  const [host, ...guests] = pages;

  await host.page.goto(base, { waitUntil: "domcontentloaded" });
  await host.page.getByRole("button", { name: "Criar sala" }).waitFor();
  await host.page.getByPlaceholder("Como a mesa te chama").fill(host.nick);
  await host.page.getByRole("button", { name: "Criar sala" }).click();
  await host.page.locator(".code-big").waitFor({ timeout: 30000 });
  const token = await host.page.evaluate(() => decodeURIComponent(location.hash.replace(/^#s\//, "")));
  if (!token.includes("~")) throw new Error(`Link da sala incompleto: ${token}`);
  console.log("sala", token.split("~")[0]);

  await Promise.all(
    guests.map(async ({ nick, page }) => {
      await page.goto(`${base}#s/${token}`, { waitUntil: "domcontentloaded" });
      await page.getByPlaceholder("Como a mesa te chama").fill(nick);
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.locator(".code-big").waitFor({ timeout: 45000 });
    }),
  );
  await host.page.getByText("Caio").waitFor({ timeout: 15000 });
  await host.page.screenshot({ path: `${shot}/02-lobby.png` });

  await host.page.getByRole("button", { name: "Livre" }).click();
  await host.page.getByText("Todo mundo monta junto").waitFor();
  await host.page.getByRole("button", { name: "Começar" }).click();
  await Promise.all(pages.map(({ page }) => page.locator(".search").waitFor({ timeout: 20000 })));
  await host.page.getByRole("button", { name: "4-1-2-3" }).click();
  await host.page.locator(".chip.on", { hasText: "4-1-2-3" }).waitFor();
  await host.page.screenshot({ path: `${shot}/03-draft.png` });
  await host.page.locator(".pitch-wrap").screenshot({ path: `${shot}/04-campo-vazio.png` });

  await Promise.all(pages.map(({ nick, page }) => fillSquad(nick, page)));
  await host.page.locator(".pitch-wrap").screenshot({ path: `${shot}/04-campo-nando.png` });
  await Promise.all(pages.map(({ page }) => page.getByRole("button", { name: "Fechar elenco" }).click()));
  await host.page.getByText("Melhor time", { exact: true }).waitFor({ timeout: 30000 });
  await host.page.screenshot({ path: `${shot}/05-resultado.png` });
  await host.page.locator(".team-card").screenshot({ path: `${shot}/06-campo-resultado.png` });
  console.log("partida fechada");

  await browser.close();
}

async function fillSquad(nick: string, page: Page) {
  for (let pick = 0; pick < 11; pick++) {
    const before = await page.locator(".turnbar small").innerText();
    await page.locator(".person:not([disabled])").first().click();
    await page.waitForFunction((prev) => document.querySelector(".turnbar small")?.textContent !== prev, before, { timeout: 20000 });
  }
  await page.getByRole("button", { name: "Técnicos" }).click();
  await page.getByPlaceholder("Buscar técnico ou apelido").waitFor();
  const beforeCoach = await page.locator(".turnbar small").innerText();
  await page.locator(".person:not([disabled])").first().click();
  await page.waitForFunction((prev) => document.querySelector(".turnbar small")?.textContent !== prev, beforeCoach, { timeout: 20000 });
  console.log(nick, await page.locator(".turnbar small").innerText());
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
