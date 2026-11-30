// Gera os prints da landing page a partir do app rodando em localhost.
import puppeteer from "puppeteer-core";
import { mkdirSync } from "fs";

const OUT = process.argv[2];
const APP = "http://localhost:5173";
const API = "http://localhost:3000";
mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--lang=pt-BR", "--force-color-profile=srgb"],
});

async function session(email) {
  const r = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, senha: "senha123" }),
  });
  return r.json();
}

async function pageAs(email, viewport) {
  const page = await browser.newPage();
  await page.emulateTimezone("America/Sao_Paulo");
  await page.setViewport(viewport);
  const d = await session(email);
  await page.goto(`${APP}/login`, { waitUntil: "networkidle0" });
  await page.evaluate((s) => {
    localStorage.setItem(
      "dentista-auth-v2",
      JSON.stringify({ state: { user: s.user, token: s.token, refreshToken: s.refreshToken }, version: 0 }),
    );
  }, d);
  return page;
}

async function shot(page, path, name, prepare) {
  await page.goto(`${APP}${path}`, { waitUntil: "networkidle0" });
  if (prepare) await prepare(page);
  await new Promise((r) => setTimeout(r, 700));
  await page.screenshot({ path: `${OUT}/${name}.webp`, type: "webp", quality: 82 });
  console.log("ok", name);
}

const clickText = async (page, text) => {
  await page.evaluate((t) => {
    const el = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === t);
    el?.click();
  }, text);
  await new Promise((r) => setTimeout(r, 900));
};

const desktop = { width: 1440, height: 900, deviceScaleFactor: 1.5 };
const admin = await pageAs("admin@sorriso.com", desktop);
await shot(admin, "/dashboard", "dashboard");
await shot(admin, "/agenda", "agenda-semana");
await shot(admin, "/agenda", "agenda-dia", async (p) => {
  await p.evaluate(() => {
    const days = [...document.querySelectorAll('button[title="Ver o dia por dentista"]')];
    days[1]?.click();
  });
  await new Promise((r) => setTimeout(r, 1200));
});
const patients = await admin.evaluate(async (api) => {
  const s = JSON.parse(localStorage.getItem("dentista-auth-v2")).state;
  const r = await fetch(`/api/patients?status=ACTIVE`, { headers: { Authorization: `Bearer ${s.token}`, "x-clinic-id": s.user.clinicId } });
  return r.json();
}, API);
const helena = patients.find((p) => p.name.startsWith("Helena")) ?? patients[0];
await shot(admin, `/pacientes/${helena.id}`, "ficha", async (p) => {
  await p.evaluate(() => window.scrollTo(0, 0));
});
await shot(admin, `/pacientes/${helena.id}`, "tratamentos", async (p) => clickText(p, "Tratamentos"));
await shot(admin, "/financeiro", "financeiro");
await admin.close();

const phone = await pageAs("paciente@email.com", { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await shot(phone, "/inicio", "app-paciente");
await phone.close();

await browser.close();
