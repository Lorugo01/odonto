// Cartões da apresentação: abertura (dores riscadas + logo), fechamento e o fundo
// das cenas de celular. Saída em promo/apresentacao/cartoes/.
import { execFileSync } from "child_process";
import { mkdirSync } from "fs";
import { join, resolve } from "path";
import { fileURLToPath } from "url";
import { close, launch, record, sleep } from "./rec.mjs";

const OUT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../promo/apresentacao/cartoes");
mkdirSync(OUT, { recursive: true });

const FONT = `<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet">`;
const TOOTH = `<svg viewBox="0 0 64 64" width="100%" height="100%"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14b8a6"/><stop offset="1" stop-color="#0f766e"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#g)"/><path d="M20 15c-5.5 0-9 4.3-9 10.5 0 8.5 4.3 12.6 6.4 21 1.2 4.6 6.6 4.5 7.6 0l2-8.4c.6-2.3 3.4-2.3 4 0l2 8.4c1 4.5 6.4 4.6 7.6 0 2.1-8.4 6.4-12.5 6.4-21C49 19.3 45.5 15 40 15c-4.2 0-6 2.2-8 2.2S26.2 15 20 15z" fill="#fff"/></svg>`;
const ICONS = {
  caderno: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5z"/><path d="M8 6h8M8 10h8"/>',
  papel: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  chat: '<path d="M21 11.5a8.4 8.4 0 0 1-12.6 7.3L3 21l2.2-5.3A8.4 8.4 0 1 1 21 11.5z"/>',
  planilha: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;

const BASE_CSS = `
  *{box-sizing:border-box;margin:0}
  html,body{width:1920px;height:1080px;overflow:hidden;font-family:"Plus Jakarta Sans",system-ui,sans-serif;color:#0f172a}
`;

// Tempos das palavras na narração (palavras.json).
const ABERTURA = `<!doctype html><html><head><meta charset="utf-8">${FONT}<style>${BASE_CSS}
  body{background:radial-gradient(1200px 600px at 50% -10%,rgba(20,184,166,.18),transparent 70%),#f4f6fa}
  .dots{position:absolute;inset:0;background-image:radial-gradient(rgba(15,23,42,.07) 1.5px,transparent 1.5px);background-size:28px 28px;-webkit-mask-image:radial-gradient(ellipse at center,#000,transparent 75%)}
  .list{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;gap:26px;width:1100px;transition:opacity .6s,transform .7s cubic-bezier(.45,0,.2,1)}
  .item{position:relative;display:flex;align-items:center;gap:30px;background:#fff;border:1px solid #e4e8ef;border-radius:28px;padding:30px 40px;box-shadow:0 20px 40px -24px rgba(15,23,42,.25);opacity:0;transform:translateY(30px);transition:opacity .45s,transform .55s cubic-bezier(.2,.8,.2,1),filter .4s}
  .item.on{opacity:1;transform:none}
  .item .ic{width:76px;height:76px;border-radius:20px;background:#fee2e2;color:#dc2626;display:grid;place-items:center;flex:none}
  .item .ic svg{width:40px;height:40px}
  .item .t{font-size:46px;font-weight:700;letter-spacing:-.02em}
  .item .strike{position:absolute;left:150px;right:40px;top:50%;height:6px;border-radius:6px;background:#dc2626;transform:scaleX(0);transform-origin:left;transition:transform .45s ease-out}
  .item.off{filter:grayscale(1);opacity:.55}
  .item.off .strike{transform:scaleX(1)}
  .brand{position:absolute;left:50%;top:50%;transform:translate(-50%,-40%) scale(.92);opacity:0;text-align:center;transition:opacity .6s,transform .7s cubic-bezier(.2,.8,.2,1)}
  .brand.on{opacity:1;transform:translate(-50%,-50%) scale(1)}
  .logo{display:flex;align-items:center;gap:28px;justify-content:center}
  .logo .m{width:150px;height:150px}
  .logo .n{font-size:132px;font-weight:800;letter-spacing:-.04em}
  .logo .n b{color:#0d9488}
  .tag{margin-top:26px;font-size:42px;color:#64748b;font-weight:600}
</style></head><body><div class="dots"></div>
<div class="list" id="list">
  <div class="item" id="i0"><span class="ic">${icon("caderno")}</span><span class="t">Agenda no caderno</span><span class="strike"></span></div>
  <div class="item" id="i1"><span class="ic">${icon("papel")}</span><span class="t">Ficha em papel</span><span class="strike"></span></div>
  <div class="item" id="i2"><span class="ic">${icon("chat")}</span><span class="t">Confirmação, um por um, no WhatsApp</span><span class="strike"></span></div>
  <div class="item" id="i3"><span class="ic">${icon("planilha")}</span><span class="t">Planilha para fechar o caixa</span><span class="strike"></span></div>
</div>
<div class="brand" id="brand"><div class="logo"><span class="m">${TOOTH}</span><span class="n">Meu<b>Odonto</b></span></div><p class="tag">Sistema para clínicas odontológicas</p></div>
<script>
  const at = (s, fn) => setTimeout(fn, s * 1000);
  window.play = () => {
    at(0.05, () => i0.classList.add('on'));
    at(1.34, () => i1.classList.add('on'));
    at(3.14, () => i2.classList.add('on'));
    at(6.42, () => i3.classList.add('on'));
    [9.7, 10.05, 10.4, 10.75].forEach((t, i) => at(t, () => document.getElementById('i' + i).classList.add('off')));
    at(11.6, () => { list.style.opacity = 0; list.style.transform = 'translate(-50%,-50%) scale(.94)'; });
    at(11.82, () => brand.classList.add('on'));
  };
</script></body></html>`;

const FECHAMENTO = `<!doctype html><html><head><meta charset="utf-8">${FONT}<style>${BASE_CSS}
  body{background:linear-gradient(135deg,#0d9488,#0f766e 55%,#064e3b);color:#fff}
  .dots{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.12) 1.5px,transparent 1.5px);background-size:28px 28px;-webkit-mask-image:radial-gradient(ellipse at center,#000,transparent 70%)}
  .wrap{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
  .el{opacity:0;transform:translateY(24px);transition:opacity .6s,transform .7s cubic-bezier(.2,.8,.2,1)}
  .el.on{opacity:1;transform:none}
  .logo{display:flex;align-items:center;gap:26px}
  .logo .m{width:120px;height:120px;filter:drop-shadow(0 12px 24px rgba(0,0,0,.25))}
  .logo .n{font-size:104px;font-weight:800;letter-spacing:-.04em}
  .logo .n b{color:#99f6e4}
  h2{margin-top:44px;font-size:60px;font-weight:800;letter-spacing:-.02em}
  .url{margin-top:38px;display:inline-block;background:#fff;color:#0f766e;font-size:72px;font-weight:800;letter-spacing:-.02em;padding:22px 56px;border-radius:999px;box-shadow:0 30px 60px -20px rgba(0,0,0,.45)}
  .url.on{animation:pulse 1.6s ease-in-out .7s 2}
  @keyframes pulse{50%{transform:scale(1.05)}}
  .sub{margin-top:34px;font-size:38px;color:rgba(255,255,255,.85);font-weight:600}
</style></head><body><div class="dots"></div><div class="wrap">
  <div class="logo el" id="a"><span class="m">${TOOTH}</span><span class="n">Meu<b>Odonto</b></span></div>
  <h2 class="el" id="b">Teste grátis por 14 dias</h2>
  <div class="url el" id="c">meuodonto.com</div>
  <p class="sub el" id="d">Sem cartão de crédito · Pronto em 2 minutos</p>
</div><script>
  const at = (s, fn) => setTimeout(fn, s * 1000);
  window.play = () => {
    at(0.05, () => a.classList.add('on'));
    at(0.6, () => b.classList.add('on'));
    at(1.68, () => c.classList.add('on'));
    at(2.6, () => d.classList.add('on'));
  };
</script></body></html>`;

const PHONE_BG = (eyebrow, title, text) => `<!doctype html><html><head><meta charset="utf-8">${FONT}<style>${BASE_CSS}
  body{background:radial-gradient(900px 700px at 78% 50%,rgba(20,184,166,.22),transparent 70%),#f4f6fa}
  .dots{position:absolute;inset:0;background-image:radial-gradient(rgba(15,23,42,.07) 1.5px,transparent 1.5px);background-size:28px 28px;-webkit-mask-image:radial-gradient(ellipse at 30% 50%,#000,transparent 70%)}
  .txt{position:absolute;left:170px;top:50%;transform:translateY(-50%);width:820px}
  .eye{display:inline-flex;align-items:center;gap:12px;font-size:26px;font-weight:800;letter-spacing:.14em;color:#0d9488;text-transform:uppercase}
  .eye i{width:44px;height:44px}
  h1{margin-top:22px;font-size:78px;line-height:1.05;font-weight:800;letter-spacing:-.03em}
  p{margin-top:26px;font-size:36px;line-height:1.4;color:#64748b;font-weight:500}
  .bezel{position:absolute;left:1150px;top:60px;width:453px;height:948px;border-radius:58px;background:#0f172a;box-shadow:0 50px 90px -30px rgba(15,23,42,.55),inset 0 0 0 2px #334155}
  .notch{position:absolute;left:50%;top:10px;width:120px;height:26px;transform:translateX(-50%);border-radius:20px;background:#0f172a;z-index:2}
</style></head><body><div class="dots"></div>
<div class="txt"><span class="eye"><i>${TOOTH}</i>${eyebrow}</span><h1>${title}</h1><p>${text}</p></div>
<div class="bezel"></div></body></html>`;

const PHONES = {
  "fundo-confirmar": ["No celular do paciente", "Confirma ou desmarca pelo link", "O lembrete chega um dia antes. A agenda da clínica se atualiza sozinha."],
  "fundo-aprovar": ["No celular do paciente", "Aprova o orçamento por lá", "Aprovado, o orçamento vira tratamento na ficha do dentista."],
  "fundo-app": ["App do paciente", "Pede consulta no horário livre", "Escolhe o dentista e o tratamento. Também aprova orçamentos e baixa receitas e exames."],
  "fundo-verificar": ["No celular da farmácia", "Confere se o documento é verdadeiro", "O código impresso na folha mostra quem emitiu, quando, e se o documento ainda vale."],
};

const b = await launch();
const only = process.argv.slice(2);
const want = (k) => !only.length || only.includes(k);

async function page() {
  const p = await b.newPage();
  await p.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  return p;
}

if (want("abertura")) {
  const p = await page();
  await p.setContent(ABERTURA, { waitUntil: "networkidle0" });
  await p.evaluate(() => document.fonts.ready);
  await record(p, join(OUT, "abertura.mp4"), async () => {
    await p.evaluate(() => window.play());
    await sleep(13600);
  });
  await p.close();
}
if (want("fechamento")) {
  const p = await page();
  await p.setContent(FECHAMENTO, { waitUntil: "networkidle0" });
  await p.evaluate(() => document.fonts.ready);
  await record(p, join(OUT, "fechamento.mp4"), async () => {
    await p.evaluate(() => window.play());
    await sleep(8800);
  });
  await p.close();
}
for (const [name, [eye, title, text]] of Object.entries(PHONES)) {
  if (!want(name)) continue;
  const p = await page();
  await p.setContent(PHONE_BG(eye, title, text), { waitUntil: "networkidle0" });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(OUT, `${name}.png`) });
  await p.close();
  console.log("ok", name);
}
await close();

// Máscara de cantos arredondados da tela do celular (425×920).
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=black:s=425x920,format=gray",
  "-vf", "geq=lum='if(gt(abs(X-212)\\,212-44)*gt(abs(Y-460)\\,460-44)\\,if(lte(hypot(abs(X-212)-(212-44)\\,abs(Y-460)-(460-44))\\,44)\\,255\\,0)\\,255)'",
  "-frames:v", "1", join(OUT, "mascara-celular.png")]);
console.log("ok mascara");
