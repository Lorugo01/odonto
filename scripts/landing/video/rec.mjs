// Gravação de cenas do sistema para a apresentação: quadros direto do Chrome
// (CDP screencast em pixels reais), mouse humano, zoom suave na área citada.
import puppeteer from "puppeteer-core";
import { execFileSync } from "child_process";
import { linkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { Human } from "../human.mjs";
import { CURSOR_SCRIPT } from "../cursor.mjs";

export const APP = "http://localhost:5173";
export const API = "http://localhost:3000";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let browser;
export async function launch() {
  browser ??= await puppeteer.launch({
    executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: ["--lang=pt-BR", "--force-color-profile=srgb", "--hide-scrollbars", "--font-render-hinting=none"],
  });
  return browser;
}
export async function close() {
  await browser?.close();
  browser = undefined;
}

export async function apiLogin(email, senha = "senha123") {
  const r = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, senha }),
  });
  if (!r.ok) throw new Error(`login ${email}: ${r.status}`);
  return r.json();
}

export async function api(session, method, path, body) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.token}`,
      "x-clinic-id": session.user.clinicId,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

/** Desktop: layout de 1536×864 desenhado a 1,25x = 1920×1080 reais. */
export const DESKTOP = { width: 1536, height: 864, deviceScaleFactor: 1.25 };
/** Celular: 390×844 a 2x = 780×1688 reais. */
export const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: false };

/** Abre uma aba (logada ou não) com o cursor desenhado, na posição inicial dada. */
export async function open(viewport, { email, start } = {}) {
  const b = await launch();
  const page = await b.newPage();
  await page.emulateTimezone("America/Sao_Paulo");
  await page.setViewport(viewport);
  await page.evaluateOnNewDocument(CURSOR_SCRIPT);
  // Nada de abrir abas novas (WhatsApp, impressão) durante a gravação.
  await page.evaluateOnNewDocument(() => {
    window.open = () => ({ location: { href: "" }, close() {} });
  });
  const pos = start ?? [viewport.width * 0.78, viewport.height * 0.8];
  await page.goto(`${APP}/login`, { waitUntil: "networkidle0" });
  await page.evaluate(
    (s, p) => {
      localStorage.clear();
      if (s) localStorage.setItem("dentista-auth-v2", JSON.stringify({ state: { user: s.user, token: s.token, refreshToken: s.refreshToken }, version: 0 }));
      sessionStorage.setItem("__cur", JSON.stringify(p));
    },
    email ? await apiLogin(email) : null,
    pos,
  );
  const human = new Human(page, pos);
  human.pace = 0.8;
  await page.mouse.move(pos[0], pos[1]);
  return { page, human };
}

export async function go(page, path) {
  await page.goto(`${APP}${path}`, { waitUntil: "networkidle0" });
  await sleep(400);
}

/** Primeiro elemento visível cujo texto contém `text`. */
export async function byText(page, text, selector = "button, a") {
  const h = await page.evaluateHandle(
    (t, sel) =>
      [...document.querySelectorAll(sel)].find((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && e.textContent.replace(/\s+/g, " ").includes(t);
      }) ?? null,
    text,
    selector,
  );
  const el = h.asElement();
  if (!el) throw new Error(`não achei "${text}" (${selector})`);
  return el;
}

/** Aproxima a câmera de um elemento (zoom suave no app, o cursor fica fora do zoom). */
export async function focus(page, handle, scale = 1.6, ms = 750) {
  const box = await handle.boundingBox();
  await page.evaluate(
    (b, s, ms) => {
      const root = document.getElementById("root");
      // Com o app inteiro escalado, cabeçalho e menu "grudados" na tela ficariam
      // soltos no meio da imagem: no zoom eles voltam ao fluxo normal da página.
      if (!document.getElementById("__zoomcss")) {
        const st = document.createElement("style");
        st.id = "__zoomcss";
        st.textContent = "html.rec-zoom header, html.rec-zoom aside { position: relative !important; }";
        document.head.append(st);
      }
      document.documentElement.classList.add("rec-zoom");
      const vw = innerWidth;
      const vh = innerHeight;
      // Centro do elemento vai para o centro da tela, sem mostrar fora da página.
      let tx = vw / 2 - (b.x + b.width / 2) * s;
      let ty = vh / 2 - (b.y + b.height / 2) * s;
      tx = Math.min(0, Math.max(vw - vw * s, tx));
      ty = Math.min(0, Math.max(vh - vh * s, ty));
      root.style.transformOrigin = "0 0";
      root.style.transition = `transform ${ms}ms cubic-bezier(.45,0,.2,1)`;
      root.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    },
    box,
    scale,
    ms,
  );
  await sleep(ms + 60);
}

export async function unfocus(page, ms = 650) {
  await page.evaluate((ms) => {
    const root = document.getElementById("root");
    root.style.transition = `transform ${ms}ms cubic-bezier(.45,0,.2,1)`;
    root.style.transform = "none";
  }, ms);
  await sleep(ms + 60);
  await page.evaluate(() => document.documentElement.classList.remove("rec-zoom"));
}

/** Marcações de tempo dentro da gravação (usadas para casar com a narração). */
let markers = null;
let markT0 = 0;
export function mark(name) {
  if (markers) markers.push([name, +(Date.now() / 1000 - markT0).toFixed(3)]);
}

/**
 * Grava a aba enquanto `fn` roda. Os quadros chegam só quando a tela muda;
 * o tempo de cada um vem do relógio do Chrome, então pausas ficam do tamanho certo.
 */
export async function record(page, out, fn) {
  const dir = mkdtempSync(join(tmpdir(), "cena-"));
  const client = await page.createCDPSession();
  const frames = [];
  let n = 0;
  client.on("Page.screencastFrame", async (e) => {
    const file = join(dir, `${String(n++).padStart(6, "0")}.jpg`);
    writeFileSync(file, Buffer.from(e.data, "base64"));
    frames.push({ file, ts: e.metadata.timestamp, recv: Date.now() / 1000 });
    client.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => {});
  });
  // Força um quadro inicial mexendo 1px no cursor desenhado.
  await client.send("Page.startScreencast", { format: "jpeg", quality: 92, everyNthFrame: 1 });
  await page.evaluate(() => document.body.style.setProperty("--rec", "1"));
  const t0 = Date.now() / 1000;
  markers = [["inicio", 0]];
  markT0 = t0;
  await sleep(120);
  try {
    await fn();
  } finally {
    await sleep(300);
    const tEnd = Date.now() / 1000;
    markers.push(["fim", +(tEnd - t0).toFixed(3)]);
    writeFileSync(out.replace(/\.mp4$/, ".json"), JSON.stringify(markers));
    markers = null;
    await client.send("Page.stopScreencast");
    await sleep(200);
    await client.detach();
    if (!frames.length) throw new Error("nenhum quadro gravado");
    // Lista do concat com a duração de cada quadro.
    // O relógio dos quadros (Chrome) é convertido para o relógio das marcações (Date.now):
    // o atraso de entrega mínimo é a melhor estimativa da diferença entre os dois. O
    // primeiro quadro de uma tela parada vem com a hora da última pintura, então nada
    // começa antes do início da gravação.
    const offset = Math.min(...frames.map((f) => f.recv - f.ts));
    const total = tEnd - t0;
    const pos = frames.map((f, i) => (i === 0 ? 0 : Math.min(total, Math.max(0, f.ts + offset - t0))));
    // Reamostra para 30 fps exatos: cada quadro de saída usa o último quadro capturado
    // até aquele instante (o leitor de imagens do ffmpeg não aceita durações < 1/25 s).
    const seqDir = join(dir, "seq");
    mkdirSync(seqDir);
    const count = Math.max(1, Math.round(total * 30));
    let j = 0;
    for (let k = 0; k < count; k++) {
      const t = k / 30;
      while (j + 1 < frames.length && pos[j + 1] <= t) j++;
      linkSync(frames[j].file, join(seqDir, `${String(k).padStart(6, "0")}.jpg`));
    }
    execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", "30", "-i", join(seqDir, "%06d.jpg"), "-vf", "format=yuv420p",
      "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", "30", out], { stdio: "inherit" });
    rmSync(dir, { recursive: true, force: true });
  }
  const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString());
  console.log(`gravada ${out} (${dur.toFixed(1)} s)`);
  return dur;
}

export { mkdirSync };
