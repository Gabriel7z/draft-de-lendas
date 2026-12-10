import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";

const base = process.env.DRAFT_URL ?? "http://127.0.0.1:4173/draft-de-lendas/";
const shot = process.env.SHOT ?? "/opt/cursor/artifacts";

async function main() {
  await mkdir(shot, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "pt-BR" });
  page.on("pageerror", (error) => console.log("pageerror", error.message));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.screenshot({ path: `${shot}/estetica_home.png` });
  await page.getByRole("button", { name: "Liga" }).click();
  await page.getByRole("button", { name: "Liga solo" }).click();
  await page.getByPlaceholder("Como te chamam").fill("Gabriel");
  await page.getByPlaceholder("Nome inventado").fill("Meu Clube");
  await page.getByRole("button", { name: "Grande", exact: true }).click();
  await page.getByText("Clube grande").waitFor();
  await page.screenshot({ path: `${shot}/estetica_dificuldade.png` });
  await page.getByRole("button", { name: "Começar a temporada" }).click();
  await page.getByText("Janela aberta").waitFor({ timeout: 20000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${shot}/estetica_clube.png` });
  await page.getByRole("button", { name: "Gestão", exact: true }).click();
  await page.getByRole("heading", { name: "Finanças" }).waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${shot}/estetica_financas.png` });
  await page.getByRole("button", { name: /Melhorar/ }).first().click();
  await page.getByText("Estádio · nível 4").waitFor({ timeout: 8000 });
  await page.getByRole("heading", { name: "Estrutura" }).evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: `${shot}/estetica_estrutura.png` });
  await page.getByRole("button", { name: "Mercado", exact: true }).click();
  await page.locator(".other-player").first().click();
  await page.getByLabel("Salário por rodada").fill("1");
  await page.getByRole("button", { name: "Levar à mesa" }).click();
  await page.getByText(/Rodada \d+ da negociação/).waitFor({ timeout: 8000 });
  await page.getByText(/Rodada \d+ da negociação/).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shot}/estetica_negociacao.png` });
  await page.getByRole("button", { name: "Tabela", exact: true }).click();
  await page.getByRole("button", { name: "Jogar rodada" }).click();
  await page.getByRole("heading", { name: "Lances" }).waitFor();
  await page.locator(".fine-list li").first().waitFor({ timeout: 8000 });
  await page.screenshot({ path: `${shot}/estetica_partida.png` });
  await browser.close();
  console.log("prints ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
