// Grava o MeuOdonto em uso (cursor visível) para os vídeos em loop da landing.
// Uso: node record.mjs <pasta-saida> [fluxo...]
import puppeteer from "puppeteer-core";
import { mkdirSync } from "fs";

const OUT = process.argv[2];
const ONLY = process.argv.slice(3);
const APP = "http://localhost:5173";
const API = "http://localhost:3000";
mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--lang=pt-BR", "--force-color-profile=srgb", "--hide-scrollbars"],
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Cursor desenhado na página (o headless não mostra o do sistema). */
const CURSOR = `
(() => {
  if (window.__cursor) return;
  window.__cursor = true;
  const add = () => {
    const c = document.createElement('div');
    c.id = '__cursor';
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.6L9.6 20z" fill="#0f172a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, {position:'fixed',left:'0',top:'0',zIndex:2147483647,pointerEvents:'none',transform:'translate(-4px,-2px)',transition:'transform 80ms',filter:'drop-shadow(0 2px 3px rgba(0,0,0,.35))'});
    const ring = document.createElement('div');
    Object.assign(ring.style, {position:'fixed',width:'34px',height:'34px',marginLeft:'-17px',marginTop:'-17px',borderRadius:'999px',background:'rgba(13,148,136,.35)',pointerEvents:'none',zIndex:2147483646,opacity:'0',transform:'scale(.3)',transition:'transform 260ms ease-out, opacity 300ms'});
    document.body.append(ring, c);
    const pos = JSON.parse(sessionStorage.getItem('__cur') || '[720,450]');
    c.style.left = pos[0] + 'px'; c.style.top = pos[1] + 'px';
    addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; sessionStorage.setItem('__cur', JSON.stringify([e.clientX, e.clientY])); }, true);
    addEventListener('mousedown', (e) => {
      ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px';
      ring.style.transition = 'none'; ring.style.opacity = '1'; ring.style.transform = 'scale(.3)';
      requestAnimationFrame(() => { ring.style.transition = 'transform 260ms ease-out, opacity 300ms'; ring.style.transform = 'scale(1.3)'; ring.style.opacity = '0'; });
      c.style.transform = 'translate(-4px,-2px) scale(.85)';
    }, true);
    addEventListener('mouseup', () => { c.style.transform = 'translate(-4px,-2px)'; }, true);
  };
  if (document.body) add(); else addEventListener('DOMContentLoaded', add);
})();`;

async function newPage(viewport, email) {
  const page = await browser.newPage();
  await page.emulateTimezone("America/Sao_Paulo");
  await page.setViewport(viewport);
  await page.evaluateOnNewDocument(CURSOR);
  page.__pos = [viewport.width / 2, viewport.height / 2];
  if (email) {
    const r = await fetch(`${API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, senha: "senha123" }),
    });
    const d = await r.json();
    await page.goto(`${APP}/login`, { waitUntil: "networkidle0" });
    await page.evaluate((s) => {
      localStorage.setItem("dentista-auth-v2", JSON.stringify({ state: { user: s.user, token: s.token, refreshToken: s.refreshToken }, version: 0 }));
    }, d);
  }
  return page;
}

async function moveTo(page, handle, { offsetY = 0 } = {}) {
  await handle.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await sleep(150);
  const box = await handle.boundingBox();
  if (!box) throw new Error("elemento sem caixa");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2 + offsetY;
  await page.mouse.move(x, y, { steps: 28 });
  page.__pos = [x, y];
  await sleep(250);
}

async function click(page, handle) {
  await moveTo(page, handle);
  await page.mouse.down();
  await sleep(90);
  await page.mouse.up();
  await sleep(500);
}

/** Primeiro elemento visível (da lista de seletores) cujo texto contém `text`. */
async function byText(page, text, selector = "button, a, label, [role=button]", nth = 0) {
  const h = await page.evaluateHandle(
    (t, sel, n) => {
      const all = [...document.querySelectorAll(sel)].filter((e) => {
        const r = e.getBoundingClientRect();
        return e.textContent && e.textContent.replace(/\s+/g, " ").includes(t) && r.width > 0 && r.height > 0;
      });
      return all[n] ?? null;
    },
    text,
    selector,
    nth,
  );
  const el = h.asElement();
  if (!el) throw new Error(`não achei "${text}"`);
  return el;
}

async function type(page, handle, text, delay = 55) {
  await click(page, handle);
  await page.keyboard.type(text, { delay });
  await sleep(250);
}

async function record(page, name, fn) {
  if (ONLY.length && !ONLY.includes(name)) return;
  const recorder = await page.screencast({ path: `${OUT}/${name}.webm` });
  try {
    await fn();
    await sleep(1600);
  } finally {
    await recorder.stop();
  }
  console.log("gravado", name);
}

const desktop = { width: 1440, height: 900, deviceScaleFactor: 1 };

// 1) Agenda: dia por dentista, encaixe com um clique
{
  const page = await newPage(desktop, "recepcao@sorriso.com");
  await page.goto(`${APP}/agenda`, { waitUntil: "networkidle0" });
  await sleep(600);
  await record(page, "agenda", async () => {
    await sleep(900);
    const day = (await page.$$('button[title="Ver o dia por dentista"]'))[1];
    await click(page, day);
    await sleep(1300);
    // Horário vago: o botão "+" aparece ao passar o mouse na célula.
    const cells = await page.$$('button[title="Marcar neste horário"]');
    const target = cells[Math.min(5, cells.length - 1)];
    const cell = await target.evaluateHandle((b) => b.parentElement);
    await moveTo(page, cell);
    await sleep(500);
    await click(page, target);
    await sleep(1100);
    const search = await page.$('input[placeholder^="Buscar por nome"]');
    await type(page, search, "Lucas");
    const select = await page.$('select[aria-label="Paciente"]');
    await moveTo(page, select);
    const id = await select.evaluate((s) => [...s.options].find((o) => o.textContent.includes("Lucas"))?.value);
    await page.select('select[aria-label="Paciente"]', id);
    await sleep(900);
    const save = await byText(page, "Agendar", "button");
    await click(page, save);
    await sleep(2200);
  });
  await page.close();
}

// 2) Financeiro: cobrança parcelada na ficha e caixa do dia
{
  const page = await newPage(desktop, "recepcao@sorriso.com");
  const pid = await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem("dentista-auth-v2")).state;
    const r = await fetch("/api/patients?status=ACTIVE", { headers: { Authorization: `Bearer ${s.token}`, "x-clinic-id": s.user.clinicId } });
    return (await r.json()).find((p) => p.name.startsWith("Camila"))?.id;
  });
  await page.goto(`${APP}/pacientes/${pid}`, { waitUntil: "networkidle0" });
  await sleep(600);
  await record(page, "financeiro", async () => {
    await sleep(800);
    await click(page, await byText(page, "Financeiro", "nav button"));
    await sleep(1000);
    await click(page, await byText(page, "Nova cobrança", "button"));
    await sleep(800);
    const desc = await page.$('input[placeholder="Ex.: Consulta de avaliação"]');
    await type(page, desc, "Implante dentário");
    const value = await page.$('input[placeholder="0,00"]');
    await type(page, value, "2400,00");
    const selects = await page.$$("div[role=dialog] select");
    const parcelas = selects[selects.length - 2];
    await moveTo(page, parcelas);
    await parcelas.select("4");
    await sleep(1000);
    await click(page, await byText(page, "Lançar", "div[role=dialog] button"));
    await sleep(1800);
    await click(page, await byText(page, "Financeiro", "aside a"));
    await sleep(2200);
  });
  await page.close();
}

// 3) Cadastro com teste grátis
{
  const page = await newPage(desktop);
  await page.goto(`${APP}/comecar`, { waitUntil: "networkidle0" });
  await sleep(600);
  await record(page, "cadastro", async () => {
    await sleep(700);
    const inputs = await page.$$("form input");
    await type(page, inputs[0], "Clínica Sorriso Vivo", 40);
    await type(page, inputs[1], "Dra. Renata Alves", 40);
    await type(page, inputs[2], `renata.${Date.now() % 100000}@exemplo.test`, 25);
    await type(page, inputs[3], "11988887777", 40);
    await type(page, inputs[4], "senha-demo-123", 30);
    await click(page, await byText(page, "Li e aceito", "label"));
    await click(page, await byText(page, "Começar teste grátis", "button"));
    await sleep(2400);
    await click(page, await byText(page, "Escolher plano", "a"));
    await sleep(2400);
  });
  await page.close();
}

// 4) App do paciente: pedir consulta pelo celular
{
  const page = await newPage({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: false }, "paciente@email.com");
  await page.goto(`${APP}/agendar`, { waitUntil: "networkidle0" });
  await sleep(800);
  await record(page, "app-paciente", async () => {
    await sleep(700);
    await click(page, await byText(page, "Dr. Carlos", "button"));
    await sleep(800);
    await click(page, await byText(page, "Limpeza", "button"));
    await sleep(800);
    const dayButtons = await page.$$("main .overflow-x-auto button:not([disabled])");
    await click(page, dayButtons[Math.min(3, dayButtons.length - 1)]);
    await sleep(1200);
    const free = await page.$$("main button.tabular-nums:not([disabled]), main button:not([disabled]) > span.tabular-nums");
    const slot = free.length ? free[Math.min(2, free.length - 1)] : null;
    if (slot) await click(page, slot);
    await sleep(900);
    await click(page, await byText(page, "Solicitar", "div[role=dialog] button"));
    await sleep(2200);
  });
  await page.close();
}

await browser.close();
