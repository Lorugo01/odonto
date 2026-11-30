// Cena de amostra da apresentação (1920×1080) com o mouse humano.
// Uso: node amostra-mouse.mjs <saida.webm>
import puppeteer from "puppeteer-core";
import { Human } from "./human.mjs";
import { CURSOR_SCRIPT } from "./cursor.mjs";

const OUT = process.argv[2] ?? "amostra-mouse.webm";
const APP = "http://localhost:5173";
const API = "http://localhost:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--lang=pt-BR", "--force-color-profile=srgb", "--hide-scrollbars"],
});
const page = await browser.newPage();
await page.emulateTimezone("America/Sao_Paulo");
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
await page.evaluateOnNewDocument(CURSOR_SCRIPT);

const login = await (await fetch(`${API}/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: "recepcao@sorriso.com", senha: "senha123" }),
})).json();
await page.goto(`${APP}/login`, { waitUntil: "networkidle0" });
await page.evaluate((s) => {
  localStorage.setItem("dentista-auth-v2", JSON.stringify({ state: { user: s.user, token: s.token, refreshToken: s.refreshToken }, version: 0 }));
  sessionStorage.setItem("__cur", JSON.stringify([1500, 820]));
}, login);
await page.goto(`${APP}/agenda`, { waitUntil: "networkidle0" });
const human = new Human(page, [1500, 820]);
await page.mouse.move(1500, 820);
await sleep(500);

const text = async (t, sel = "button, a") =>
  (await page.evaluateHandle((t, sel) => [...document.querySelectorAll(sel)].find((e) => e.textContent.replace(/\s+/g, " ").includes(t) && e.getBoundingClientRect().width > 0) ?? null, t, sel)).asElement();

const recorder = await page.screencast({ path: OUT });
await human.think(1200);
// Olha a semana e abre a terça no modo "dia por dentista".
const days = await page.$$('button[title="Ver o dia por dentista"]');
await human.point(days[2], 900);
await human.click(days[2]);
await human.think(1400);
// Procura um horário vago e encaixa.
const free = await page.$$('button[title="Marcar neste horário"]');
const slot = free[Math.min(7, free.length - 1)];
const cell = await slot.evaluateHandle((b) => b.parentElement);
await human.hover(cell);
await human.think(500);
await human.click(slot);
await human.think(900);
await human.type(await page.$('input[placeholder^="Buscar por nome"]'), "Beatriz");
const select = await page.$('select[aria-label="Paciente"]');
await human.click(select);
const id = await select.evaluate((s) => [...s.options].find((o) => o.textContent.includes("Beatriz"))?.value);
await page.select('select[aria-label="Paciente"]', id);
await human.think(700);
await human.click(await text("Agendar", "div[role=dialog] button"));
await human.think(2500);
await recorder.stop();
await browser.close();
console.log("ok", OUT);
