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

  const soloContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "pt-BR" });
  const solo = await soloContext.newPage();
  solo.on("pageerror", (error) => console.log("solo", error.message));
  await solo.goto(base, { waitUntil: "domcontentloaded" });
  await solo.getByRole("button", { name: "Liga" }).click();
  await solo.getByRole("button", { name: "Liga solo" }).click();
  await solo.getByPlaceholder("Como te chamam").fill("Duda");
  await solo.getByPlaceholder("Nome inventado").fill("Meu Clube");
  await solo.getByRole("button", { name: "10 clubes" }).click();
  await solo.getByRole("button", { name: "Turno único" }).click();
  await solo.getByRole("button", { name: "Começar a temporada" }).click();
  await solo.getByText(/Janela fecha em/).waitFor({ timeout: 20000 });
  await solo.screenshot({ path: `${shot}/janela_prazo.png` });
  console.log("contagem");

  await solo.getByRole("button", { name: "Copas", exact: true }).click();
  await solo.getByRole("button", { name: "Sortear a chave" }).click();
  await solo.locator(".draw li").nth(7).waitFor({ timeout: 8000 });
  await solo.waitForTimeout(900);
  await solo.screenshot({ path: `${shot}/copa_sorteio_animado.png` });
  console.log("sorteio");

  await solo.getByRole("button", { name: "Tabela", exact: true }).click();
  await solo.getByRole("button", { name: "Jogar as próximas 5" }).click();
  await solo.getByText(/Rodada 5/).waitFor({ timeout: 30000 });
  console.log("meio", (await solo.locator(".status").innerText()).slice(0, 80));
  await solo.getByRole("button", { name: "Jogar as próximas 5" }).click();
  const finished = solo.getByRole("button", { name: "Próxima temporada" });
  try {
    await finished.waitFor({ timeout: 30000 });
  } catch (error) {
    console.log("status", await solo.locator(".status").innerText().catch(() => "?"));
    console.log("toast", await solo.locator(".toast").allInnerTexts());
    console.log((await solo.locator("body").innerText()).slice(0, 1500));
    await solo.screenshot({ path: `${shot}/libertadores_falhou.png` });
    throw error;
  }
  await solo.getByRole("button", { name: "Próxima temporada" }).click();
  await solo.getByText(/temporada 2/i).waitFor({ timeout: 20000 });
  await solo.getByRole("button", { name: "Copas", exact: true }).click();
  await solo.getByRole("heading", { name: "Grupo A" }).scrollIntoViewIfNeeded();
  await solo.waitForTimeout(400);
  await solo.screenshot({ path: `${shot}/libertadores_grupos_g4.png` });
  console.log("libertadores");

  const phones = await Promise.all(
    [
      { nick: "Nando", club: "Norte FC" },
      { nick: "Bia", club: "Serra EC" },
      { nick: "Caio", club: "Rio Clube" },
    ].map(async (who) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "pt-BR" });
      const page = await context.newPage();
      page.on("pageerror", (error) => console.log(who.nick, error.message));
      return { ...who, page };
    }),
  );
  const [host, bia, caio] = phones;
  await host.page.goto(base, { waitUntil: "domcontentloaded" });
  await host.page.getByRole("button", { name: "Liga" }).click();
  await host.page.getByRole("button", { name: "Liga com amigos" }).click();
  await host.page.getByPlaceholder("Como te chamam").fill(host.nick);
  await host.page.getByPlaceholder("Nome inventado").fill(host.club);
  await host.page.getByRole("button", { name: "Criar a liga" }).click();
  await host.page.getByRole("button", { name: "Começar o draft" }).waitFor({ timeout: 40000 });
  const token = await host.page.evaluate(() => decodeURIComponent(location.hash.replace(/^#l\//, "")));
  await Promise.all(
    [bia, caio].map(async ({ nick, club, page }) => {
      await page.goto(`${base}#l/${token}`, { waitUntil: "domcontentloaded" });
      await page.getByPlaceholder("Como te chamam").fill(nick);
      await page.getByPlaceholder("Nome inventado").fill(club);
      await page.getByRole("button", { name: "Entrar na liga" }).click();
      await page.getByText("Esperando o comissário").waitFor({ timeout: 45000 });
    }),
  );
  await host.page.getByText("Caio").waitFor({ timeout: 15000 });
  await host.page.getByRole("button", { name: "Elenco de 14" }).click();
  await host.page.getByRole("button", { name: "Começar o draft" }).click();
  await Promise.all(phones.map(({ nick, page }) => draftUntilDone(nick, page)));
  await host.page.getByText(/Janela fecha em/).waitFor({ timeout: 20000 });
  console.log("draft dos três");

  for (const page of [bia.page, caio.page]) {
    await page.getByRole("button", { name: "Clube", exact: true }).click();
    const before = await page.locator(".reserve").count();
    await page.locator(".reserve").first().click();
    await page.getByRole("button", { name: /Vender ao mercado/ }).click();
    await page.waitForFunction((count) => document.querySelectorAll(".reserve").length < count, before, { timeout: 10000 });
  }
  await host.page.getByRole("button", { name: "Mercado", exact: true }).click();
  await host.page.getByRole("button", { name: "Leiloar" }).waitFor();
  const cheap = await host.page.locator(".auction-board select option").evaluateAll((options) => {
    const rows = options.map((option) => {
      const text = option.textContent ?? "";
      const price = Number(text.split("·").pop()?.trim());
      return { value: (option as HTMLOptionElement).value, price, text };
    });
    return rows.filter((row) => Number.isFinite(row.price)).sort((a, b) => a.price - b.price)[0];
  });
  await host.page.locator(".auction-board select").selectOption(cheap.value);
  await host.page.getByRole("button", { name: "Leiloar" }).click();
  await host.page.getByRole("button", { name: "Dar lance" }).waitFor({ timeout: 10000 });
  console.log("leilão aberto", cheap.text);

  await bia.page.getByRole("button", { name: "Mercado", exact: true }).click();
  await bia.page.getByRole("button", { name: "Dar lance" }).click();
  await caio.page.getByRole("button", { name: "Mercado", exact: true }).click();
  await caio.page.getByText("Maior lance").waitFor({ timeout: 20000 });
  await caio.page.getByRole("button", { name: "Dar lance" }).click();
  await bia.page.getByText(/superado/i).waitFor({ timeout: 20000 });
  await bia.page.locator(".auction").scrollIntoViewIfNeeded();
  await bia.page.screenshot({ path: `${shot}/leilao_tres_amigos.png` });
  console.log("lances");

  await browser.close();
}

async function draftUntilDone(nick: string, page: Page) {
  const start = Date.now();
  while (Date.now() - start < 180000) {
    if (await page.getByRole("button", { name: "Tabela" }).count()) return;
    const button = page.locator(".pick:not([disabled])").first();
    if (!(await button.count())) {
      await page.waitForTimeout(250);
      continue;
    }
    const before = await page.locator(".lede").innerText().catch(() => "");
    await button.click();
    await page.waitForFunction((prev) => document.querySelector(".lede")?.textContent !== prev, before, { timeout: 8000 }).catch(() => undefined);
  }
  throw new Error(`${nick} não fechou o draft`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
