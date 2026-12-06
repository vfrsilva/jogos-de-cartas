'use strict';

/* Tanques: batalha de tanques vista de cima, 2 contra 2 (tu e o Duarte contra a Isabel e a Madalena).
   Motor a passo fixo, sem DOM; a interface vem no fundo do ficheiro. */

// ====================================================================
// Motor
// ====================================================================

const LARG = 1000, ALT = 600;   // o campo de batalha, em px do mundo
const DT = 1 / 60;
const RAIO = 17;                // círculo de choque de um tanque
const V_FRENTE = 100;           // px/s
const V_TRAS = 62;
const V_RODAR = 2.7;            // rad/s, a rodar no mesmo sítio (o canhão aponta para onde o tanque está virado)
const VIDA = 100;
const RECARGA = 0.6;            // segundos entre disparos
const RONDAS_META = 3;          // ganha a equipa que chega a 3 rondas
const TEMPO_MAX = 100;          // segundos de ronda; depois disso todos perdem vida aos poucos
const DESGASTE = 6;             // vida por segundo na morte súbita
const MAX_CAIXAS = 4;
const TEMPO_CAIXA = 7;          // segundos entre caixas novas
const CEL = 25;                 // grelha para os automáticos procurarem caminho
const COLS = LARG / CEL, LINS = ALT / CEL;

/** Projéteis: v = velocidade (px/s), dano, vida = segundos que duram. */
const PROJETEIS = {
  missil: { v: 330, dano: 10, vida: 4 },
  triplo: { v: 330, dano: 8, vida: 4 },
  ricochete: { v: 300, dano: 14, vida: 6, ressaltos: 3 },
  teleguiado: { v: 235, dano: 22, vida: 5, vira: 2.4 },
};
/** Armas especiais que aparecem em caixas no campo. A básica (míssil a direito) não acaba. */
const ARMAS = {
  triplo: { nome: 'Triplo', municao: 4 },
  ricochete: { nome: 'Ricochete', municao: 5 },
  teleguiado: { nome: 'Teleguiado', municao: 3 },
  mina: { nome: 'Minas', municao: 3 },
};
const DANO_MINA = 30, RAIO_MINA = RAIO + 45, GATILHO_MINA = RAIO + 7, ARMAR_MINA = 0.8;

/** Tanques: 0 é o jogador. Equipa 0 (azul) contra equipa 1 (rosa). `fem` escolhe os artigos. */
const TANQUES = [
  { nome: 'Noah', equipa: 0, fem: false },
  { nome: 'Duarte', equipa: 0, fem: false },
  { nome: 'Isabel', equipa: 1, fem: true },
  { nome: 'Madalena', equipa: 1, fem: true },
];
const PARTIDAS = [{ x: 70, y: 450, ang: 0 }, { x: 70, y: 150, ang: 0 }, { x: 930, y: 150, ang: Math.PI }, { x: 930, y: 450, ang: Math.PI }];

/** Campos: muros { x, y, w, h }. Todos simétricos, para nenhuma equipa partir em vantagem. */
const r = (x, y, w, h) => ({ x, y, w, h });
const MAPAS = [
  { nome: 'Praça', muros: [r(460, 250, 80, 100), r(240, 100, 30, 150), r(240, 350, 30, 150), r(730, 100, 30, 150), r(730, 350, 30, 150), r(400, 110, 200, 26), r(400, 464, 200, 26)] },
  { nome: 'Corredores', muros: [r(180, 180, 220, 28), r(180, 392, 220, 28), r(600, 180, 220, 28), r(600, 392, 220, 28), r(486, 0, 28, 200), r(486, 400, 28, 200), r(330, 286, 120, 28), r(550, 286, 120, 28)] },
  { nome: 'Ilhas', muros: [r(190, 110, 60, 60), r(190, 430, 60, 60), r(750, 110, 60, 60), r(750, 430, 60, 60), r(340, 270, 60, 60), r(600, 270, 60, 60), r(470, 90, 60, 60), r(470, 450, 60, 60)] },
];

/** Estado. tanques: { id, nome, equipa, x, y, ang, v, vida, vivo, arma, municao, recarga, dano, abates, ia }.
    projeteis: { tipo, x, y, ang, equipa, dono, vida, ressaltos }. minas: { x, y, equipa, dono, t }.
    caixas: { x, y, arma }. eventos: o que aconteceu neste passo (a interface lê e esvazia). */
const T = { tanques: [], projeteis: [], minas: [], caixas: [], eventos: [], muros: [], grelha: null, mapa: 0,
  rondas: [0, 0], ronda: 0, tempo: 0, proxCaixa: 0, humano: true, fimRonda: false, vencedor: null, fim: false, estat: [] };

const PARADO = { roda: 0, anda: 0, fogo: false };
const entre = (v, a, b) => Math.max(a, Math.min(b, v));
/** Diferença entre dois ângulos, de -π a π. */
const difAng = (a, b) => { let d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
/** Distância de um ponto a um muro (0 se estiver lá dentro). */
function distMuro(px, py, m) {
  const dx = Math.max(m.x - px, 0, px - (m.x + m.w)), dy = Math.max(m.y - py, 0, py - (m.y + m.h));
  return Math.hypot(dx, dy);
}
/** O ponto tem pelo menos `folga` px livres à volta (muros e limites do campo)? */
function pontoLivre(px, py, folga) {
  if (px < folga || py < folga || px > LARG - folga || py > ALT - folga) return false;
  for (const m of T.muros) if (distMuro(px, py, m) < folga) return false;
  return true;
}
/** O segmento está livre, com `folga` px para cada lado? (3 para um tiro, RAIO para um tanque passar.) */
function livre(x1, y1, x2, y2, folga) {
  const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 8));
  for (let k = 0; k <= n; k++) {
    if (!pontoLivre(x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n, folga)) return false;
  }
  return true;
}

function novaPartida(opcoes = {}) {
  T.humano = opcoes.humano !== false;
  T.rondas = (opcoes.rondas || [0, 0]).slice(0, 2);
  T.ronda = T.rondas[0] + T.rondas[1];
  T.fim = false;
  T.mapaFixo = opcoes.mapa ?? null;
  T.estat = TANQUES.map(() => ({ dano: 0, abates: 0 }));
  novaRonda();
  return T;
}

function novaRonda() {
  T.ronda++;
  T.mapa = T.mapaFixo ?? (T.ronda - 1) % MAPAS.length;
  T.muros = MAPAS[T.mapa].muros;
  // Grelha: 1 = casa onde um tanque não cabe (com uma pequena folga, para não roçar nos muros).
  T.grelha = new Uint8Array(COLS * LINS);
  for (let i = 0; i < COLS * LINS; i++) {
    T.grelha[i] = pontoLivre((i % COLS + 0.5) * CEL, (Math.floor(i / COLS) + 0.5) * CEL, RAIO + 4) ? 0 : 1;
  }
  T.tanques = TANQUES.map((t, id) => ({ id, ...t, ...PARTIDAS[id], v: 0, vx: 0, vy: 0, vida: VIDA, vivo: true, arma: null, municao: 0, recarga: 0.5,
    ia: { tPensar: Math.random() * 0.3, inimigo: null, pts: [], aCaixa: false, erro: 0, tReacao: 0.4, via: false, danca: 1, tDanca: 0, px: 0, py: 0, tPreso: 0, quis: 0, recua: 0, rodaRecua: 1 } }));
  Object.assign(T, { projeteis: [], minas: [], caixas: [], eventos: [], tempo: 0, proxCaixa: TEMPO_CAIXA, fimRonda: false, vencedor: null });
  for (let k = 0; k < 3; k++) novaCaixa();
}

/** Põe uma caixa com uma arma especial num sítio livre, longe dos tanques e das outras caixas. */
function novaCaixa() {
  if (T.caixas.length >= MAX_CAIXAS) return;
  const armas = Object.keys(ARMAS);
  for (let tentativa = 0; tentativa < 60; tentativa++) {
    const x = 150 + Math.random() * (LARG - 300), y = 50 + Math.random() * (ALT - 100);
    if (!pontoLivre(x, y, RAIO + 8)) continue;
    if (T.tanques.some((c) => c.vivo && Math.hypot(c.x - x, c.y - y) < 110)) continue;
    if (T.caixas.some((c) => Math.hypot(c.x - x, c.y - y) < 120)) continue;
    T.caixas.push({ x, y, arma: armas[Math.floor(Math.random() * armas.length)] });
    return;
  }
}

function ferir(alvo, dano, autor) {
  if (!alvo.vivo) return;
  const tirado = Math.min(alvo.vida, dano);
  alvo.vida -= tirado;
  if (autor) T.estat[autor.id].dano += tirado;
  T.eventos.push({ t: 'dano', x: alvo.x, y: alvo.y, id: alvo.id });
  if (alvo.vida <= 0.001) {
    alvo.vida = 0;
    alvo.vivo = false;
    if (autor) T.estat[autor.id].abates++;
    T.eventos.push({ t: 'destruido', x: alvo.x, y: alvo.y, id: alvo.id, autor: autor ? autor.id : null });
  }
}

/** Dispara: a arma especial, se houver munição; senão o míssil básico, que vai sempre em frente. */
function disparar(c) {
  if (!c.vivo || c.recarga > 0 || T.fimRonda) return false;
  const arma = c.arma || 'missil';
  const cos = Math.cos(c.ang), sin = Math.sin(c.ang);
  if (arma === 'mina') {
    // A mina fica atrás do tanque (ou debaixo dele, se atrás houver um muro).
    let x = c.x - cos * (RAIO + 12), y = c.y - sin * (RAIO + 12);
    if (!pontoLivre(x, y, 8)) { x = c.x; y = c.y; }
    T.minas.push({ x, y, equipa: c.equipa, dono: c.id, t: ARMAR_MINA });
    T.eventos.push({ t: 'mina', x, y, id: c.id });
    c.recarga = RECARGA * 1.5;
  } else {
    const bx = c.x + cos * (RAIO + 7), by = c.y + sin * (RAIO + 7);
    const angulos = arma === 'triplo' ? [-0.2, 0, 0.2] : [0];
    for (const da of angulos) {
      const p = PROJETEIS[arma];
      // Com o canhão encostado a um muro o tiro rebenta logo ali.
      if (!pontoLivre(bx, by, 3)) { T.eventos.push({ t: 'impacto', x: bx, y: by }); continue; }
      T.projeteis.push({ tipo: arma, x: bx, y: by, ang: c.ang + da, equipa: c.equipa, dono: c.id, vida: p.vida, ressaltos: p.ressaltos || 0 });
    }
    T.eventos.push({ t: 'tiro', x: bx, y: by, ang: c.ang, arma, id: c.id });
    c.recarga = RECARGA;
  }
  if (c.arma && --c.municao <= 0) { c.arma = null; c.municao = 0; }
  return true;
}

/** Move um tanque: esquerda/direita rodam-no no mesmo sítio, cima/baixo andam para a frente e para trás. */
function mexer(c, cmd) {
  c.ang += entre(cmd.roda, -1, 1) * V_RODAR * DT;
  const alvo = cmd.anda > 0 ? V_FRENTE : cmd.anda < 0 ? -V_TRAS : 0;
  c.v += (alvo - c.v) * Math.min(1, 10 * DT);
  c.x += Math.cos(c.ang) * c.v * DT;
  c.y += Math.sin(c.ang) * c.v * DT;
}

/** Tira os tanques de dentro dos muros, uns dos outros e de fora do campo. */
function separar() {
  const vivos = T.tanques.filter((c) => c.vivo);
  for (let volta = 0; volta < 2; volta++) {
    for (let i = 0; i < vivos.length; i++) {
      for (let j = i + 1; j < vivos.length; j++) {
        const a = vivos[i], b = vivos[j];
        let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d >= 2 * RAIO) continue;
        if (d < 0.001) { dx = 1; dy = 0; d = 1; }
        const f = (2 * RAIO - d) / 2 / d;
        a.x -= dx * f; a.y -= dy * f; b.x += dx * f; b.y += dy * f;
      }
    }
    for (const c of vivos) {
      for (const m of T.muros) {
        const nx = entre(c.x, m.x, m.x + m.w), ny = entre(c.y, m.y, m.y + m.h);
        let dx = c.x - nx, dy = c.y - ny;
        const d = Math.hypot(dx, dy);
        if (d >= RAIO) continue;
        if (d < 0.001) {
          // O centro está dentro do muro: sai pelo lado mais próximo.
          const lados = [[c.x - m.x, -1, 0], [m.x + m.w - c.x, 1, 0], [c.y - m.y, 0, -1], [m.y + m.h - c.y, 0, 1]].sort((p, q) => p[0] - q[0])[0];
          c.x += lados[1] * (lados[0] + RAIO); c.y += lados[2] * (lados[0] + RAIO);
        } else {
          c.x = nx + (dx / d) * RAIO; c.y = ny + (dy / d) * RAIO;
        }
      }
      c.x = entre(c.x, RAIO, LARG - RAIO);
      c.y = entre(c.y, RAIO, ALT - RAIO);
    }
  }
}

function moverProjeteis() {
  const ficam = [];
  for (const p of T.projeteis) {
    const def = PROJETEIS[p.tipo];
    p.vida -= DT;
    if (p.tipo === 'teleguiado') {
      // Persegue o inimigo mais próximo, virando aos poucos.
      let alvo = null, dm = Infinity;
      for (const o of T.tanques) {
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (o.vivo && o.equipa !== p.equipa && d < dm) { dm = d; alvo = o; }
      }
      if (alvo) p.ang += entre(difAng(Math.atan2(alvo.y - p.y, alvo.x - p.x), p.ang), -def.vira * DT, def.vira * DT);
    }
    const ax = p.x, ay = p.y;
    p.x += Math.cos(p.ang) * def.v * DT;
    p.y += Math.sin(p.ang) * def.v * DT;
    let vivo = p.vida > 0;
    // Muros e limites do campo: o ricochete ressalta, os outros rebentam.
    if (vivo && !pontoLivre(p.x, p.y, 3)) {
      if (p.ressaltos > 0) {
        p.ressaltos--;
        const horizontal = !pontoLivre(p.x, ay, 3), vertical = !pontoLivre(ax, p.y, 3);
        if (horizontal || !vertical) p.ang = Math.PI - p.ang;
        if (vertical || !horizontal) p.ang = -p.ang;
        p.x = ax; p.y = ay;
        T.eventos.push({ t: 'ressalto', x: ax, y: ay });
      } else {
        vivo = false;
        T.eventos.push({ t: 'impacto', x: ax, y: ay });
      }
    }
    // Tanques inimigos (os tiros passam pelos colegas de equipa).
    if (vivo) {
      for (const o of T.tanques) {
        if (!o.vivo || o.equipa === p.equipa || Math.hypot(o.x - p.x, o.y - p.y) > RAIO + 3) continue;
        ferir(o, def.dano, T.tanques[p.dono]);
        T.eventos.push({ t: 'impacto', x: p.x, y: p.y });
        vivo = false;
        break;
      }
    }
    // Um tiro que acerta numa mina inimiga rebenta-a sem ferir ninguém.
    if (vivo) {
      const k = T.minas.findIndex((m) => m.equipa !== p.equipa && Math.hypot(m.x - p.x, m.y - p.y) < 11);
      if (k >= 0) { const [m] = T.minas.splice(k, 1); T.eventos.push({ t: 'explosao', x: m.x, y: m.y }); vivo = false; }
    }
    if (vivo) ficam.push(p);
  }
  T.projeteis = ficam;
}

function verMinas() {
  const ficam = [];
  for (const m of T.minas) {
    m.t -= DT;
    const pisada = m.t <= 0 && T.tanques.some((o) => o.vivo && o.equipa !== m.equipa && Math.hypot(o.x - m.x, o.y - m.y) < GATILHO_MINA);
    if (!pisada) { ficam.push(m); continue; }
    T.eventos.push({ t: 'explosao', x: m.x, y: m.y });
    for (const o of T.tanques) {
      if (o.vivo && o.equipa !== m.equipa && Math.hypot(o.x - m.x, o.y - m.y) < RAIO_MINA) ferir(o, DANO_MINA, T.tanques[m.dono]);
    }
  }
  T.minas = ficam;
}

/** Um passo (1/60 s). `cmd` = { roda: -1|0|1, anda: -1|0|1, fogo } é o comando do jogador. */
function passo(cmd) {
  if (T.fimRonda) return;
  T.tempo += DT;
  for (const c of T.tanques) { c.ax = c.x; c.ay = c.y; }
  for (const c of T.tanques) {
    if (!c.vivo) continue;
    const k = c.id === 0 && T.humano ? (cmd || PARADO) : pilotar(c);
    c.recarga = Math.max(0, c.recarga - DT);
    mexer(c, k);
    if (k.fogo) disparar(c);
  }
  separar();
  for (const c of T.tanques) { c.vx = (c.x - c.ax) / DT; c.vy = (c.y - c.ay) / DT; }
  // Caixas: quem lhes toca fica com a arma (troca a que tinha).
  T.caixas = T.caixas.filter((cx) => {
    const c = T.tanques.find((o) => o.vivo && Math.hypot(o.x - cx.x, o.y - cx.y) < RAIO + 11);
    if (!c) return true;
    c.arma = cx.arma; c.municao = ARMAS[cx.arma].municao;
    T.eventos.push({ t: 'apanha', x: cx.x, y: cx.y, id: c.id, arma: cx.arma });
    return false;
  });
  if ((T.proxCaixa -= DT) <= 0) { T.proxCaixa = TEMPO_CAIXA; novaCaixa(); }
  moverProjeteis();
  verMinas();
  // Morte súbita: uma ronda que se arrasta acaba por desgaste.
  if (T.tempo > TEMPO_MAX) for (const c of T.tanques) ferir(c, DESGASTE * DT, null);
  const vivos = [0, 1].map((e) => T.tanques.filter((c) => c.vivo && c.equipa === e).length);
  if (vivos[0] === 0 || vivos[1] === 0) {
    T.fimRonda = true;
    T.vencedor = vivos[0] > 0 ? 0 : vivos[1] > 0 ? 1 : null; // null: caíram os últimos ao mesmo tempo (empate)
    if (T.vencedor !== null && ++T.rondas[T.vencedor] >= RONDAS_META) T.fim = true;
  }
}

// ---------- Automáticos ----------

/** Caminho pela grelha até ao ponto livre mais perto do destino: lista de pontos (centros de casas).
    As minas inimigas contam como muros. */
function caminho(c, dx, dy) {
  let bloq = T.grelha;
  const minas = T.minas.filter((m) => m.equipa !== c.equipa);
  if (minas.length) {
    bloq = T.grelha.slice();
    for (const m of minas) {
      for (let gy = Math.max(0, Math.floor((m.y - 36) / CEL)); gy <= Math.min(LINS - 1, Math.floor((m.y + 36) / CEL)); gy++) {
        for (let gx = Math.max(0, Math.floor((m.x - 36) / CEL)); gx <= Math.min(COLS - 1, Math.floor((m.x + 36) / CEL)); gx++) bloq[gy * COLS + gx] = 1;
      }
    }
  }
  const ini = entre(Math.floor(c.y / CEL), 0, LINS - 1) * COLS + entre(Math.floor(c.x / CEL), 0, COLS - 1);
  const ante = new Int16Array(COLS * LINS).fill(-1);
  const fila = [ini];
  ante[ini] = ini;
  let melhor = ini, dm = Infinity;
  for (let h = 0; h < fila.length; h++) {
    const a = fila[h], gx = a % COLS, gy = (a - gx) / COLS;
    const d = Math.hypot((gx + 0.5) * CEL - dx, (gy + 0.5) * CEL - dy);
    if (d < dm) { dm = d; melhor = a; }
    for (let k = 0; k < 8; k++) {
      const sx = [1, -1, 0, 0, 1, 1, -1, -1][k], sy = [0, 0, 1, -1, 1, -1, 1, -1][k];
      const nx = gx + sx, ny = gy + sy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= LINS) continue;
      const b = ny * COLS + nx;
      if (ante[b] !== -1 || bloq[b]) continue;
      if (sx && sy && (bloq[gy * COLS + nx] || bloq[ny * COLS + gx])) continue; // não corta esquinas
      ante[b] = a;
      fila.push(b);
    }
  }
  const pts = [];
  for (let a = melhor; a !== ini; a = ante[a]) pts.push({ x: (a % COLS + 0.5) * CEL, y: (Math.floor(a / COLS) + 0.5) * CEL });
  return pts.reverse();
}

/** Decide o comando de um tanque automático. Só usa o que um jogador veria no campo. */
function pilotar(c) {
  const ia = c.ia;
  const inimigos = T.tanques.filter((o) => o.vivo && o.equipa !== c.equipa);
  if (!inimigos.length) return PARADO;
  const dist = (o) => Math.hypot(o.x - c.x, o.y - c.y);
  // De vez em quando volta a pensar: quem ataca, se vai buscar uma caixa, e por onde.
  if ((ia.tPensar -= DT) <= 0 || !ia.inimigo || !ia.inimigo.vivo) {
    ia.tPensar = 0.3 + Math.random() * 0.1;
    ia.inimigo = inimigos.slice().sort((a, b) => dist(a) - dist(b))[0];
    ia.erro = (Math.random() - 0.5) * 0.3;
    const dIni = dist(ia.inimigo);
    const caixa = c.arma ? null : T.caixas.slice().sort((a, b) => dist(a) - dist(b))[0];
    ia.aCaixa = !!caixa && dist(caixa) < Math.max(160, dIni * 0.9);
    const destino = ia.aCaixa ? caixa : ia.inimigo;
    ia.pts = caminho(c, destino.x, destino.y);
    ia.destino = { x: destino.x, y: destino.y };
  }
  const alvo = ia.inimigo, d = dist(alvo);
  const ve = livre(c.x, c.y, alvo.x, alvo.y, 3);
  if (ve && !ia.via) ia.tReacao = Math.max(ia.tReacao, 0.35 + Math.random() * 0.4); // demora um instante a reagir
  ia.via = ve;
  ia.tReacao = Math.max(0, ia.tReacao - DT);
  const cmd = { roda: 0, anda: 0, fogo: false };
  const combate = ve && d < 460 && !(ia.aCaixa && d > 240);
  let quer;
  if (combate) {
    // Aponta um pouco à frente de quem se mexe, com um erro que muda de cada vez que pensa.
    const tv = d / PROJETEIS.missil.v;
    quer = Math.atan2(alvo.y + alvo.vy * tv * 0.7 - c.y, alvo.x + alvo.vx * tv * 0.7 - c.x) + ia.erro;
    const dif = difAng(quer, c.ang);
    cmd.roda = entre(dif / (V_RODAR * DT), -1, 1);
    if ((ia.tDanca -= DT) <= 0) { ia.tDanca = 0.6 + Math.random() * 0.9; ia.danca = Math.random() < 0.5 ? 1 : -1; }
    cmd.anda = Math.abs(dif) > 0.7 ? 0 : d > 270 ? 1 : d < 130 ? -1 : ia.danca;
    if (c.arma === 'mina') cmd.fogo = d < 260 && ia.tReacao <= 0;
    else cmd.fogo = Math.abs(dif) < 0.07 && ia.tReacao <= 0;
    if (cmd.fogo && c.recarga <= 0) ia.tReacao = 0.8 + Math.random() * 1; // os automáticos disparam mais devagar do que tu podes
  } else {
    // Segue o caminho: aponta ao ponto mais adiantado a que chega a direito.
    let w = ia.pts[0] || ia.destino;
    for (let k = Math.min(ia.pts.length - 1, 5); k > 0; k--) {
      if (livre(c.x, c.y, ia.pts[k].x, ia.pts[k].y, RAIO + 1)) { w = ia.pts[k]; break; }
    }
    while (ia.pts.length > 1 && Math.hypot(ia.pts[0].x - c.x, ia.pts[0].y - c.y) < CEL * 0.6) ia.pts.shift();
    quer = Math.atan2(w.y - c.y, w.x - c.x);
    const dif = difAng(quer, c.ang);
    cmd.roda = entre(dif / (V_RODAR * DT), -1, 1);
    cmd.anda = Math.abs(dif) < 0.6 ? 1 : 0;
  }
  // Preso (contra um muro ou outro tanque): recua a rodar durante um instante.
  ia.quis += Math.abs(cmd.anda) * DT;
  if ((ia.tPreso += DT) >= 0.8) {
    if (ia.quis > 0.6 && Math.hypot(c.x - ia.px, c.y - ia.py) < 5) { ia.recua = 0.5 + Math.random() * 0.3; ia.rodaRecua = Math.random() < 0.5 ? 1 : -1; }
    ia.tPreso = 0; ia.quis = 0; ia.px = c.x; ia.py = c.y;
  }
  if (ia.recua > 0) { ia.recua -= DT; cmd.anda = -cmd.anda || -1; cmd.roda = ia.rodaRecua; }
  return cmd;
}

if (typeof module !== 'undefined') {
  module.exports = { T, LARG, ALT, DT, RAIO, VIDA, RONDAS_META, TEMPO_MAX, ARMAS, PROJETEIS, MAPAS, TANQUES, PARTIDAS,
    novaPartida, novaRonda, passo, disparar, pilotar, pontoLivre, livre, distMuro };
}

// ====================================================================
// Interface
// ====================================================================

if (typeof document !== 'undefined') (() => {
  const $ = (id) => document.getElementById(id);
  const tela = $('tela');
  const ctx = tela.getContext('2d');
  const fundo = document.createElement('canvas');
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vista = { a: 1, ox: 0, oy: 0, rodado: false };
  const teclas = { cima: false, baixo: false, esq: false, dir: false, fogo: false };
  const CORES = ['#3a86ff', '#2ec4d6', '#ff5d8f', '#c65be0'];
  const ESCUROS = ['#1d4fa8', '#157a88', '#b02f5c', '#7c2f93'];
  let estado = 'entrada';   // 'entrada' (cartaz da ronda) | 'jogo' | 'fimRonda' | 'fim'
  let espera = 0;           // segundos que faltam no estado atual
  let particulas = [];      // { x, y, vx, vy, t, vida, r, cor }
  let aneis = [];           // ondas de explosão: { x, y, t, vida, r }
  let destrocos = [];       // tanques destruídos nesta ronda: { x, y, ang }
  let lagartas = [];        // deslocamento das lagartas de cada tanque (para as animar)
  let aviso = { texto: '', ate: 0 };
  let demo = false;
  let relogio = 0;          // segundos desde que a página abriu (animações)

  const guardado = () => { try { return JSON.parse(localStorage.getItem('tanques-v1')) || {}; } catch { return {}; } };
  const guardar = (novo) => { try { localStorage.setItem('tanques-v1', JSON.stringify({ ...guardado(), ...novo })); } catch { /* sem armazenamento */ } };
  const artigo = (c, maiuscula) => (c.fem ? (maiuscula ? 'A' : 'a') : (maiuscula ? 'O' : 'o'));

  /** Números pseudo-aleatórios com semente, para o chão de cada campo ser sempre igual. */
  function sorteio(semente) {
    let s = semente >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- Vista: o campo todo cabe na janela (deitado, ou de pé em ecrãs altos) ----------
  function transformar(c) {
    const { a, ox, oy } = vista;
    if (vista.rodado) c.setTransform(0, a, -a, 0, ox + ALT * a, oy);
    else c.setTransform(a, 0, 0, a, ox, oy);
  }
  function medir() {
    const caixa = tela.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(50, Math.round(caixa.width * dpr)), h = Math.max(50, Math.round(caixa.height * dpr));
    vista.rodado = h > w;
    const [mw, mh] = vista.rodado ? [ALT, LARG] : [LARG, ALT];
    vista.a = Math.min(w / mw, h / mh);
    vista.ox = (w - mw * vista.a) / 2;
    vista.oy = (h - mh * vista.a) / 2;
    for (const c of [tela, fundo]) { c.width = w; c.height = h; }
    desenharFundo();
  }
  /** «Para baixo e para a direita no ecrã», em coordenadas do mundo (para as sombras). */
  const sombra = () => (vista.rodado ? { x: 4, y: -3 } : { x: 3, y: 4 });

  // ---------- Chão e muros (desenhados uma vez por ronda) ----------
  function desenharFundo() {
    const c = fundo.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#20281a';
    c.fillRect(0, 0, fundo.width, fundo.height);
    transformar(c);
    c.save();
    c.beginPath(); c.rect(0, 0, LARG, ALT); c.clip(); // as manchas não saem do campo
    c.fillStyle = '#7d8651';
    c.fillRect(0, 0, LARG, ALT);
    const rnd = sorteio(71 + T.mapa * 13);
    // Manchas de terra e de erva.
    for (let k = 0; k < 70; k++) {
      c.fillStyle = ['rgba(104, 92, 58, .35)', 'rgba(96, 120, 62, .4)', 'rgba(150, 140, 92, .25)'][k % 3];
      c.beginPath();
      c.ellipse(rnd() * LARG, rnd() * ALT, 30 + rnd() * 70, 18 + rnd() * 40, rnd() * 3, 0, 7);
      c.fill();
    }
    for (let k = 0; k < 260; k++) {
      c.fillStyle = k % 2 ? 'rgba(40, 50, 24, .28)' : 'rgba(210, 205, 150, .2)';
      c.fillRect(rnd() * LARG, rnd() * ALT, 2 + rnd() * 3, 2 + rnd() * 3);
    }
    // Zonas de partida das duas equipas.
    for (const [x, cor] of [[0, 'rgba(58, 134, 255, .16)'], [LARG - 130, 'rgba(255, 93, 143, .16)']]) {
      c.fillStyle = cor;
      c.fillRect(x, 0, 130, ALT);
    }
    c.strokeStyle = 'rgba(20, 26, 12, .55)';
    c.lineWidth = 6;
    c.strokeRect(3, 3, LARG - 6, ALT - 6);
    c.restore();
    // Muros: sombra, parede e tampo.
    const s = sombra();
    c.fillStyle = 'rgba(0, 0, 0, .3)';
    for (const m of T.muros) c.fillRect(m.x + s.x * 2, m.y + s.y * 2, m.w, m.h);
    for (const m of T.muros) {
      c.fillStyle = '#4d4a44';
      c.fillRect(m.x, m.y, m.w, m.h);
      c.fillStyle = '#a39d8f';
      c.fillRect(m.x + 2 - s.x * 0.5, m.y + 2 - s.y * 0.5, m.w - 4, m.h - 4);
      c.strokeStyle = 'rgba(60, 56, 48, .5)';
      c.lineWidth = 1;
      // Juntas dos blocos.
      const passoX = m.w / Math.max(1, Math.round(m.w / 30)), passoY = m.h / Math.max(1, Math.round(m.h / 30));
      c.beginPath();
      for (let x = m.x + passoX; x < m.x + m.w - 1; x += passoX) { c.moveTo(x, m.y + 2); c.lineTo(x, m.y + m.h - 2); }
      for (let y = m.y + passoY; y < m.y + m.h - 1; y += passoY) { c.moveTo(m.x + 2, y); c.lineTo(m.x + m.w - 2, y); }
      c.stroke();
    }
  }

  // ---------- Desenho ----------
  /** Desenha `fn` no ponto (x, y) do mundo, sempre direito no ecrã (para nomes e ícones). */
  function direito(x, y, fn) {
    ctx.save();
    ctx.translate(x, y);
    if (vista.rodado) ctx.rotate(-Math.PI / 2);
    fn();
    ctx.restore();
  }

  /** Ícone de uma arma especial, centrado na origem. */
  function icone(c, arma, t) {
    c.lineWidth = t * 0.14;
    c.lineCap = 'round';
    c.strokeStyle = c.fillStyle = '#2a1c00';
    if (arma === 'triplo') {
      for (const a of [-0.5, 0, 0.5]) {
        c.beginPath(); c.moveTo(-t * 0.3 * Math.cos(a), t * 0.35 - t * 0.1 * Math.abs(a)); c.lineTo(Math.sin(a) * t * 0.7, -Math.cos(a) * t * 0.42); c.stroke();
      }
    } else if (arma === 'ricochete') {
      c.beginPath(); c.moveTo(-t * 0.42, t * 0.3); c.lineTo(-t * 0.12, -t * 0.3); c.lineTo(t * 0.14, t * 0.3); c.lineTo(t * 0.42, -t * 0.3); c.stroke();
    } else if (arma === 'teleguiado') {
      c.beginPath(); c.arc(0, 0, t * 0.3, 0, 7); c.stroke();
      c.beginPath(); c.moveTo(-t * 0.46, 0); c.lineTo(-t * 0.14, 0); c.moveTo(t * 0.14, 0); c.lineTo(t * 0.46, 0); c.moveTo(0, -t * 0.46); c.lineTo(0, -t * 0.14); c.moveTo(0, t * 0.14); c.lineTo(0, t * 0.46); c.stroke();
    } else {
      c.beginPath(); c.arc(0, t * 0.04, t * 0.3, 0, 7); c.fill();
      for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283; c.beginPath(); c.moveTo(Math.cos(a) * t * 0.3, t * 0.04 + Math.sin(a) * t * 0.3); c.lineTo(Math.cos(a) * t * 0.46, t * 0.04 + Math.sin(a) * t * 0.46); c.stroke(); }
    }
  }

  function desenharTanque(c) {
    const s = sombra();
    ctx.save();
    ctx.translate(c.x + s.x, c.y + s.y);
    ctx.rotate(c.ang);
    ctx.fillStyle = 'rgba(0, 0, 0, .3)';
    ctx.fillRect(-19, -17, 38, 34);
    ctx.restore();
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.ang);
    // Lagartas, com os elos a passar.
    const desl = ((lagartas[c.id] || 0) % 6 + 6) % 6;
    for (const lado of [-1, 1]) {
      ctx.fillStyle = '#26282b';
      ctx.fillRect(-19, lado * 13 - 4.5, 38, 9);
      ctx.fillStyle = '#4a4e52';
      for (let x = -19 + desl; x < 18; x += 6) ctx.fillRect(x, lado * 13 - 4.5, 2, 9);
    }
    // Casco.
    ctx.fillStyle = ESCUROS[c.id];
    ctx.fillRect(-16, -10, 32, 20);
    ctx.fillStyle = CORES[c.id];
    ctx.fillRect(-14, -8.5, 28, 17);
    ctx.fillStyle = 'rgba(255, 255, 255, .22)';
    ctx.fillRect(-14, -8.5, 28, 4);
    // Canhão e torre.
    ctx.fillStyle = '#23262a';
    ctx.fillRect(2, -3, 23, 6);
    ctx.fillStyle = '#3a3e44';
    ctx.fillRect(21, -4, 5, 8);
    ctx.fillStyle = ESCUROS[c.id];
    ctx.beginPath(); ctx.arc(-1, 0, 8.5, 0, 7); ctx.fill();
    ctx.fillStyle = CORES[c.id];
    ctx.beginPath(); ctx.arc(-1, 0, 6.5, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, .3)';
    ctx.beginPath(); ctx.arc(-2.5, -1.5, 2.6, 0, 7); ctx.fill();
    ctx.restore();
  }

  function desenharEtiqueta(c) {
    // Por cima do tanque (no ecrã): nome e barra de vida.
    const [dx, dy] = vista.rodado ? [-30, 0] : [0, -30];
    direito(c.x + dx, c.y + dy, () => {
      ctx.font = `700 ${c.id === 0 ? 12 : 11}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round'; // sem bicos no contorno das letras
      ctx.strokeStyle = 'rgba(0, 0, 0, .65)';
      const nome = c.id === 0 ? 'TU' : c.nome;
      ctx.strokeText(nome, 0, -6);
      ctx.fillStyle = c.id === 0 ? '#fff' : '#f1ecd8';
      ctx.fillText(nome, 0, -6);
      ctx.fillStyle = 'rgba(0, 0, 0, .6)';
      ctx.fillRect(-18, -2, 36, 6);
      const v = c.vida / VIDA;
      ctx.fillStyle = v > 0.5 ? '#7ee06b' : v > 0.25 ? '#ffd23f' : '#ff5a4d';
      ctx.fillRect(-17, -1, 34 * v, 4);
      if (c.arma) {
        // A arma especial que leva, ao lado do nome.
        ctx.save();
        ctx.translate(ctx.measureText(nome).width / 2 + 10, -10);
        ctx.fillStyle = '#f2c94c';
        ctx.beginPath(); ctx.arc(0, 0, 7, 0, 7); ctx.fill();
        icone(ctx, c.arma, 11);
        ctx.restore();
      }
    });
  }

  function desenhar() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(fundo, 0, 0);
    transformar(ctx);
    // Destroços dos tanques destruídos.
    for (const d of destrocos) {
      ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.ang);
      ctx.fillStyle = 'rgba(20, 16, 10, .5)'; ctx.beginPath(); ctx.arc(0, 0, 27, 0, 7); ctx.fill();
      ctx.fillStyle = '#2b2a28'; ctx.fillRect(-18, -16, 36, 32);
      ctx.fillStyle = '#3d3a36'; ctx.fillRect(-14, -9, 28, 18);
      ctx.fillStyle = '#1c1b1a'; ctx.beginPath(); ctx.arc(-1, 0, 7, 0, 7); ctx.fill(); ctx.fillRect(2, -5, 15, 5);
      ctx.restore();
    }
    // Minas: as da tua equipa têm luz azul, as inimigas rosa (pisca quando já está armada).
    for (const m of T.minas) {
      ctx.fillStyle = '#23201c';
      ctx.beginPath(); ctx.arc(m.x, m.y, 7.5, 0, 7); ctx.fill();
      ctx.strokeStyle = '#6a655c'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(m.x, m.y, 7.5, 0, 7); ctx.stroke();
      const acesa = m.t > 0 || Math.floor(relogio * 3) % 2 === 0;
      ctx.fillStyle = !acesa ? '#3a3632' : m.equipa === 0 ? '#6fb6ff' : '#ff6f9f';
      ctx.beginPath(); ctx.arc(m.x, m.y, 3, 0, 7); ctx.fill();
    }
    // Caixas com armas especiais.
    for (const cx of T.caixas) {
      const pulso = calmo ? 1 : 1 + Math.sin(relogio * 4 + cx.x) * 0.06;
      direito(cx.x, cx.y, () => {
        ctx.scale(pulso, pulso);
        ctx.fillStyle = 'rgba(0, 0, 0, .3)';
        ctx.fillRect(-11, -9, 26, 26);
        ctx.fillStyle = '#8a5a12';
        ctx.fillRect(-13, -13, 26, 26);
        ctx.fillStyle = '#f2c94c';
        ctx.fillRect(-11, -11, 22, 22);
        ctx.fillStyle = 'rgba(255, 255, 255, .35)';
        ctx.fillRect(-11, -11, 22, 5);
        icone(ctx, cx.arma, 19);
      });
    }
    for (const c of T.tanques) if (c.vivo) desenharTanque(c);
    // O teu tanque leva um anel branco, para se encontrar depressa.
    const eu = T.tanques[0];
    if (eu.vivo && T.humano) {
      ctx.strokeStyle = 'rgba(255, 255, 255, .7)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(eu.x, eu.y, 25, 0, 7); ctx.stroke();
      ctx.setLineDash([]);
    }
    // Projéteis.
    for (const p of T.projeteis) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.ang);
      if (p.tipo === 'ricochete') {
        ctx.fillStyle = '#123a1b'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill();
        ctx.fillStyle = '#8dff7a'; ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, 7); ctx.fill();
      } else {
        const tele = p.tipo === 'teleguiado';
        ctx.fillStyle = 'rgba(255, 190, 80, .8)';
        ctx.beginPath(); ctx.moveTo(-5, -2.5); ctx.lineTo(-13 - Math.random() * 5, 0); ctx.lineTo(-5, 2.5); ctx.fill();
        ctx.fillStyle = tele ? '#e63946' : p.tipo === 'triplo' ? '#ffd23f' : '#f4f1ea';
        ctx.fillRect(-6, tele ? -3 : -2.2, tele ? 11 : 9, tele ? 6 : 4.4);
        ctx.beginPath(); ctx.moveTo(tele ? 5 : 3, tele ? -3 : -2.2); ctx.lineTo(tele ? 10 : 7, 0); ctx.lineTo(tele ? 5 : 3, tele ? 3 : 2.2); ctx.fill();
        ctx.fillStyle = '#23262a';
        ctx.fillRect(-7, tele ? -4 : -3, 2.5, tele ? 8 : 6);
      }
      ctx.restore();
    }
    // Explosões.
    for (const a of aneis) {
      const k = a.t / a.vida;
      ctx.strokeStyle = `rgba(255, 220, 150, ${0.8 * (1 - k)})`;
      ctx.lineWidth = 5 * (1 - k) + 1;
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r * (0.25 + 0.75 * k), 0, 7); ctx.stroke();
    }
    for (const p of particulas) {
      const k = p.t / p.vida;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = p.cor;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (p.cresce ? 0.6 + k : 1 - k * 0.6), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const c of T.tanques) if (c.vivo) desenharEtiqueta(c);
  }

  // ---------- Efeitos ----------
  function faiscas(x, y, n, cores, forca, r, vida) {
    if (calmo) n = Math.ceil(n / 3);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, v = forca * (0.3 + Math.random() * 0.7);
      particulas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, vida: vida * (0.6 + Math.random() * 0.6), r: r * (0.6 + Math.random() * 0.7), cor: cores[k % cores.length] });
    }
  }
  const FOGO = ['#ffd23f', '#ff8c42', '#ff5a4d', '#fff3b0'];
  function lerEventos() {
    for (const e of T.eventos) {
      if (e.t === 'tiro') { faiscas(e.x, e.y, 5, FOGO, 70, 3, 0.18); efeito('tiro'); }
      else if (e.t === 'impacto') { faiscas(e.x, e.y, 7, FOGO, 90, 3, 0.25); efeito('impacto'); }
      else if (e.t === 'ressalto') faiscas(e.x, e.y, 4, ['#8dff7a', '#fff'], 60, 2.5, 0.2);
      else if (e.t === 'mina') efeito('apanha');
      else if (e.t === 'apanha') {
        faiscas(e.x, e.y, 10, ['#f2c94c', '#fff'], 80, 3, 0.4);
        efeito('apanha');
        if (e.id === 0 && T.humano) avisar(`${ARMAS[e.arma].nome}!`, 1.1);
      } else if (e.t === 'explosao') {
        faiscas(e.x, e.y, 22, FOGO, 170, 6, 0.5);
        aneis.push({ x: e.x, y: e.y, t: 0, vida: 0.4, r: 62 });
        efeito('explosao');
      } else if (e.t === 'destruido') {
        const c = T.tanques[e.id];
        destrocos.push({ x: c.x, y: c.y, ang: c.ang });
        faiscas(e.x, e.y, 34, FOGO, 210, 8, 0.7);
        for (let k = 0; k < 8; k++) particulas.push({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, t: 0, vida: 1.1 + Math.random() * 0.6, r: 14, cor: 'rgba(40, 40, 40, .55)', cresce: true });
        aneis.push({ x: e.x, y: e.y, t: 0, vida: 0.5, r: 80 });
        efeito('explosao');
        const autor = e.autor !== null ? T.tanques[e.autor] : null;
        if (!T.humano) continue;
        if (e.id === 0) avisar(autor ? `${artigo(autor, true)} ${autor.nome} destruiu-te!` : 'Foste destruído!', 2);
        else if (autor && autor.id === 0) avisar(`Destruíste ${artigo(c)} ${c.nome}!`, 1.8);
        else avisar(autor ? `${artigo(autor, true)} ${autor.nome} destruiu ${artigo(c)} ${c.nome}!` : `${artigo(c, true)} ${c.nome} ficou pelo caminho!`, 1.8);
      }
    }
    T.eventos.length = 0;
  }
  function animar(dt) {
    relogio += dt;
    for (const p of particulas) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; }
    particulas = particulas.filter((p) => p.t < p.vida);
    for (const a of aneis) a.t += dt;
    aneis = aneis.filter((a) => a.t < a.vida);
    for (const c of T.tanques) lagartas[c.id] = (lagartas[c.id] || 0) + (c.vivo ? c.v * dt : 0);
    // Fumo dos teleguiados.
    if (!calmo) for (const p of T.projeteis) if (p.tipo === 'teleguiado' && Math.random() < 0.5) particulas.push({ x: p.x, y: p.y, vx: 0, vy: 0, t: 0, vida: 0.5, r: 4, cor: 'rgba(230, 230, 230, .5)', cresce: true });
  }

  // ---------- Som (Web Audio, sem ficheiros) ----------
  let audio = null;
  let somLigado = guardado().som !== false;
  let ultimoSom = {};
  function ligarSom() {
    if (!somLigado) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
    } catch { audio = null; }
  }
  function ruido(dur, freq, vol) {
    const n = Math.floor(audio.sampleRate * dur), buf = audio.createBuffer(1, n, audio.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const src = audio.createBufferSource(), filtro = audio.createBiquadFilter(), g = audio.createGain();
    src.buffer = buf; filtro.type = 'lowpass'; filtro.frequency.value = freq; g.gain.value = vol;
    src.connect(filtro).connect(g).connect(audio.destination);
    src.start();
  }
  function nota(f1, f2, dur, vol, tipo, atraso = 0) {
    const t = audio.currentTime + atraso, o = audio.createOscillator(), g = audio.createGain();
    o.type = tipo; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  /** Efeitos curtos: 'tiro', 'impacto', 'explosao', 'apanha', 'ronda'. */
  function efeito(tipo) {
    if (!audio || !somLigado || demo) return;
    const agora = performance.now();
    if (agora - (ultimoSom[tipo] || 0) < 40) return; // vários iguais no mesmo instante soam como um
    ultimoSom[tipo] = agora;
    try {
      if (tipo === 'tiro') { nota(300, 70, 0.14, 0.09, 'square'); ruido(0.1, 1800, 0.12); }
      else if (tipo === 'impacto') ruido(0.09, 2600, 0.1);
      else if (tipo === 'explosao') { ruido(0.6, 700, 0.5); nota(110, 35, 0.4, 0.2, 'sawtooth'); }
      else if (tipo === 'apanha') { nota(660, 660, 0.08, 0.08, 'sine'); nota(990, 990, 0.12, 0.08, 'sine', 0.08); }
      else if (tipo === 'ronda') { nota(440, 440, 0.12, 0.08, 'triangle'); nota(660, 660, 0.2, 0.08, 'triangle', 0.13); }
    } catch { /* sem som */ }
  }
  function mostrarSom() {
    $('btn-som').textContent = somLigado ? '🔊' : '🔇';
    $('btn-som').setAttribute('aria-label', somLigado ? 'Desligar o som' : 'Ligar o som');
  }

  // ---------- Painel ----------
  const textos = {};
  function por(id, texto) { if (textos[id] !== texto) { textos[id] = texto; $(id).textContent = texto; } }
  function grande(texto) {
    if (textos.grande === texto) return;
    textos.grande = texto;
    const el = $('hud-grande');
    el.textContent = texto;
    el.className = 'hud-grande frase';
    if (texto && !calmo) { void el.offsetWidth; el.classList.add('entra'); }
  }
  function avisar(texto, segundos) { aviso = { texto, ate: relogio + segundos }; }
  function painel() {
    por('hud-rondas', `${T.rondas[0]} – ${T.rondas[1]}`);
    const eu = T.tanques[0];
    por('hud-arma', eu.arma ? `${ARMAS[eu.arma].nome} ×${eu.municao}` : 'Míssil');
    const chave = T.tanques.map((c) => Math.ceil(c.vida)).join();
    if (textos.ordem !== chave) {
      textos.ordem = chave;
      $('hud-tanques').replaceChildren(...T.tanques.map((c) => {
        const li = document.createElement('li');
        li.className = `${c.id === 0 ? 'meu' : ''}${c.vivo ? '' : ' tq-fora'}`;
        const cor = document.createElement('i');
        cor.style.background = CORES[c.id];
        const vida = document.createElement('span');
        vida.className = 'tq-vida';
        const barra = document.createElement('b');
        barra.style.width = `${c.vida}%`;
        barra.style.background = c.vida > 50 ? '#7ee06b' : c.vida > 25 ? '#ffd23f' : '#ff5a4d';
        vida.append(barra);
        li.append(cor, document.createTextNode(c.nome), vida);
        return li;
      }));
    }
    const sub = T.tempo > TEMPO_MAX && estado === 'jogo' ? 'Morte súbita!' : '';
    if (estado === 'jogo') grande(aviso.ate > relogio ? aviso.texto : sub);
  }

  // ---------- Partida ----------
  function entrarNaRonda() {
    estado = 'entrada';
    espera = 1.6;
    particulas = []; aneis = []; destrocos = []; lagartas = [];
    aviso = { texto: '', ate: 0 };
    desenharFundo();
    grande(`Ronda ${T.ronda} · ${MAPAS[T.mapa].nome}`);
    efeito('ronda');
  }
  function comecar(rondas) {
    novaPartida({ humano: !demo, rondas });
    entrarNaRonda();
  }
  function acabar() {
    estado = 'fim';
    grande('');
    if (demo) return;
    const ganhei = T.rondas[0] > T.rondas[1];
    const d = guardado();
    guardar({ jogos: [0, 0], vitorias: (d.vitorias | 0) + (ganhei ? 1 : 0), derrotas: (d.derrotas | 0) + (ganhei ? 0 : 1) });
    const maior = Math.max(1, ...T.estat.map((e) => e.dano));
    const ordem = T.tanques.map((c) => ({ c, e: T.estat[c.id] })).sort((a, b) => b.e.dano - a.e.dano);
    mostrarFim({
      estado: ganhei ? 'campeao' : 'derrota',
      titulo: ganhei ? 'A vossa equipa ganhou!' : 'Ganharam elas',
      etiqueta: `Tu e o Duarte ${T.rondas[0]} – ${T.rondas[1]} Isabel e Madalena`,
      linhas: ordem.map(({ c, e }) => ({
        nome: c.nome, eu: c.id === 0, etiqueta: `${e.abates} 💥`, mais: e.abates,
        total: Math.round(e.dano), barra: (e.dano / maior) * 100,
      })),
      texto: 'À direita, o dano que cada tanque causou; 💥 são os tanques que destruiu.',
      botao: 'Jogar outra vez',
    });
  }

  function comandos() {
    return { roda: (teclas.dir ? 1 : 0) - (teclas.esq ? 1 : 0), anda: (teclas.cima ? 1 : 0) - (teclas.baixo ? 1 : 0), fogo: teclas.fogo };
  }

  let tAnt = 0, acum = 0;
  function quadro(agora) {
    requestAnimationFrame(quadro);
    const dt = Math.min(0.05, (agora - tAnt) / 1000 || 0);
    tAnt = agora;
    if (!document.querySelector('dialog[open]')) {
      if (estado === 'entrada') {
        if ((espera -= dt) <= 0) { estado = 'jogo'; grande(''); }
      } else if (estado === 'jogo') {
        acum += dt;
        while (acum >= DT && estado === 'jogo') {
          acum -= DT;
          passo(comandos());
          lerEventos();
          if (T.fimRonda) {
            estado = 'fimRonda';
            espera = 2.6;
            if (!demo) guardar({ jogos: T.fim ? [0, 0] : T.rondas });
            grande(T.vencedor === null ? 'Empate!' : T.fim ? (T.vencedor === 0 ? 'Vitória!' : 'Derrota…') : T.vencedor === 0 ? 'Ronda para vocês!' : 'Ronda para elas!');
            efeito('ronda');
          }
        }
      } else if (estado === 'fimRonda') {
        if ((espera -= dt) <= 0) {
          if (T.fim) acabar();
          else { novaRonda(); entrarNaRonda(); }
        }
      }
      animar(dt);
    }
    desenhar();
    painel();
  }

  // ---------- Comandos: setas (ou WASD) e espaço; em ecrãs táteis, os botões ----------
  const MAPA = { ArrowUp: 'cima', ArrowDown: 'baixo', ArrowLeft: 'esq', ArrowRight: 'dir', w: 'cima', s: 'baixo', a: 'esq', d: 'dir', ' ': 'fogo' };
  const tecla = (e, valor) => {
    const k = MAPA[e.key] ?? MAPA[e.key.toLowerCase()] ?? (e.code === 'Space' ? 'fogo' : undefined);
    if (!k || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (valor) { ligarSom(); if (k === 'fogo') document.activeElement?.blur?.(); } // para o espaço não «clicar» num botão da barra
    teclas[k] = valor;
  };
  addEventListener('keydown', (e) => tecla(e, true));
  addEventListener('keyup', (e) => tecla(e, false));
  addEventListener('blur', () => { for (const k of Object.keys(teclas)) teclas[k] = false; });
  for (const b of document.querySelectorAll('.toques button')) {
    const k = b.dataset.tecla;
    const largar = () => { teclas[k] = false; b.classList.remove('ativo'); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); ligarSom(); b.setPointerCapture?.(e.pointerId); teclas[k] = true; b.classList.add('ativo'); });
    b.addEventListener('pointerup', largar);
    b.addEventListener('pointercancel', largar);
    b.addEventListener('lostpointercapture', largar);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  $('btn-regras').addEventListener('click', () => $('dlg-regras').showModal());
  $('btn-novo').addEventListener('click', () => { if (!demo) guardar({ jogos: [0, 0] }); comecar(); });
  $('btn-som').addEventListener('click', () => {
    somLigado = !somLigado;
    guardar({ som: somLigado });
    mostrarSom();
    if (somLigado) ligarSom();
  });
  mostrarSom();
  $('fim-btn').addEventListener('click', () => { $('dlg-fim').close(); comecar(); });
  $('dlg-fim').addEventListener('cancel', (e) => { e.preventDefault(); $('fim-btn').click(); });

  // ?demo=1 põe os quatro tanques em automático; &t=S adianta S segundos e &mapa=N escolhe o campo
  // (para capturas de ecrã). &arma=nome dá essa arma ao tanque 0.
  const args = new URLSearchParams(location.search);
  demo = args.has('demo');
  new ResizeObserver(medir).observe(tela.parentElement);
  if (demo) {
    novaPartida({ humano: false, mapa: args.has('mapa') ? Number(args.get('mapa')) % MAPAS.length : null });
    if (ARMAS[args.get('arma')]) { T.tanques[0].arma = args.get('arma'); T.tanques[0].municao = ARMAS[args.get('arma')].municao; }
    entrarNaRonda();
    const n = Math.round((Number(args.get('t')) || 0) / DT);
    if (n > 0) { estado = 'jogo'; grande(''); }
    for (let k = 0; k < n && !T.fimRonda; k++) { passo(); lerEventos(); animar(DT); }
  } else {
    const jogos = guardado().jogos;
    const valido = Array.isArray(jogos) && jogos.length === 2 && jogos.every((j) => Number.isInteger(j) && j >= 0 && j < RONDAS_META);
    comecar(valido ? jogos : undefined);
  }
  medir();
  requestAnimationFrame(quadro);
})();
