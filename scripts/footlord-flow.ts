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
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Liga" }).click();
  await page.getByRole("button", { name: "Liga solo" }).click();
  await page.getByPlaceholder("Como te chamam").fill("Duda");
  await page.getByPlaceholder("Nome inventado").fill("Meu Clube");
  await page.getByRole("button", { name: "10 clubes" }).click();
  await page.getByRole("button", { name: "Turno único" }).click();
  await page.getByRole("button", { name: "Começar a temporada" }).click();
  await page.getByText(/Janela fecha em/).waitFor({ timeout: 20000 });

  await page.getByRole("button", { name: "Tabela", exact: true }).click();
  await page.getByText("Pré-jogo").waitFor();
  await page.screenshot({ path: `${shot}/footlord_previa_jogo.png` });
  console.log("pré-jogo");

  await page.getByRole("button", { name: "Mercado", exact: true }).click();
  await page.locator(".other-player").first().click();
  await page.getByRole("button", { name: "Contrato definitivo" }).click();
  await page.getByText("Opção de compra").waitFor();
  await page.getByText("Opção de compra").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shot}/footlord_opcao_mesa.png` });
  console.log("opção");

  await page.getByRole("button", { name: "Tabela", exact: true }).click();
  await page.getByRole("button", { name: "Jogar rodada" }).click();
  await page.getByText("Apito final.").waitFor({ timeout: 20000 });
  await page.screenshot({ path: `${shot}/footlord_jogo_ao_vivo.png` });
  console.log("ao vivo");

  await page.getByRole("button", { name: "Gestão", exact: true }).click();
  await page.getByRole("button", { name: "Contratar auxiliar · 18" }).click();
  await page.getByRole("button", { name: "Auxiliar no clube" }).waitFor({ timeout: 8000 });
  await page.getByRole("heading", { name: "Comissão técnica" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shot}/footlord_staff_clube.png` });
  console.log("comissão");

  await page.getByRole("button", { name: "Clube", exact: true }).click();
  const goal = page.locator(".strike");
  await goal.scrollIntoViewIfNeeded();
  const box = await goal.boundingBox();
  if (!box) throw new Error("sem o gol");
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.28);
  await page.getByText(/Gol|Defesa do goleiro|Para fora/).waitFor({ timeout: 8000 });
  await page.screenshot({ path: `${shot}/footlord_cobranca_tela.png` });
  console.log("cobrança");

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
