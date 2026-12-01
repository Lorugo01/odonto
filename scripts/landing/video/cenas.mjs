// Grava as cenas da apresentação do MeuOdonto (promo/apresentacao/cenas/*.mp4).
// Cada cena grava também um .json com marcações de tempo, que a montagem casa com
// as palavras da narração (montar.mjs).
// Uso: node cenas.mjs [id...]   (sem id = todas). Precisa do app em localhost (npm run dev).
import { mkdirSync } from "fs";
import { join, resolve } from "path";
import { fileURLToPath } from "url";
import { DESKTOP, PHONE, api, apiLogin, close, focus, go, mark, open, record, sleep, unfocus } from "./rec.mjs";

const OUT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../promo/apresentacao/cenas");
mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
const out = (id) => join(OUT, `${id}.mp4`);

/** Elemento visível com o menor texto que contém `text` (o "mais específico"). */
async function el(page, text, selector = "*") {
  const h = await page.evaluateHandle(
    (t, sel) => {
      const all = [...document.querySelectorAll(sel)].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (e.textContent ?? "").replace(/\s+/g, " ").includes(t);
      });
      all.sort((a, b) => a.textContent.length - b.textContent.length);
      return all[0] ?? null;
    },
    text,
    selector,
  );
  const e = h.asElement();
  if (!e) throw new Error(`não achei "${text}" (${selector})`);
  return e;
}
const btn = (page, text, scope = "") => el(page, text, `${scope} button, ${scope} a`.trim());
const card = async (page, text) => (await el(page, text)).evaluateHandle((e) => e.closest(".rounded-2xl") ?? e);

async function selectOption(human, select, match) {
  await human.click(select);
  const value = await select.evaluate((s, m) => [...s.options].find((o) => o.textContent.includes(m))?.value, match);
  if (value == null) throw new Error(`opção ${match}`);
  await select.select(value);
  await human.think(250);
}

async function wheel(page, dy, steps = 8) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel({ deltaY: dy / steps });
    await sleep(60);
  }
}

const sessions = {};
async function s(email) {
  sessions[email] ??= await apiLogin(email);
  return sessions[email];
}
async function patientId(name) {
  const list = await api(await s("recepcao@sorriso.com"), "GET", "/patients?status=ACTIVE");
  const p = list.find((x) => x.name.startsWith(name));
  if (!p) throw new Error(`paciente ${name}`);
  return p.id;
}

/**
 * Botão "+" de um horário vago na coluna do Dr. Carlos (a da direita), numa célula
 * já visível na tela. O botão só aparece com o mouse em cima; a célula está sempre lá.
 */
async function freeSlot(page, nth) {
  const h = await page.evaluateHandle((n) => {
    const vh = innerHeight;
    const all = [...document.querySelectorAll('button[title="Marcar neste horário"]')]
      .map((b) => ({ b, r: b.parentElement.getBoundingClientRect() }))
      .filter(({ r }) => r.left > innerWidth * 0.55);
    // De preferência um horário já na tela; senão, o primeiro da coluna (o mouse rola até ele).
    const visible = all.filter(({ r }) => r.top > 280 && r.bottom < vh - 40);
    const pool = visible.length > n ? visible : all;
    return (pool[n] ?? pool[pool.length - 1])?.b ?? null;
  }, nth);
  const b = h.asElement();
  if (!b) throw new Error("sem horário vago visível na coluna do Dr. Carlos");
  return b;
}

/** Abre a terça-feira da semana no modo "dia por dentista". */
async function openTuesday(page, human) {
  const days = await page.$$('button[title="Ver o dia por dentista"]');
  const idx = await Promise.all(days.map((d) => d.evaluate((b) => b.textContent.toLowerCase())));
  const tue = days[idx.findIndex((t) => t.startsWith("ter"))] ?? days[2];
  await human.click(tue);
  await human.think(600);
}

let lastVerifyCode = null;
const cardOf = async (page, name) => (await el(page, name, "a")).evaluateHandle((a) => a.closest(".group\\/card"));

const scenes = {
  async "02-entrada"() {
    const { page, human } = await open(DESKTOP, { start: [1150, 700] });
    await go(page, "/");
    await record(page, out("02-entrada"), async () => {
      await human.think(900);
      await human.moveTo(760, 520);
      await wheel(page, 520, 10);
      await human.think(900);
      await wheel(page, -520, 8);
      await human.click(await btn(page, "Entrar", "header"));
      mark("login");
      human.pace = 0.4;
      await human.type(await page.$('input[type="email"]'), "recepcao@sorriso.com");
      await human.type(await page.$('input[type="password"]'), "senha123");
      human.pace = 0.8;
      await human.click(await btn(page, "Entrar", "form"));
      await human.think(1300);
    });
    await page.close();
  },

  async "03-painel"() {
    const { page, human } = await open(DESKTOP, { email: "admin@sorriso.com", start: [1250, 160] });
    await go(page, "/dashboard");
    await record(page, out("03-painel"), async () => {
      await human.think(150);
      const today = await card(page, "Consultas hoje");
      await focus(page, await today.evaluateHandle((c) => c.parentElement), 1.22);
      mark("hoje");
      await human.point(today, 700);
      mark("ocupacao");
      await human.point(await card(page, "Ocupação hoje"), 900);
      mark("pedidos");
      await human.point(await card(page, "Solicitações pendentes"), 900);
      await unfocus(page);
      mark("aprovado");
      await human.point(await card(page, "Aprovado a realizar"), 1300);
    });
    await page.close();
  },

  async "04-agenda"() {
    const { page, human } = await open(DESKTOP, { email: "recepcao@sorriso.com", start: [1300, 300] });
    await go(page, "/agenda");
    await record(page, out("04-agenda"), async () => {
      await human.think(150);
      const week = await page.$$('button[title="Ver o dia por dentista"]');
      await human.point(week[3], 450);
      await openTuesday(page, human);
      mark("dia");
      await human.point(await el(page, "Dr. Carlos Mendes", "p"), 300);
      const target = await freeSlot(page, 0);
      await human.hover(await target.evaluateHandle((b) => b.parentElement));
      await human.click(target);
      mark("slot");
      human.pace = 0.35;
      await human.type(await page.$('input[placeholder^="Buscar por nome"]'), "Bea");
      mark("busca");
      human.pace = 0.65;
      await selectOption(human, await page.$('select[aria-label="Paciente"]'), "Beatriz");
      await human.click(await btn(page, "Agendar", "[role=dialog]"));
      await human.think(500);
      await page.waitForNetworkIdle({ idleTime: 250, timeout: 5000 }).catch(() => {});
      // Outro horário vago do Dr. Carlos, com o encaixe em cima da consulta das 8h.
      const target2 = await freeSlot(page, 1);
      await human.hover(await target2.evaluateHandle((b) => b.parentElement));
      await human.click(target2);
      mark("conflito");
      human.pace = 0.5;
      await selectOption(human, await page.$('select[aria-label="Paciente"]'), "Rafael");
      await human.type(await page.$('[role=dialog] input[type="time"]'), "0800");
      human.pace = 0.65;
      await human.click(await btn(page, "Agendar", "[role=dialog]"));
      await human.think(900);
      await human.click(await btn(page, "Voltar", "[role=dialog]"));
      mark("almoco");
      const lunch = await el(page, "Almoço", "button");
      await focus(page, lunch, 1.6);
      await human.point(lunch, 1300);
      await unfocus(page);
    });
    await page.close();
  },

  async "05a-lembrete"() {
    const { page, human } = await open(DESKTOP, { email: "recepcao@sorriso.com", start: [1100, 400] });
    await go(page, "/agenda");
    await record(page, out("05a-lembrete"), async () => {
      await openTuesday(page, human);
      const c = await cardOf(page, "Beatriz Campos");
      await focus(page, c, 1.7);
      await human.hover(await c.$('button[title^="Enviar lembrete por e-mail"]'));
      await human.think(800);
      await unfocus(page);
    });
    await page.close();
  },

  async "05b-confirmar"() {
    // Link real do lembrete da consulta da Beatriz.
    const rec = await s("recepcao@sorriso.com");
    const from = new Date();
    const to = new Date(Date.now() + 9 * 86400000);
    const appts = await api(rec, "GET", `/appointments?from=${from.toISOString()}&to=${to.toISOString()}`);
    const a = appts.filter((x) => x.patient?.name.startsWith("Beatriz") && x.status === "SCHEDULED").at(-1);
    if (!a) throw new Error("consulta da Beatriz não encontrada (grave 04-agenda antes)");
    const r = await api(rec, "POST", `/appointments/${a.id}/remind`, { channel: "whatsapp" });
    const token = decodeURIComponent(r.url).match(/token=([a-f0-9]{48})/)[1];
    const { page, human } = await open(PHONE, { start: [300, 700] });
    await go(page, `/confirmar?token=${token}`);
    await record(page, out("05b-confirmar"), async () => {
      await human.think(1200);
      await human.click(await btn(page, "Confirmar presença"));
      mark("confirmou");
      await human.think(1800);
    });
    await page.close();
  },

  async "05c-whatsapp"() {
    const { page, human } = await open(DESKTOP, { email: "recepcao@sorriso.com", start: [1100, 300] });
    await go(page, "/agenda");
    await record(page, out("05c-whatsapp"), async () => {
      await openTuesday(page, human);
      await human.point(await cardOf(page, "Beatriz Campos"), 400);
      const wa = await page.$$('button[title^="Lembrete pelo WhatsApp"]');
      await human.click(wa[1] ?? wa[0]);
      await human.think(500);
    });
    await page.close();
  },

  async "06-ficha"() {
    const helena = await patientId("Helena");
    const { page, human } = await open(DESKTOP, { email: "dentista@sorriso.com", start: [1200, 250] });
    await go(page, `/pacientes/${helena}`);
    await record(page, out("06-ficha"), async () => {
      await human.think(300);
      mark("alerta");
      const alert = await (await el(page, "Atenção:", "span")).evaluateHandle((x) => x.parentElement);
      await focus(page, alert, 1.55);
      await human.point(alert, 1500);
      await unfocus(page);
      mark("odonto");
      const odonto = await card(page, "Odontograma");
      await human.scrollIntoView(odonto, { margin: 40 });
      await human.point(odonto, 1200);
      mark("evolucao");
      await wheel(page, -3000, 5);
      await human.click(await btn(page, "Evolução", "main nav"));
      await human.think(500);
      const notes = await page.$$("main .rounded-2xl");
      await human.point(notes[2] ?? notes[notes.length - 1], 1500);
    });
    await page.close();
  },

  async "07a-orcamento"() {
    const joao = await patientId("João");
    const { page, human } = await open(DESKTOP, { email: "dentista@sorriso.com", start: [1200, 250] });
    await go(page, `/pacientes/${joao}`);
    await record(page, out("07a-orcamento"), async () => {
      human.pace = 0.5;
      await human.click(await btn(page, "Tratamentos", "main nav"));
      await human.click(await btn(page, "Novo orçamento"));
      const selects = await (await page.$("form")).$$("select");
      await selectOption(human, selects[1], "Restaura");
      await selectOption(human, selects[2], "26");
      await human.click(await btn(page, "Incluir", "form"));
      await human.click(await btn(page, "Enviar orçamento"));
      await human.think(400);
    });
    await page.close();
  },

  async "07b-aprovar"() {
    const { page, human } = await open(PHONE, { email: "paciente@email.com", start: [300, 700] });
    await go(page, "/meus-orcamentos");
    await record(page, out("07b-aprovar"), async () => {
      await human.think(200);
      const buttons = await page.$$("main button");
      for (const b of buttons) {
        if ((await b.evaluate((x) => x.textContent)).includes("Aguardando")) {
          await human.click(b);
          break;
        }
      }
      await human.click(await btn(page, "Aprovar tratamento"));
      await human.think(900);
    });
    await page.close();
  },

  async "07c-tratamento"() {
    const joao = await patientId("João");
    const { page, human } = await open(DESKTOP, { email: "dentista@sorriso.com", start: [1100, 300] });
    await go(page, `/pacientes/${joao}`);
    await record(page, out("07c-tratamento"), async () => {
      await human.click(await btn(page, "Tratamentos", "main nav"));
      await human.think(150);
      const start = await btn(page, "Iniciar tratamento").catch(() => null);
      if (start) {
        await human.click(start);
        await human.think(200);
      }
      await human.click(await btn(page, "Iniciar item"));
      await human.think(200);
      await human.click(await btn(page, "Concluir item"));
      await human.think(800);
    });
    await page.close();
  },

  async "08-documentos"() {
    const helena = await patientId("Helena");
    const { page, human } = await open(DESKTOP, { email: "dentista@sorriso.com", start: [1100, 300] });
    await go(page, `/pacientes/${helena}`);
    // "Emitir e imprimir" abriria outra aba: aqui a tela de impressão abre na mesma.
    await page.evaluate(() => {
      window.open = (url) => {
        history.pushState({}, "", url);
        dispatchEvent(new PopStateEvent("popstate"));
        return null;
      };
    });
    const dialogBtn = (text) => btn(page, text, "[role=dialog]");
    await record(page, out("08-documentos"), async () => {
      human.pace = 0.7;
      await human.click(await btn(page, "Documentos", "main nav"));
      await human.click(await btn(page, "Emitir documento"));
      await page.waitForSelector("[role=dialog] select", { timeout: 10000 });
      await human.think(250);
      // Os tipos de documento (receita, atestado, declaração...).
      const types = await (await el(page, "Atestado", "[role=dialog] button")).evaluateHandle((b) => b.parentElement);
      await human.point(types, 2600);
      // Receita pronta a partir de um modelo salvo.
      mark("modelo");
      const tplSelect = await page.evaluateHandle(() =>
        [...document.querySelectorAll("[role=dialog] select")].find((s) => s.textContent.includes("Escolher modelo")),
      );
      await selectOption(human, tplSelect.asElement(), "Pós-extração");
      await human.think(500);
      mark("previa");
      await human.click(await dialogBtn("Pré-visualizar"));
      await page.waitForSelector("[role=dialog] article", { timeout: 10000 });
      await human.think(300);
      await human.point(await page.$("[role=dialog] article"), 1100);
      mark("emitir");
      await human.click(await dialogBtn("Emitir e imprimir"));
      await page.waitForFunction(() => !document.querySelector("[role=dialog]") && document.querySelector("article header"), {
        timeout: 10000,
      });
      mark("impresso");
      await human.think(300);
      // Código de verificação no rodapé da folha.
      const code = await el(page, "Confira a autenticidade", "p");
      await human.scrollIntoView(code, { margin: 260 });
      mark("codigo");
      await focus(page, code, 2.2);
      await human.point(code, 900);
      await unfocus(page);
      lastVerifyCode = await code.evaluate((p) => p.querySelector("strong")?.textContent?.trim());
    });
    await page.close();
  },

  async "08a-anular"() {
    const helena = await patientId("Helena");
    const { page, human } = await open(DESKTOP, { email: "dentista@sorriso.com", start: [1150, 420] });
    await go(page, `/pacientes/${helena}`);
    await (await btn(page, "Documentos", "main nav")).click();
    await page.waitForSelector("main li button", { timeout: 10000 });
    await sleep(600);
    const dialogBtn = (text) => btn(page, text, "[role=dialog]");
    await record(page, out("08a-anular"), async () => {
      human.pace = 0.7;
      await human.think(200);
      // Anula um documento antigo, com o motivo.
      const anular = [];
      for (const v of await page.$$("main li button")) {
        if ((await v.evaluate((x) => x.textContent.trim())) === "Anular") anular.push(v);
      }
      await human.click(anular[1] ?? anular[0]);
      await page.waitForSelector("[role=dialog] textarea, [role=dialog] input", { timeout: 10000 });
      human.pace = 0.35;
      await human.type(await page.$("[role=dialog] textarea, [role=dialog] input"), "Dose digitada errada.");
      human.pace = 0.7;
      await human.click(await dialogBtn("Anular"));
      await human.think(600);
      mark("anulado");
      await human.click(await btn(page, "Mostrar anulados"));
      await human.think(400);
      const badge = await (await el(page, "Anulado", "main li span")).evaluateHandle((e) => e.closest("li") ?? e);
      await focus(page, badge, 1.6);
      await human.point(badge, 700);
      await unfocus(page);
      // Alergia: o sistema avisa antes de emitir.
      mark("alerta");
      await human.click(await btn(page, "Emitir documento"));
      await page.waitForSelector('[role=dialog] input[placeholder^="Nome e concentração"]', { timeout: 10000 });
      human.pace = 0.3;
      await human.type(await page.$('[role=dialog] input[placeholder^="Nome e concentração"]'), "Amoxicilina 500 mg");
      human.pace = 0.75;
      const box = await el(page, "Estou ciente", "label");
      await human.scrollIntoView(box, { margin: 200 });
      mark("aviso");
      await focus(page, box, 1.5);
      await human.point(box, 1100);
      await unfocus(page);
      await human.click(await dialogBtn("Cancelar"));
      // Arquivos e espaço do plano.
      mark("arquivos");
      await human.click(await btn(page, "Arquivos", "main nav"));
      await page.waitForSelector("main li img", { timeout: 10000 });
      const thumb = await page.$("main li img");
      await focus(page, thumb, 1.7);
      await human.point(thumb, 1100);
      await unfocus(page);
      mark("espaco");
      // Linha "x de 20 GB usados" + barra (o componente StorageUsage).
      const bar = await (await el(page, "GB usados", "main span")).evaluateHandle((e) => e.parentElement?.parentElement ?? e);
      await human.scrollIntoView(bar, { margin: 260 });
      await focus(page, bar, 1.9);
      await human.point(bar, 2400);
      await unfocus(page);
    });
    await page.close();
  },

  async "08v-verificar"() {
    let code = lastVerifyCode;
    if (!code) {
      const helena = await patientId("Helena");
      const docs = await api(await s("dentista@sorriso.com"), "GET", `/documents?patientProfileId=${helena}&status=valid`);
      code = docs.find((d) => d.verifyCode)?.verifyCode;
    }
    const { page, human } = await open(PHONE, { start: [300, 700] });
    await go(page, `/verificar/${code}`);
    await record(page, out("08v-verificar"), async () => {
      await human.think(300);
      await human.point(await el(page, "Documento válido"), 1200);
      await human.think(900);
    });
    await page.close();
  },

  async "13-clinicas"() {
    const { page, human } = await open(DESKTOP, { email: "dentista@sorriso.com", start: [1100, 400] });
    await go(page, "/");
    await record(page, out("13-clinicas"), async () => {
      human.pace = 0.8;
      const sel = await page.$('header select[title="Trocar de clínica"]');
      await focus(page, sel, 1.8);
      await human.point(sel, 600);
      mark("troca");
      await human.click(sel);
      const value = await sel.evaluate((x) => [...x.options].find((o) => o.textContent.includes("Odonto Centro"))?.value);
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), sel.select(value)]);
      await human.think(300);
      mark("outra");
      await human.think(900);
      await human.click(await btn(page, "Pacientes", "aside"));
      await human.think(500);
      mark("paciente");
      const row = await (await el(page, "Helena Costa", "main td div")).evaluateHandle((e) => e.closest("tr"));
      await human.point(row, 700);
      await human.click(await row.asElement().$("a"));
      await human.think(500);
      await human.point(await page.$("main"), 1600);
    });
    await page.close();
    // Volta o Dr. Carlos para a Clínica Sorriso (as outras cenas contam com ela).
    const sess = await s("dentista@sorriso.com");
    const sorriso = sess.user.memberships.find((m) => m.clinicName.includes("Sorriso"));
    await api(sess, "POST", "/auth/switch-clinic", { clinicId: sorriso.clinicId });
  },

  async "09-financeiro"() {
    const gustavo = await patientId("Gustavo");
    const { page, human } = await open(DESKTOP, { email: "recepcao@sorriso.com", start: [1100, 300] });
    await go(page, `/pacientes/${gustavo}`);
    await record(page, out("09-financeiro"), async () => {
      human.pace = 0.55;
      await human.click(await btn(page, "Financeiro", "main nav"));
      await human.click(await btn(page, "Nova cobrança"));
      human.pace = 0.35;
      await human.type(await page.$('input[placeholder="Ex.: Consulta de avaliação"]'), "Prótese");
      await human.type(await page.$('input[placeholder="0,00"]'), "1800");
      human.pace = 0.55;
      const sel = await page.$$("[role=dialog] select");
      await selectOption(human, sel[sel.length - 2], "3x");
      await human.click(await btn(page, "Lançar", "[role=dialog]"));
      await human.click(await btn(page, "Financeiro", "aside"));
      mark("caixa");
      await human.point(await card(page, "Por forma de pagamento"), 1000);
      await human.click(await btn(page, "A receber"));
      mark("vencidos");
      await human.point(await card(page, "Parcelas vencidas"), 1500);
    });
    await page.close();
  },

  async "10-app"() {
    const { page, human } = await open(PHONE, { email: "paciente@email.com", start: [300, 650] });
    await go(page, "/agendar");
    await record(page, out("10-app"), async () => {
      await human.think(300);
      await human.click(await btn(page, "Dr. Carlos"));
      await human.click(await btn(page, "Limpeza"));
      const days = await page.$$("main .overflow-x-auto button:not([disabled])");
      await human.click(days[Math.min(4, days.length - 1)]);
      const slots = await page.$$("main button:not([disabled]) > span.tabular-nums");
      await human.click(slots[Math.min(3, slots.length - 1)]);
      mark("solicitar");
      await human.click(await btn(page, "Solicitar", "[role=dialog]"));
      await human.think(500);
      mark("orcamentos");
      await human.click(await btn(page, "Orçamentos", "nav"));
      await human.think(2600);
    });
    await page.close();
  },

  async "11a-equipe"() {
    const { page, human } = await open(DESKTOP, { email: "admin@sorriso.com", start: [1100, 300] });
    await go(page, "/equipe");
    await record(page, out("11a-equipe"), async () => {
      await human.point(await card(page, "Recepção"), 1700);
    });
    await page.close();
  },

  async "11b-recepcao"() {
    const helena = await patientId("Helena");
    const { page, human } = await open(DESKTOP, { email: "recepcao@sorriso.com", start: [1100, 300] });
    await go(page, `/pacientes/${helena}`);
    await record(page, out("11b-recepcao"), async () => {
      const tabs = await page.$("main nav");
      await focus(page, tabs, 1.7);
      await human.point(tabs, 700);
      await unfocus(page);
    });
    await page.close();
  },

  async "11c-auditoria"() {
    const { page, human } = await open(DESKTOP, { email: "admin@sorriso.com", start: [1100, 300] });
    await go(page, "/auditoria");
    await record(page, out("11c-auditoria"), async () => {
      await human.point((await page.$("main table")) ?? (await page.$("main")), 1100);
      await human.moveTo(760, 600);
      await wheel(page, 500, 10);
      await human.think(700);
      mark("dados");
      await human.think(1500);
    });
    await page.close();
  },

  async "12-comecar"() {
    const { page, human } = await open(DESKTOP, { start: [1200, 650] });
    // A faixa "modo de teste" (sem Asaas no ambiente local) não aparece no vídeo.
    await page.evaluateOnNewDocument(() => {
      new MutationObserver(() => {
        for (const el of document.querySelectorAll("main div")) {
          if (el.children.length < 4 && el.textContent?.startsWith("Modo de teste")) el.style.display = "none";
        }
      }).observe(document, { childList: true, subtree: true });
    });
    await go(page, "/comecar");
    await record(page, out("12-comecar"), async () => {
      human.pace = 0.35;
      const inputs = await page.$$("form input");
      await human.type(inputs[0], "Clínica Bem Sorrir");
      await human.type(inputs[1], "Dra. Paula Lima");
      await human.type(inputs[2], `paula.${Date.now() % 100000}@exemplo.test`);
      await human.type(inputs[4], "senha-demo-123");
      human.pace = 0.7;
      await human.click(await el(page, "Li e aceito", "label"));
      await human.click(await btn(page, "Começar teste grátis"));
      mark("criou");
      await human.think(800);
      await human.click(await btn(page, "Tratamentos", "aside"));
      mark("tratamentos");
      await human.think(300);
      await human.click(await btn(page, "Escolher plano"));
      mark("plano");
      await human.think(1800);
    });
    await page.close();
  },
};

for (const [id, fn] of Object.entries(scenes)) {
  if (only.length && !only.includes(id)) continue;
  try {
    await fn();
  } catch (e) {
    console.error(`ERRO em ${id}:`, e.stack);
  }
}
await close();
