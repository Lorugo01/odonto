// Mouse e teclado "humanos" para gravar o sistema com puppeteer.
//
// O mouse não teleporta: anda em curva (Bézier com desvio aleatório), acelera e freia
// (perfil de jerk mínimo), demora mais quando o alvo é longe ou pequeno (lei de Fitts),
// às vezes passa um pouco do alvo e corrige, e treme de leve no caminho. Cada passo é
// enviado com uma pausa de ~1 quadro, então o movimento aparece inteiro no vídeo.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const FRAME = 1000 / 60;

/** Perfil de velocidade de jerk mínimo: começa devagar, acelera, freia no fim. */
const minJerk = (t) => 10 * t ** 3 - 15 * t ** 4 + 6 * t ** 5;

function bezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return [
    u ** 3 * p0[0] + 3 * u ** 2 * t * p1[0] + 3 * u * t ** 2 * p2[0] + t ** 3 * p3[0],
    u ** 3 * p0[1] + 3 * u ** 2 * t * p1[1] + 3 * u * t ** 2 * p2[1] + t ** 3 * p3[1],
  ];
}

export class Human {
  constructor(page, start = [960, 540]) {
    this.page = page;
    this.pos = start;
    /** Multiplica todos os tempos (1 = ritmo de apresentação). */
    this.pace = 1;
  }

  /** Um trecho reto-curvo até o ponto, no tempo dado. */
  async #segment(to, ms) {
    const from = this.pos;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const dist = Math.hypot(dx, dy);
    // Pontos de controle desviados para um lado: o braço faz arco, não linha.
    const bend = rand(0.08, 0.22) * dist * (Math.random() < 0.5 ? -1 : 1);
    const nx = -dy / (dist || 1);
    const ny = dx / (dist || 1);
    const c1 = [from[0] + dx * rand(0.2, 0.35) + nx * bend, from[1] + dy * rand(0.2, 0.35) + ny * bend];
    const c2 = [from[0] + dx * rand(0.65, 0.8) + nx * bend * 0.5, from[1] + dy * rand(0.65, 0.8) + ny * bend * 0.5];
    const steps = Math.max(8, Math.round(ms / FRAME));
    for (let i = 1; i <= steps; i++) {
      const t = minJerk(i / steps);
      let [x, y] = bezier(from, c1, c2, to, t);
      // Tremor pequeno no meio do caminho, nunca no ponto final.
      const shake = Math.sin((i / steps) * Math.PI) * 0.6;
      x += rand(-shake, shake);
      y += rand(-shake, shake);
      await this.page.mouse.move(x, y);
      await sleep(FRAME);
    }
    this.pos = to;
  }

  /** Leva o mouse até (x, y) como uma pessoa faria. */
  async moveTo(x, y, { width = 40 } = {}) {
    const dist = Math.hypot(x - this.pos[0], y - this.pos[1]);
    if (dist < 2) return;
    // Fitts: mais longe ou alvo menor => mais tempo.
    const ms = (260 + 150 * Math.log2(1 + dist / Math.max(width, 12))) * this.pace * rand(0.9, 1.15);
    if (dist > 350 && Math.random() < 0.6) {
      // Passa um pouco do alvo e volta.
      const over = rand(10, 22);
      const ux = (x - this.pos[0]) / dist;
      const uy = (y - this.pos[1]) / dist;
      await this.#segment([x + ux * over + rand(-6, 6), y + uy * over + rand(-6, 6)], ms * 0.85);
      await sleep(rand(40, 90));
      await this.#segment([x, y], rand(140, 220) * this.pace);
    } else {
      await this.#segment([x, y], ms);
    }
  }

  /** Centro do elemento, com um desvio aleatório (ninguém clica no pixel do meio). */
  async #pointIn(handle) {
    const box = await handle.boundingBox();
    if (!box) throw new Error("elemento fora da tela");
    return {
      x: box.x + box.width / 2 + rand(-0.18, 0.18) * Math.min(box.width, 120),
      y: box.y + box.height / 2 + rand(-0.15, 0.15) * Math.min(box.height, 30),
      width: Math.min(box.width, box.height * 3),
    };
  }

  /** Rola a página com a roda do mouse, em passos, até o elemento ficar visível. */
  async scrollIntoView(handle, { margin = 140 } = {}) {
    const vh = this.page.viewport().height;
    for (let guard = 0; guard < 40; guard++) {
      const box = await handle.boundingBox();
      if (!box) return;
      const top = box.y;
      const bottom = box.y + box.height;
      // Elemento maior que a tela: basta o topo dele ficar perto do alto, senão a rolagem
      // fica indo e voltando entre "topo fora" e "fim fora".
      const tall = box.height > vh - 2 * margin;
      if (tall ? top >= 0 && top <= margin * 1.5 : top >= margin && bottom <= vh - margin) return;
      const delta = tall
        ? Math.sign(top - margin) * Math.min(240, Math.abs(top - margin) + 20)
        : top < margin ? -Math.min(240, margin - top + 40) : Math.min(240, bottom - (vh - margin) + 40);
      await this.page.mouse.wheel({ deltaY: delta });
      await sleep(rand(60, 110) * this.pace);
      // O elemento não se mexeu: chegou no topo ou no fim, não há mais para onde rolar.
      const after = await handle.boundingBox();
      if (!after || Math.abs(after.y - box.y) < 1) return;
    }
  }

  async hover(handle) {
    await this.scrollIntoView(handle);
    const p = await this.#pointIn(handle);
    await this.moveTo(p.x, p.y, p);
    await sleep(rand(180, 320) * this.pace);
  }

  async click(handle) {
    await this.hover(handle);
    await this.page.mouse.down();
    await sleep(rand(70, 120));
    await this.page.mouse.up();
    await sleep(rand(350, 600) * this.pace);
  }

  /** Clica no campo e digita com ritmo irregular (mais rápido no meio das palavras). */
  async type(handle, text) {
    await this.click(handle);
    for (const ch of text) {
      await this.page.keyboard.type(ch);
      const base = ch === " " ? rand(90, 160) : /[.,@]/.test(ch) ? rand(120, 220) : rand(45, 110);
      await sleep(base * this.pace);
    }
    await sleep(rand(250, 450) * this.pace);
  }

  /** Pausa "pensando" (lendo a tela), com o mouse parado. */
  async think(ms = 900) {
    await sleep(ms * rand(0.85, 1.15) * this.pace);
  }

  /** Passeia o mouse devagar sobre uma área (para apontar algo enquanto a narração fala). */
  async point(handle, ms = 1200) {
    await this.hover(handle);
    const full = await handle.boundingBox();
    if (!full) return;
    // Só a parte visível do elemento (um cartão alto não pode levar o mouse para fora da tela).
    const vh = this.page.viewport().height;
    const top = Math.max(full.y, 80);
    const box = { x: full.x, width: full.width, y: top, height: Math.max(20, Math.min(full.y + full.height, vh - 60) - top) };
    const end = Date.now() + ms * this.pace;
    while (Date.now() < end) {
      const x = box.x + rand(0.2, 0.8) * box.width;
      const y = box.y + rand(0.3, 0.7) * box.height;
      await this.#segment([x, y], rand(500, 800) * this.pace);
      await sleep(rand(150, 300));
    }
  }
}
