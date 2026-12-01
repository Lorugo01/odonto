// Monta a apresentação: casa cada pedaço das cenas com o trecho da narração,
// põe as cenas de celular na moldura, queima a legenda e junta o áudio.
// Uso: node montar.mjs            -> promo/apresentacao/MeuOdonto-apresentacao.mp4
//      node montar.mjs --rapido   (prévia em qualidade menor)
import { execFileSync } from "child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join, resolve } from "path";
import { fileURLToPath } from "url";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../promo/apresentacao");
const TMP = join(ROOT, "tmp");
mkdirSync(TMP, { recursive: true });
const fast = process.argv.includes("--rapido");
const ff = (...args) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" });
const dur = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());

const FIM = 203.0; // narração termina em ~199,3 s; o cartão final segura um pouco mais.

/**
 * Lista de montagem: [arquivo, marcação inicial, marcação final, início na narração, fim na narração, fundo de celular?]
 * Tempos da narração vêm de palavras.json (ver roteiro.md).
 */
const EDL = [
  ["cartoes/abertura", "inicio", "fim", 0, 13.34],
  ["cenas/02-entrada", "inicio", "login", 13.34, 20.94],
  ["cenas/02-entrada", "login", "fim", 20.94, 24.96],
  ["cenas/03-painel", "inicio", "pedidos", 24.96, 31.5],
  ["cenas/03-painel", "pedidos", "fim", 31.5, 34.84],
  ["cenas/04-agenda", "inicio", "dia", 34.84, 38.44],
  ["cenas/04-agenda", "dia", "busca", 38.44, 42.26],
  ["cenas/04-agenda", "busca", "conflito", 42.26, 46.9],
  ["cenas/04-agenda", "conflito", "almoco", 46.9, 52.2],
  ["cenas/04-agenda", "almoco", "fim", 52.2, 56.62],
  ["cenas/05a-lembrete", "inicio", "fim", 56.62, 61.1],
  ["cenas/05b-confirmar", "inicio", "fim", 61.1, 65.94, "fundo-confirmar"],
  ["cenas/05c-whatsapp", "inicio", "fim", 65.94, 70.5],
  ["cenas/06-ficha", "inicio", "odonto", 70.5, 76.4],
  ["cenas/06-ficha", "odonto", "fim", 76.4, 86.8],
  ["cenas/07a-orcamento", "inicio", "fim", 86.8, 92.4],
  ["cenas/07b-aprovar", "inicio", "fim", 92.4, 95.2, "fundo-aprovar"],
  ["cenas/07c-tratamento", "inicio", "fim", 95.2, 98.4],
  ["cenas/08-documentos", "inicio", "modelo", 98.4, 105.15],
  ["cenas/08-documentos", "modelo", "previa", 105.15, 107.0],
  ["cenas/08-documentos", "previa", "emitir", 107.0, 111.6],
  ["cenas/08-documentos", "emitir", "codigo", 111.6, 113.2],
  ["cenas/08-documentos", "codigo", "fim", 113.2, 114.8],
  ["cenas/08v-verificar", "inicio", "fim", 114.8, 117.1, "fundo-verificar"],
  ["cenas/08a-anular", "inicio", "anulado", 117.1, 120.3],
  ["cenas/08a-anular", "anulado", "alerta", 120.3, 122.2],
  ["cenas/08a-anular", "alerta", "aviso", 122.2, 124.3],
  ["cenas/08a-anular", "aviso", "arquivos", 124.3, 126.5],
  ["cenas/08a-anular", "arquivos", "espaco", 126.5, 131.42],
  ["cenas/08a-anular", "espaco", "fim", 131.42, 135.3],
  ["cenas/09-financeiro", "inicio", "caixa", 135.3, 140.5],
  ["cenas/09-financeiro", "caixa", "fim", 140.5, 146.88],
  ["cenas/10-app", "inicio", "solicitar", 146.88, 152.3, "fundo-app"],
  ["cenas/10-app", "solicitar", "orcamentos", 152.3, 153.7, "fundo-app"],
  ["cenas/10-app", "orcamentos", "fim", 153.7, 158.62, "fundo-app"],
  ["cenas/11a-equipe", "inicio", "fim", 158.62, 160.98],
  ["cenas/11b-recepcao", "inicio", "fim", 160.98, 163.04],
  ["cenas/11c-auditoria", "inicio", "fim", 163.04, 171.4],
  ["cenas/13-clinicas", "inicio", "outra", 171.4, 175.8],
  ["cenas/13-clinicas", "outra", "fim", 175.8, 181.92],
  ["cenas/12-comecar", "inicio", "criou", 181.92, 186.44],
  ["cenas/12-comecar", "criou", "fim", 186.44, 194.72],
  ["cartoes/fechamento", "inicio", "fim", 194.72, FIM],
];

/** Velocidade aceita: abaixo disso congela o último quadro; acima, corta o fim. */
const MIN_SPEED = 0.7;
const MAX_SPEED = 2.4;

const crf = fast ? "28" : "18";
const preset = fast ? "veryfast" : "medium";

/**
 * Transição entre computador e celular: a tela desliza para o lado em vez de cortar seco.
 * O pedaço anterior ganha TRANS segundos a mais (o último quadro segura), que somem dentro
 * da transição; assim cada cena continua começando no tempo certo da narração.
 */
const TRANS = 0.6;
const transitionAt = (i) => {
  if (i <= 0 || i >= EDL.length) return null;
  const a = Boolean(EDL[i - 1][5]);
  const b = Boolean(EDL[i][5]);
  if (a !== b) return b ? "smoothleft" : "smoothright";
  // Troca de cena (outro arquivo): funde uma na outra. Mesma cena continuando: sem corte.
  return EDL[i - 1][0] !== EDL[i][0] ? "fade" : null;
};

const segFiles = [];
EDL.forEach(([file, m1, m2, start, end, phoneBg], i) => {
  const src = join(ROOT, `${file}.mp4`);
  const markers = Object.fromEntries(JSON.parse(readFileSync(join(ROOT, `${file}.json`), "utf8")));
  const vdur = dur(src);
  const a = Math.min(markers[m1], vdur);
  const b = Math.min(m2 === "fim" ? vdur : markers[m2], vdur);
  const speed = Math.min(MAX_SPEED, Math.max(MIN_SPEED, (b - a) / (end - start)));
  const target = end - start + (transitionAt(i + 1) ? TRANS : 0);
  const out = join(TMP, `seg-${String(i).padStart(2, "0")}.mp4`);
  segFiles.push(out);
  const timing = `setpts=(PTS-STARTPTS)/${speed.toFixed(4)},tpad=stop_mode=clone:stop_duration=${target.toFixed(3)},trim=duration=${target.toFixed(3)},fps=30`;
  if (phoneBg) {
    ff("-ss", a.toFixed(3), "-t", (b - a).toFixed(3), "-i", src,
      "-loop", "1", "-i", join(ROOT, `cartoes/${phoneBg}.png`),
      "-loop", "1", "-i", join(ROOT, "cartoes/mascara-celular.png"),
      "-filter_complex",
      `[0:v]${timing},scale=425:920:flags=lanczos,format=rgba[ph];[2:v]format=gray,scale=425:920[m];[ph][m]alphamerge[phm];` +
        `[1:v]scale=1920:1080,format=rgba[bg];[bg][phm]overlay=1164:74:shortest=1,trim=duration=${target.toFixed(3)},format=yuv420p[v]`,
      "-map", "[v]", "-r", "30", "-c:v", "libx264", "-preset", preset, "-crf", crf, out);
  } else {
    ff("-ss", a.toFixed(3), "-t", (b - a).toFixed(3), "-i", src,
      "-vf", `${timing},scale=1920:1080:flags=lanczos,format=yuv420p`,
      "-r", "30", "-c:v", "libx264", "-preset", preset, "-crf", crf, out);
  }
  const flag = speed >= MAX_SPEED || speed <= MIN_SPEED ? "  <- limite" : "";
  console.log(`${String(i).padStart(2)} ${file} ${m1}->${m2}: ${(b - a).toFixed(2)}s em ${target.toFixed(2)}s (x${speed.toFixed(2)})${flag}`);
});

// Legenda em blocos curtos, só durante as telas do sistema (os cartões já têm texto).
// O texto exibido vem do roteiro (pontuação e grafia certas); o tempo, da transcrição.
const words = JSON.parse(readFileSync(join(ROOT, "palavras.json"), "utf8"));
const roteiro = readFileSync(join(ROOT, "roteiro.md"), "utf8")
  .split("## Texto corrido")[1]
  .split("\n## ")[0]
  .replace(/Meu Odonto ponto com/g, "meuodonto.com")
  .split(/\s+/)
  .filter(Boolean);
const norm = (w) =>
  w.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const A = roteiro.map(norm);
const B = words.map((w) => norm(w[2]));
// Alinhamento (maior subsequência comum) entre as palavras do roteiro e as faladas.
const L = Array.from({ length: A.length + 1 }, () => new Int32Array(B.length + 1));
for (let i = A.length - 1; i >= 0; i--)
  for (let j = B.length - 1; j >= 0; j--)
    L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
const timeOf = new Array(A.length).fill(null);
for (let i = 0, j = 0; i < A.length && j < B.length; ) {
  if (A[i] === B[j]) { timeOf[i] = [words[j][0], words[j][1]]; i++; j++; }
  else if (L[i + 1][j] >= L[i][j + 1]) i++;
  else j++;
}
// Palavras do roteiro sem par (ex.: "meuodonto.com") herdam o tempo dos vizinhos.
for (let i = 0; i < A.length; i++) {
  if (timeOf[i]) continue;
  const prev = timeOf.slice(0, i).reverse().find(Boolean);
  const next = timeOf.slice(i + 1).find(Boolean);
  timeOf[i] = [prev ? prev[1] : next[0], next ? next[0] : prev[1] + 0.4];
}
const toks = roteiro.map((w, i) => [timeOf[i][0], timeOf[i][1], w]);
const CAP_FROM = 13.34;
const CAP_TO = 194.72;
const chunks = [];
let cur = [];
for (const t of toks) {
  if (t[0] < CAP_FROM || t[0] >= CAP_TO) continue;
  cur.push(t);
  const text = cur.map((x) => x[2]).join(" ");
  const sentence = /[.?!]$/.test(t[2]);
  const pause = /[,:]$/.test(t[2]);
  if (sentence || (pause && cur.length >= 3) || cur.length >= 8 || text.length > 46) {
    chunks.push(cur);
    cur = [];
  }
}
if (cur.length) chunks.push(cur);
const ts = (x) => {
  const h = Math.floor(x / 3600);
  const m = Math.floor((x % 3600) / 60);
  const s = (x % 60).toFixed(2).padStart(5, "0");
  return `${h}:${String(m).padStart(2, "0")}:${s}`;
};
const events = chunks.map((c, i) => {
  const start = c[0][0];
  const next = chunks[i + 1]?.[0][0] ?? CAP_TO;
  const end = Math.min(next, c[c.length - 1][1] + 0.35);
  const text = c.map((x) => x[2]).join(" ").replace(/\s+([.,?!])/g, "$1");
  return `Dialogue: 0,${ts(start)},${ts(end)},Legenda,,0,0,0,,${text}`;
});
const ass = `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Legenda,Segoe UI Semibold,46,&H00FFFFFF,&H00FFFFFF,&H5A0F172A,&H5A0F172A,0,0,0,0,100,100,0,0,3,18,0,2,200,200,46,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join("\n")}
`;
writeFileSync(join(ROOT, "legendas.ass"), ass, "utf8");

// Junta os pedaços, queima a legenda e põe a narração.
const graph = [];
segFiles.forEach((_, i) => graph.push(`[${i}:v]settb=AVTB,fps=30,setsar=1,format=yuv420p[s${i}]`));
let acc = "s0";
for (let i = 1; i < segFiles.length; i++) {
  const t = transitionAt(i);
  const next = `c${i}`;
  graph.push(
    t
      ? `[${acc}][s${i}]xfade=transition=${t}:duration=${TRANS}:offset=${EDL[i][3].toFixed(3)},settb=AVTB,fps=30[${next}]`
      : `[${acc}][s${i}]concat=n=2:v=1:a=0,settb=AVTB,fps=30[${next}]`,
  );
  acc = next;
}
ff(...segFiles.flatMap((f) => ["-i", f]), "-filter_complex", graph.join(";"), "-map", `[${acc}]`,
  "-r", "30", "-c:v", "libx264", "-preset", preset, "-crf", crf, join(TMP, "video.mp4"));
const out = join(ROOT, fast ? "MeuOdonto-apresentacao-previa.mp4" : "MeuOdonto-apresentacao.mp4");
const assPath = "legendas.ass";
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(TMP, "video.mp4"), "-i", join(ROOT, "narracao.mp3"),
  "-filter_complex", `[0:v]ass=${assPath},fade=t=in:st=0:d=0.4,fade=t=out:st=${(FIM - 0.8).toFixed(2)}:d=0.8,scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p[v];[1:a]apad,atrim=0:${FIM},afade=t=out:st=${(FIM - 0.8).toFixed(2)}:d=0.8[a]`,
  "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", preset, "-crf", fast ? "26" : "19", "-pix_fmt", "yuv420p", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
  "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", String(FIM), out], { cwd: ROOT, stdio: "inherit" });
console.log("pronto:", out, existsSync(out) ? `${dur(out).toFixed(1)} s` : "");

// Versão para o site (topo da página inicial): mais leve, começa a tocar enquanto baixa.
if (!fast) {
  const SITE = resolve(ROOT, "../../frontend/public/landing/videos");
  ff("-i", out, "-vf", "scale=1600:-2:flags=lanczos", "-c:v", "libx264", "-preset", "slow", "-crf", "27",
    "-pix_fmt", "yuv420p", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", join(SITE, "apresentacao.mp4"));
  // Pôster: o logo do cartão de abertura.
  ff("-ss", "11.5", "-i", out, "-frames:v", "1", "-vf", "scale=1600:-2", "-quality", "82", join(SITE, "apresentacao.webp"));
  console.log("site:", join(SITE, "apresentacao.mp4"), `${dur(join(SITE, "apresentacao.mp4")).toFixed(1)} s`);
}
