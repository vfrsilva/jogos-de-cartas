'use strict';

/* Jetpack: atravessar grutas a voar, só com um botão. Enquanto se carrega, o jetpack empurra para
   cima e para a frente; ao largar, a gravidade puxa para baixo e perde-se velocidade para a frente.
   Motor a passo fixo, sem DOM; a interface vem no fundo do ficheiro. */

// ====================================================================
// Motor
// ====================================================================

const ALT = 600;            // altura do mundo, em px
const DT = 1 / 120;
const RAIO = 15;            // círculo de choque do explorador
const GRAVIDADE = 900;      // px/s²
const IMPULSO = 1900;       // aceleração para cima com o jetpack ligado (antes de descontar a gravidade)
const V_SUBIR = 360;        // velocidades verticais máximas
const V_CAIR = 540;
const V_FRENTE = 270;       // velocidade máxima para a frente
const ACEL = 330;           // aceleração para a frente com o jetpack ligado
const ARRASTO = 1.3;        // fração da velocidade para a frente perdida por segundo, com o jetpack desligado
const ATRITO = 5;           // o mesmo, a arrastar os pés no chão
const VIDAS = 3;
const TOQUE = 4;             // px que o explorador pode encostar à rocha sem perder uma vida
const PASSO_X = 40;         // distância entre amostras do teto e do chão
const PARTIDA = 120;        // x onde se começa
const CHEGADA = 140;        // a saída fica a esta distância do fim do mundo

/** Mundos: comp = comprimento; folga = altura livre [mínima, máxima]; espinhos = perigos por 1000 px;
    lava e morcegos = peso desses perigos no sorteio (0 = não há). */
const MUNDOS = [
  { id: 'cristal', nome: 'Gruta de Cristal', desc: 'Larga e calma: boa para aprender a voar.', comp: 8000, folga: [255, 335], perigos: 2.6, lava: 0, morcegos: 0, semente: 11 },
  { id: 'lava', nome: 'Gruta de Lava', desc: 'Há lagos de lava no chão e a gruta é mais apertada.', comp: 10500, folga: [230, 310], perigos: 3.1, lava: 2, morcegos: 0, semente: 23 },
  { id: 'gelo', nome: 'Gruta Gelada', desc: 'Mais apertada, com lagos gelados e morcegos.', comp: 13000, folga: [205, 285], perigos: 3.5, lava: 1, morcegos: 2, semente: 37 },
];

/** Estado. teto/chao: alturas de PASSO_X em PASSO_X px. espinhos: { x, lado, comp, larg }.
    lagos: { x1, x2, nivel }. morcegos: { x, y0, amp, vel, fase }. gemas: { x, y, apanhada }.
    postos: x das lanternas onde se renasce. eventos: o que aconteceu no passo (a interface lê e esvazia). */
const J = { mundo: 0, teto: [], chao: [], espinhos: [], lagos: [], morcegos: [], gemas: [], postos: [], posto: 0,
  x: 0, y: 0, vx: 0, vy: 0, noChao: true, pousado: true, jato: false, vidas: VIDAS, apanhadas: 0, tempo: 0, relogio: 0, partiu: false,
  morto: false, fim: null, humano: true, eventos: [] };

/** Números pseudo-aleatórios com semente: cada gruta é sempre igual. */
function sorteio(semente) {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function amostra(lista, x) {
  const p = Math.max(0, Math.min(lista.length - 1.001, x / PASSO_X)), i = Math.floor(p);
  return lista[i] + (lista[i + 1] - lista[i]) * (p - i);
}
const teto = (x) => amostra(J.teto, x);
const chao = (x) => amostra(J.chao, x);

/** Constrói a gruta: teto e chão ondulados, e depois os perigos, as gemas e as lanternas. */
function gerar(m) {
  const rnd = sorteio(m.semente);
  const n = Math.ceil(m.comp / PASSO_X) + 2;
  const teto_ = new Array(n), chao_ = new Array(n);
  // Pontos-chave (centro e folga) de 240 em 400 px, ligados por curvas suaves.
  const chaves = [{ x: 0, c: 300, g: 340 }, { x: 440, c: 300, g: 340 }];
  for (let x = 440; x < m.comp - 420;) {
    x += 240 + rnd() * 160;
    const g = m.folga[0] + rnd() * (m.folga[1] - m.folga[0]);
    const ant = chaves[chaves.length - 1].c;
    const c = Math.max(g / 2 + 45, Math.min(ALT - g / 2 - 45, ant + (rnd() - 0.5) * 300));
    chaves.push({ x, c, g });
  }
  chaves.push({ x: m.comp - 300, c: 300, g: 330 }, { x: m.comp + 2 * PASSO_X, c: 300, g: 330 });
  let k = 0;
  for (let i = 0; i < n; i++) {
    const x = i * PASSO_X;
    while (k < chaves.length - 2 && chaves[k + 1].x <= x) k++;
    const a = chaves[k], b = chaves[k + 1];
    const f = Math.max(0, Math.min(1, (x - a.x) / (b.x - a.x))), s = (1 - Math.cos(f * Math.PI)) / 2;
    const c = a.c + (b.c - a.c) * s, g = a.g + (b.g - a.g) * s;
    teto_[i] = c - g / 2 + (rnd() - 0.5) * 12;
    chao_[i] = c + g / 2 + (rnd() - 0.5) * 12;
  }
  Object.assign(J, { teto: teto_, chao: chao_, espinhos: [], lagos: [], morcegos: [], gemas: [], postos: [] });
  // Lanternas: de 1500 em 1500 px, mais ou menos; à volta delas não há perigos.
  const nPostos = Math.round(m.comp / 1500);
  for (let p = 0; p < nPostos; p++) J.postos.push(p === 0 ? PARTIDA : Math.round((p * (m.comp - 400)) / nPostos / PASSO_X) * PASSO_X);
  const pertoDePosto = (x1, x2) => J.postos.some((p) => x2 > p - 190 && x1 < p + 230);
  // Perigos, da esquerda para a direita, com espaço entre eles para manobrar.
  const espaco = 1000 / m.perigos;
  for (let x = 620; x < m.comp - 520;) {
    const sorte = rnd() * (3 + m.lava + m.morcegos);
    if (sorte < 3) {
      // Espinhos: no teto, no chão ou um de cada lado; fica sempre espaço para passar.
      const livre = chao(x) - teto(x), maximo = livre - 140;
      const lado = rnd() < 0.42 ? 'teto' : rnd() < 0.72 ? 'chao' : 'ambos';
      if (maximo > 45 && !pertoDePosto(x - 30, x + 30)) {
        const comp = Math.min(maximo, 55 + rnd() * 75), larg = 34 + rnd() * 16;
        if (lado === 'ambos') {
          const cima = Math.max(26, comp * (0.3 + rnd() * 0.4));
          J.espinhos.push({ x, lado: 'teto', comp: cima, larg }, { x, lado: 'chao', comp: Math.max(26, comp - cima), larg });
        } else J.espinhos.push({ x, lado, comp, larg });
      }
      x += espaco * (0.75 + rnd() * 0.6);
    } else if (sorte < 3 + m.lava) {
      // Lago: o chão fica plano e quem lhe toca perde uma vida.
      const comp = 130 + rnd() * 100, x1 = Math.round(x / PASSO_X) * PASSO_X, x2 = x1 + Math.round(comp / PASSO_X) * PASSO_X;
      if (!pertoDePosto(x1 - 40, x2 + 40)) {
        let nivel = 0;
        for (let i = x1 / PASSO_X; i <= x2 / PASSO_X; i++) nivel = Math.max(nivel, J.chao[i]);
        nivel = Math.min(nivel, ALT - 30);
        for (let i = x1 / PASSO_X; i <= x2 / PASSO_X; i++) J.chao[i] = nivel;
        J.lagos.push({ x1, x2, nivel });
      }
      x = x2 + espaco * (0.8 + rnd() * 0.5);
    } else {
      // Morcego: sobe e desce no mesmo sítio.
      if (!pertoDePosto(x - 40, x + 40)) {
        const livre = chao(x) - teto(x);
        J.morcegos.push({ x, y0: (chao(x) + teto(x)) / 2, amp: livre / 2 - 48, vel: 1.5 + rnd() * 0.8, fase: rnd() * 6.283 });
      }
      x += espaco * (0.9 + rnd() * 0.5);
    }
  }
  // Gemas: pelo caminho livre, de 190 em 190 px.
  for (let x = 420; x < m.comp - 380; x += 190) {
    if (J.morcegos.some((b) => Math.abs(b.x - x) < 50)) continue;
    const [de, ate] = corredor(x, 26);
    if (ate - de < 30) continue;
    J.gemas.push({ x, y: de + (ate - de) * (0.25 + rnd() * 0.5), apanhada: false });
  }
}

/** Faixa livre [de cima, de baixo] na coluna x, com `margem` px de distância ao teto, ao chão, aos
    espinhos e aos lagos (os morcegos não contam: mexem-se). */
function corredor(x, margem) {
  let de = teto(x) + margem, ate = chao(x) - margem;
  for (const e of J.espinhos) {
    const dx = Math.abs(x - e.x), meia = e.larg / 2 + margem;
    if (dx >= meia) continue;
    const alcance = e.comp * (1 - dx / meia) + margem;
    if (e.lado === 'teto') de = Math.max(de, teto(e.x) + alcance);
    else ate = Math.min(ate, chao(e.x) - alcance);
  }
  for (const l of J.lagos) if (x > l.x1 - margem && x < l.x2 + margem) ate = Math.min(ate, l.nivel - margem - 14);
  return [de, ate];
}

function novoMundo(i = 0, opcoes = {}) {
  const m = MUNDOS[i] || MUNDOS[0];
  gerar(m);
  Object.assign(J, { mundo: MUNDOS.indexOf(m), posto: 0, vidas: VIDAS, apanhadas: 0, tempo: 0, relogio: 0, partiu: false,
    morto: false, fim: null, humano: opcoes.humano !== false, eventos: [] });
  pousar(PARTIDA);
  return J;
}

function pousar(x) {
  Object.assign(J, { x, y: chao(x) - RAIO, vx: 0, vy: 0, noChao: true, pousado: true, jato: false });
}

/** Depois de perder uma vida: volta à última lanterna acesa. */
function renascer() {
  if (!J.morto || J.fim) return;
  J.morto = false;
  pousar(J.postos[J.posto]);
}

function morrer(causa) {
  J.vidas--;
  J.morto = true;
  J.jato = false;
  J.eventos.push({ t: 'morte', causa, x: J.x, y: J.y });
  if (J.vidas <= 0) J.fim = 'perdeu';
}

const alturaMorcego = (b) => b.y0 + b.amp * Math.sin(J.relogio * b.vel + b.fase);

/** Um passo (1/120 s). `carregado`: o botão do jetpack está em baixo? */
function passo(carregado) {
  J.relogio += DT; // os morcegos nunca param
  if (J.fim || J.morto) return;
  if (!J.humano) carregado = pilotar();
  if (carregado) J.partiu = true;
  if (J.partiu) J.tempo += DT;
  J.jato = !!carregado;
  if (carregado) {
    J.vy -= IMPULSO * DT;
    J.vx = Math.min(V_FRENTE, J.vx + ACEL * DT);
  } else {
    J.vx -= J.vx * (J.noChao ? ATRITO : ARRASTO) * DT;
    if (J.vx < 1) J.vx = 0;
  }
  J.vy = Math.max(-V_SUBIR, Math.min(V_CAIR, J.vy + GRAVIDADE * DT));
  J.x += J.vx * DT;
  J.y += J.vy * DT;
  // Teto e chão são rocha e tocar-lhes custa uma vida. Só é seguro o chão onde se parte ou renasce
  // (`pousado`), até levantar voo. Dá-se uma pequena folga (TOQUE) para não ser injusto.
  J.noChao = false;
  const c = chao(J.x) - RAIO, t = teto(J.x) + RAIO;
  if (J.pousado) {
    if (J.y >= c) { J.y = c; if (J.vy > 0) J.vy = 0; J.noChao = true; }
    else if (J.y < c - TOQUE) J.pousado = false;
  } else {
    if (J.y > c + TOQUE) { J.y = c + TOQUE; return morrer('chao'); }
    if (J.y < t - TOQUE) { J.y = t - TOQUE; return morrer('teto'); }
  }
  // Perigos: espinhos, lagos e morcegos.
  for (const e of J.espinhos) {
    const dx = Math.abs(J.x - e.x), meia = e.larg / 2 + RAIO * 0.55;
    if (dx >= meia) continue;
    const alcance = e.comp * (1 - dx / meia) + RAIO * 0.5;
    if (e.lado === 'teto' ? J.y - teto(e.x) < alcance : chao(e.x) - J.y < alcance) return morrer('espinho');
  }
  for (const l of J.lagos) if (J.x > l.x1 && J.x < l.x2 && J.y + RAIO >= l.nivel - 5) return morrer('lago');
  for (const b of J.morcegos) if (Math.abs(b.x - J.x) < 40 && Math.hypot(b.x - J.x, alturaMorcego(b) - J.y) < RAIO * 0.7 + 12) return morrer('morcego');
  for (const g of J.gemas) {
    if (g.apanhada || Math.abs(g.x - J.x) > 40 || Math.hypot(g.x - J.x, g.y - J.y) > RAIO + 13) continue;
    g.apanhada = true;
    J.apanhadas++;
    J.eventos.push({ t: 'gema', x: g.x, y: g.y });
  }
  while (J.posto + 1 < J.postos.length && J.x >= J.postos[J.posto + 1]) { J.posto++; J.eventos.push({ t: 'posto', x: J.postos[J.posto] }); }
  if (J.x >= MUNDOS[J.mundo].comp - CHEGADA) { J.fim = 'ganhou'; J.jato = false; J.eventos.push({ t: 'saida' }); }
}

/** Piloto automático (demonstração e simulação): aponta ao meio do caminho livre que tem à frente. */
function pilotar() {
  let de = -Infinity, ate = Infinity;
  for (let d = -10; d <= 120; d += 10) {
    const [a, b] = corredor(J.x + d, RAIO + 8);
    de = Math.max(de, a); ate = Math.min(ate, b);
  }
  if (de > ate) { const meio = (de + ate) / 2; de = ate = meio; }
  // Morcegos à frente: passa pelo lado (por cima ou por baixo) onde vai haver mais espaço.
  for (const b of J.morcegos) {
    const d = b.x - J.x;
    if (d < -30 || d > 170) continue;
    const quando = Math.max(0, d) / Math.max(120, J.vx);
    const yb = b.y0 + b.amp * Math.sin((J.relogio + quando) * b.vel + b.fase);
    if (yb - 50 - de > ate - (yb + 50)) ate = Math.min(ate, yb - 50); else de = Math.max(de, yb + 50);
    if (de > ate) { const meio = (de + ate) / 2; de = ate = meio; }
  }
  const alvo = de + (ate - de) * 0.55;
  return J.y + J.vy * 0.16 > alvo;
}

if (typeof module !== 'undefined') {
  module.exports = { J, MUNDOS, ALT, DT, RAIO, VIDAS, PARTIDA, CHEGADA, PASSO_X, novoMundo, passo, renascer, pilotar, corredor, teto, chao, alturaMorcego };
}

// ====================================================================
// Interface
// ====================================================================

if (typeof document !== 'undefined') (() => {
  const $ = (id) => document.getElementById(id);
  const tela = $('tela');
  const ctx = tela.getContext('2d');
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Cores de cada gruta: fundo, rocha, aresta da rocha, espinhos, lago, gemas. */
  const TEMAS = [
    { fundo: ['#0d1030', '#1a1f52'], longe: '#161a45', rocha: ['#2d3270', '#151838'], aresta: '#6f7bd6', espinho: ['#f3e9ff', '#9d7bff'], lago: ['#ffb347', '#ff5a2a'], gema: '#6ef0ff', luz: 'rgba(140, 170, 255, .16)' },
    { fundo: ['#1c0a08', '#3a140c'], longe: '#2a0f0a', rocha: ['#4a2418', '#1e0d08'], aresta: '#b0613a', espinho: ['#ffe9c9', '#d9793a'], lago: ['#ffd23f', '#ff4a1c'], gema: '#ffe45c', luz: 'rgba(255, 150, 80, .16)' },
    { fundo: ['#06202c', '#0d3a4c'], longe: '#0a2c3b', rocha: ['#1f5a70', '#0b2a38'], aresta: '#9be3f5', espinho: ['#ffffff', '#8fd8f0'], lago: ['#bff3ff', '#3aa6d9'], gema: '#ff8fd0', luz: 'rgba(160, 230, 255, .16)' },
  ];
  let W = 0, H = 0, dpr = 1;
  let estado = 'espera';     // 'espera' (parado, à espera do botão) | 'voo' | 'caiu' (pausa depois de perder uma vida) | 'fim'
  let pausa = 0;
  let carregado = false;
  let camX = 0;
  let particulas = [];       // { x, y, vx, vy, t, vida, r, cor, cresce }
  let demo = false;
  let relogio = 0;
  let inclina = 0;

  const guardado = () => { try { return JSON.parse(localStorage.getItem('jetpack-v1')) || {}; } catch { return {}; } };
  const guardar = (novo) => { try { localStorage.setItem('jetpack-v1', JSON.stringify({ ...guardado(), ...novo })); } catch { /* sem armazenamento */ } };
  const tempoTxt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

  function medir() {
    const caixa = tela.parentElement.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(50, caixa.width);
    H = Math.max(50, caixa.height);
    tela.width = Math.round(W * dpr);
    tela.height = Math.round(H * dpr);
  }
  /** Vista: a gruta enche a altura da janela; em ecrãs estreitos encolhe para se verem pelo menos 540 px em frente. */
  const vista = () => {
    const a = Math.min(H / ALT, W / 540);
    return { a, larg: W / a, oy: (H - ALT * a) / 2 };
  };

  // ---------- Desenho ----------
  function rocha(v, tema, lista, cima) {
    const i0 = Math.max(0, Math.floor(camX / PASSO_X) - 1), i1 = Math.min(lista.length - 1, Math.ceil((camX + v.larg) / PASSO_X) + 1);
    const longe = cima ? -ALT : 2 * ALT;
    ctx.beginPath();
    ctx.moveTo(i0 * PASSO_X, longe);
    for (let i = i0; i <= i1; i++) ctx.lineTo(i * PASSO_X, lista[i]);
    ctx.lineTo(i1 * PASSO_X, longe);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, cima ? -40 : ALT + 40, 0, cima ? ALT * 0.36 : ALT * 0.64);
    g.addColorStop(0, tema.rocha[1]); g.addColorStop(1, tema.rocha[0]);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.beginPath();
    for (let i = i0; i <= i1; i++) ctx.lineTo(i * PASSO_X, lista[i]);
    ctx.strokeStyle = tema.aresta;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  function explorador() {
    ctx.save();
    ctx.translate(J.x, J.y);
    ctx.rotate(inclina);
    // Chama do jetpack.
    if (J.jato) {
      const c = 16 + Math.random() * 12;
      ctx.fillStyle = '#ff8c42';
      ctx.beginPath(); ctx.moveTo(-17, 8); ctx.lineTo(-12, 8 + c); ctx.lineTo(-7, 8); ctx.fill();
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath(); ctx.moveTo(-15, 8); ctx.lineTo(-12, 8 + c * 0.55); ctx.lineTo(-9, 8); ctx.fill();
    }
    // Jetpack às costas.
    ctx.fillStyle = '#5d6672';
    ctx.fillRect(-18, -9, 10, 18);
    ctx.fillStyle = '#8b96a5';
    ctx.fillRect(-18, -9, 10, 5);
    ctx.fillStyle = '#e63946';
    ctx.fillRect(-17, 7, 8, 3);
    // Pernas (a baloiçar no ar, direitas no chão).
    const balanco = J.noChao ? 0 : Math.sin(relogio * 9) * 0.25 + 0.35;
    ctx.strokeStyle = '#2b3a67'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-3, 7); ctx.lineTo(-3 - Math.sin(balanco) * 8, 15); ctx.moveTo(3, 7); ctx.lineTo(3 - Math.sin(balanco * 0.6) * 8, 15); ctx.stroke();
    // Corpo.
    ctx.fillStyle = '#ff9f1c';
    ctx.beginPath(); ctx.roundRect(-9, -8, 17, 17, 5); ctx.fill();
    ctx.fillStyle = '#e07f00';
    ctx.fillRect(-9, 2, 17, 3);
    // Braço.
    ctx.strokeStyle = '#ff9f1c'; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(1, -3); ctx.lineTo(9, 2); ctx.stroke();
    // Cabeça com capacete e viseira.
    ctx.fillStyle = '#f4f1ea';
    ctx.beginPath(); ctx.arc(1, -14, 9, 0, 7); ctx.fill();
    ctx.fillStyle = '#1d3557';
    ctx.beginPath(); ctx.roundRect(1, -18, 9, 8, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, .55)';
    ctx.fillRect(4, -17, 4, 2);
    ctx.restore();
  }

  function desenhar() {
    const tema = TEMAS[J.mundo], v = vista(), m = MUNDOS[J.mundo];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const fundo = ctx.createLinearGradient(0, 0, 0, H);
    fundo.addColorStop(0, tema.fundo[0]); fundo.addColorStop(0.5, tema.fundo[1]); fundo.addColorStop(1, tema.fundo[0]);
    ctx.fillStyle = fundo;
    ctx.fillRect(0, 0, W, H);
    // Fundo distante: colunas e estalactites a passar mais devagar.
    ctx.save();
    ctx.translate(0, v.oy);
    ctx.scale(v.a, v.a);
    ctx.fillStyle = tema.longe;
    const dx = camX * 0.35;
    for (let k = Math.floor(dx / 130) - 1; k < (dx + v.larg) / 130 + 1; k++) {
      const s = Math.sin(k * 12.9898) * 43758.5453, r1 = s - Math.floor(s), r2 = (s * 7.31) - Math.floor(s * 7.31);
      const x = k * 130 - dx + r1 * 60, larg = 26 + r2 * 46;
      ctx.beginPath(); ctx.moveTo(x - larg, -200); ctx.lineTo(x, 110 + r1 * 190); ctx.lineTo(x + larg, -200); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 65 - larg, ALT + 200); ctx.lineTo(x + 65, ALT - 110 - r2 * 170); ctx.lineTo(x + 65 + larg, ALT + 200); ctx.fill();
    }
    ctx.translate(-camX, 0);

    // Saída: um clarão ao fundo.
    const xs = m.comp - CHEGADA;
    if (xs < camX + v.larg + 300) {
      const luz = ctx.createLinearGradient(xs - 260, 0, xs + 60, 0);
      luz.addColorStop(0, 'rgba(255, 250, 220, 0)'); luz.addColorStop(1, 'rgba(255, 250, 220, .95)');
      ctx.fillStyle = luz;
      ctx.fillRect(xs - 260, -ALT, 520 + m.comp, 3 * ALT);
    }
    // Lagos (antes da rocha, que lhes tapa as bordas).
    for (const l of J.lagos) {
      if (l.x2 < camX - 50 || l.x1 > camX + v.larg + 50) continue;
      const g = ctx.createLinearGradient(0, l.nivel - 16, 0, l.nivel + 40);
      g.addColorStop(0, tema.lago[0]); g.addColorStop(1, tema.lago[1]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(l.x1 - 6, l.nivel + 60);
      for (let x = l.x1 - 6; x <= l.x2 + 6; x += 8) ctx.lineTo(x, l.nivel - 11 + Math.sin(x * 0.09 + relogio * 3) * 2.5);
      ctx.lineTo(l.x2 + 6, l.nivel + 60);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, .5)';
      for (let k = 0; k < 4; k++) {
        const f = (relogio * 0.5 + k * 0.27 + l.x1 * 0.01) % 1, x = l.x1 + 14 + ((k * 53 + l.x1) % (l.x2 - l.x1 - 28));
        ctx.beginPath(); ctx.arc(x, l.nivel - 10 - f * 16, 2.5 * (1 - f), 0, 7); ctx.fill();
      }
    }
    rocha(v, tema, J.teto, true);
    rocha(v, tema, J.chao, false);
    // O chão dos lagos por cima da rocha: uma faixa a brilhar.
    for (const l of J.lagos) {
      if (l.x2 < camX - 50 || l.x1 > camX + v.larg + 50) continue;
      const g = ctx.createLinearGradient(0, l.nivel - 12, 0, l.nivel + 26);
      g.addColorStop(0, tema.lago[0]); g.addColorStop(1, tema.lago[1]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.nivel + 26);
      for (let x = l.x1; x <= l.x2; x += 8) ctx.lineTo(x, l.nivel - 9 + Math.sin(x * 0.09 + relogio * 3) * 2.5);
      ctx.lineTo(l.x2, l.nivel + 26);
      ctx.fill();
      // Clarão por cima do lago, a desfazer-se para cima.
      const brilho = ctx.createLinearGradient(0, l.nivel - 90, 0, l.nivel - 8);
      brilho.addColorStop(0, 'rgba(255, 255, 255, 0)'); brilho.addColorStop(1, tema.lago[0]);
      ctx.fillStyle = brilho;
      ctx.globalAlpha = 0.28;
      ctx.beginPath(); ctx.ellipse((l.x1 + l.x2) / 2, l.nivel - 8, (l.x2 - l.x1) / 2, 82, 0, Math.PI, 2 * Math.PI); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Espinhos.
    for (const e of J.espinhos) {
      if (e.x < camX - 60 || e.x > camX + v.larg + 60) continue;
      const cima = e.lado === 'teto', base = cima ? teto(e.x) - 14 : chao(e.x) + 14, ponta = cima ? teto(e.x) + e.comp : chao(e.x) - e.comp;
      const g = ctx.createLinearGradient(e.x - e.larg / 2, 0, e.x + e.larg / 2, 0);
      g.addColorStop(0, tema.espinho[0]); g.addColorStop(1, tema.espinho[1]);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(e.x - e.larg / 2, base); ctx.lineTo(e.x, ponta); ctx.lineTo(e.x + e.larg / 2, base); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, .45)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, .5)';
      ctx.beginPath(); ctx.moveTo(e.x - e.larg * 0.3, base); ctx.lineTo(e.x, ponta); ctx.lineTo(e.x - e.larg * 0.1, base); ctx.fill();
    }
    // Lanternas: acesas as que já foram alcançadas.
    J.postos.forEach((x, k) => {
      if (x < camX - 60 || x > camX + v.larg + 60) return;
      const y = chao(x), acesa = k <= J.posto;
      ctx.fillStyle = '#3b2a1a';
      ctx.fillRect(x - 2.5, y - 46, 5, 50);
      ctx.fillStyle = acesa ? '#ffd23f' : '#5a554c';
      ctx.beginPath(); ctx.roundRect(x - 8, y - 62, 16, 18, 4); ctx.fill();
      ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = 2; ctx.stroke();
      if (acesa) {
        const h = ctx.createRadialGradient(x, y - 53, 2, x, y - 53, 70);
        h.addColorStop(0, 'rgba(255, 220, 110, .45)'); h.addColorStop(1, 'rgba(255, 220, 110, 0)');
        ctx.fillStyle = h;
        ctx.beginPath(); ctx.arc(x, y - 53, 70, 0, 7); ctx.fill();
      }
    });
    // Gemas.
    for (const g of J.gemas) {
      if (g.apanhada || g.x < camX - 30 || g.x > camX + v.larg + 30) continue;
      const y = g.y + (calmo ? 0 : Math.sin(relogio * 3 + g.x * 0.05) * 3);
      ctx.fillStyle = tema.gema;
      ctx.globalAlpha = 0.25;
      ctx.beginPath(); ctx.arc(g.x, y, 15, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.moveTo(g.x, y - 10); ctx.lineTo(g.x + 8, y); ctx.lineTo(g.x, y + 10); ctx.lineTo(g.x - 8, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, .7)';
      ctx.beginPath(); ctx.moveTo(g.x, y - 10); ctx.lineTo(g.x + 8, y); ctx.lineTo(g.x, y - 2); ctx.closePath(); ctx.fill();
    }
    // Morcegos.
    for (const b of J.morcegos) {
      if (b.x < camX - 60 || b.x > camX + v.larg + 60) continue;
      const y = alturaMorcego(b), asa = Math.sin(relogio * 14 + b.fase) * 9;
      ctx.fillStyle = '#2a1b3d';
      ctx.beginPath(); ctx.moveTo(b.x - 6, y); ctx.quadraticCurveTo(b.x - 16, y - 12 - asa, b.x - 26, y - asa * 0.6); ctx.quadraticCurveTo(b.x - 16, y + 2, b.x - 6, y + 5); ctx.fill();
      ctx.beginPath(); ctx.moveTo(b.x + 6, y); ctx.quadraticCurveTo(b.x + 16, y - 12 - asa, b.x + 26, y - asa * 0.6); ctx.quadraticCurveTo(b.x + 16, y + 2, b.x + 6, y + 5); ctx.fill();
      ctx.beginPath(); ctx.arc(b.x, y, 9, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(b.x - 7, y - 5); ctx.lineTo(b.x - 5, y - 14); ctx.lineTo(b.x - 1, y - 7); ctx.moveTo(b.x + 7, y - 5); ctx.lineTo(b.x + 5, y - 14); ctx.lineTo(b.x + 1, y - 7); ctx.fill();
      ctx.fillStyle = '#ff5a4d';
      ctx.beginPath(); ctx.arc(b.x - 3.5, y - 1, 1.8, 0, 7); ctx.arc(b.x + 3.5, y - 1, 1.8, 0, 7); ctx.fill();
    }
    // Placa da saída.
    if (xs < camX + v.larg + 60) {
      const y = chao(xs);
      ctx.fillStyle = '#3b2a1a';
      ctx.fillRect(xs - 3, y - 74, 6, 78);
      ctx.fillStyle = '#7ee06b';
      ctx.beginPath(); ctx.roundRect(xs - 38, y - 98, 76, 28, 6); ctx.fill();
      ctx.strokeStyle = '#1f4d17'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#123a0c';
      ctx.font = '800 16px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('SAÍDA', xs, y - 78);
    }
    for (const p of particulas) {
      const k = p.t / p.vida;
      ctx.globalAlpha = (1 - k) * (p.alfa || 1);
      ctx.fillStyle = p.cor;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (p.cresce ? 0.5 + k * 1.2 : 1 - k * 0.6), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (!J.morto) explorador();
    // Luz do explorador: o resto da gruta fica mais escuro.
    const raio = 520;
    const sombra = ctx.createRadialGradient(J.x + 60, J.y, 110, J.x + 60, J.y, raio);
    sombra.addColorStop(0, 'rgba(0, 0, 0, 0)'); sombra.addColorStop(1, 'rgba(0, 0, 8, .4)');
    ctx.fillStyle = sombra;
    ctx.fillRect(camX - 20, -ALT, v.larg + 40, 3 * ALT);
    ctx.restore();
  }

  // ---------- Efeitos ----------
  function faiscas(x, y, n, cores, forca, r, vida) {
    if (calmo) n = Math.ceil(n / 3);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, v = forca * (0.3 + Math.random() * 0.7);
      particulas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, vida: vida * (0.6 + Math.random() * 0.6), r: r * (0.6 + Math.random() * 0.7), cor: cores[k % cores.length] });
    }
  }
  function lerEventos() {
    for (const e of J.eventos) {
      if (e.t === 'gema') { faiscas(e.x, e.y, 9, [TEMAS[J.mundo].gema, '#fff'], 110, 3, 0.4); efeito('gema'); }
      else if (e.t === 'posto') { faiscas(e.x, chao(e.x) - 53, 14, ['#ffd23f', '#fff3b0'], 120, 3, 0.5); efeito('posto'); avisar('Lanterna acesa!', 1.2); }
      else if (e.t === 'morte') { faiscas(e.x, e.y, 26, ['#ff9f1c', '#f4f1ea', '#ff5a4d', '#8b96a5'], 220, 5, 0.7); efeito('choque'); }
      else if (e.t === 'saida') efeito('saida');
    }
    J.eventos.length = 0;
  }
  function animar(dt) {
    relogio += dt;
    for (const p of particulas) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; }
    particulas = particulas.filter((p) => p.t < p.vida);
    if (J.jato && !J.morto && !calmo && Math.random() < 0.6) {
      particulas.push({ x: J.x - 12, y: J.y + 22, vx: -40 - Math.random() * 40, vy: 90 + Math.random() * 60, t: 0, vida: 0.5, r: 5, cor: '#d8d8d8', cresce: true, alfa: 0.45 });
    }
    const alvo = J.noChao ? 0 : Math.max(-0.3, Math.min(0.5, J.vy / 900)) + (J.jato ? 0.12 : 0);
    inclina += (alvo - inclina) * Math.min(1, dt * 10);
    // A câmara deixa o explorador a um quarto do ecrã, com a gruta à frente.
    const v = vista();
    const quer = Math.max(0, Math.min(MUNDOS[J.mundo].comp - v.larg, J.x - v.larg * 0.27));
    camX += (quer - camX) * Math.min(1, dt * 8);
  }

  // ---------- Som (Web Audio, sem ficheiros) ----------
  let audio = null, jato = null;
  let somLigado = guardado().som !== false;
  function ligarSom() {
    if (!somLigado || demo) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      if (!jato) {
        // O jetpack é ruído filtrado que toca sempre; só o volume muda.
        const n = audio.sampleRate * 2, buf = audio.createBuffer(1, n, audio.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        const src = audio.createBufferSource(), filtro = audio.createBiquadFilter(), g = audio.createGain();
        src.buffer = buf; src.loop = true; filtro.type = 'bandpass'; filtro.frequency.value = 520; filtro.Q.value = 0.7; g.gain.value = 0;
        src.connect(filtro).connect(g).connect(audio.destination);
        src.start();
        jato = g;
      }
    } catch { audio = null; }
  }
  function atualizarJato() {
    if (!jato || !audio) return;
    const alvo = somLigado && J.jato && !J.morto && !document.querySelector('dialog[open]') ? 0.16 : 0;
    jato.gain.setTargetAtTime(alvo, audio.currentTime, 0.04);
  }
  function nota(f1, f2, dur, vol, tipo, atraso = 0) {
    const t = audio.currentTime + atraso, o = audio.createOscillator(), g = audio.createGain();
    o.type = tipo; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  /** Efeitos curtos: 'gema', 'posto', 'choque', 'saida'. */
  function efeito(tipo) {
    if (!audio || !somLigado || demo) return;
    try {
      if (tipo === 'gema') { nota(880, 880, 0.07, 0.07, 'sine'); nota(1320, 1320, 0.1, 0.07, 'sine', 0.06); }
      else if (tipo === 'posto') { nota(520, 520, 0.1, 0.07, 'triangle'); nota(780, 780, 0.16, 0.07, 'triangle', 0.1); }
      else if (tipo === 'choque') { nota(240, 50, 0.35, 0.2, 'sawtooth'); nota(90, 40, 0.3, 0.2, 'square'); }
      else if (tipo === 'saida') [523, 659, 784, 1047].forEach((f, k) => nota(f, f, 0.16, 0.08, 'triangle', k * 0.12));
    } catch { /* sem som */ }
  }
  function mostrarSom() {
    $('btn-som').textContent = somLigado ? '🔊' : '🔇';
    $('btn-som').setAttribute('aria-label', somLigado ? 'Desligar o som' : 'Ligar o som');
  }

  // ---------- Painel ----------
  const textos = {};
  let aviso = { texto: '', ate: 0 };
  function por(id, texto) { if (textos[id] !== texto) { textos[id] = texto; $(id).textContent = texto; } }
  function grande(texto) {
    if (textos.grande === texto) return;
    textos.grande = texto;
    const el = $('hud-grande');
    el.textContent = texto;
    el.className = 'hud-grande frase';
  }
  function avisar(texto, segundos) { aviso = { texto, ate: relogio + segundos }; }
  const tatil = matchMedia('(pointer: coarse)').matches;
  function painel() {
    const m = MUNDOS[J.mundo];
    por('hud-vidas', '♥'.repeat(Math.max(0, J.vidas)) + '♡'.repeat(VIDAS - Math.max(0, J.vidas)));
    por('hud-gemas', `${J.apanhadas}/${J.gemas.length}`);
    por('hud-tempo', tempoTxt(J.tempo));
    por('jp-mundo', m.nome);
    const feito = Math.round(Math.max(0, Math.min(1, (J.x - PARTIDA) / (m.comp - CHEGADA - PARTIDA))) * 100);
    if (textos.feito !== feito) { textos.feito = feito; $('jp-feito').style.width = `${feito}%`; }
    const como = tatil ? 'Toca no ecrã' : 'Carrega no espaço';
    if (estado === 'espera') grande(J.vidas < VIDAS && J.x > PARTIDA + 1 ? `${como} para continuar` : `${como} para voar`);
    else if (estado === 'caiu') grande('Ai!');
    else if (estado === 'voo') grande(aviso.ate > relogio ? aviso.texto : '');
    else grande('');
  }

  // ---------- Partida ----------
  function comecar(i) {
    novoMundo(i, { humano: !demo });
    estado = demo ? 'voo' : 'espera';
    particulas = [];
    aviso = { texto: '', ate: 0 };
    camX = 0;
    inclina = 0;
    if (!demo) guardar({ mundo: J.mundo });
  }
  function acabar() {
    estado = 'fim';
    if (demo) return;
    const m = MUNDOS[J.mundo], d = guardado();
    const ganhou = J.fim === 'ganhou';
    const melhor = { ...(d.melhor || {}) }, gemas = { ...(d.gemas || {}) };
    const anterior = melhor[m.id];
    const recorde = ganhou && (!anterior || J.tempo < anterior);
    if (recorde) melhor[m.id] = Math.round(J.tempo * 10) / 10;
    if (ganhou) gemas[m.id] = Math.max(gemas[m.id] | 0, J.apanhadas);
    guardar({ melhor, gemas });
    const ultimo = J.mundo === MUNDOS.length - 1;
    const todas = J.apanhadas === J.gemas.length;
    mostrarFim({
      estado: !ganhou ? 'derrota' : todas || ultimo ? 'campeao' : 'vitoria',
      icone: ganhou ? (todas ? '💎' : '🚀') : undefined,
      titulo: ganhou ? 'Atravessaste a gruta!' : 'Ficaste sem vidas',
      etiqueta: m.nome,
      linhas: [
        { nome: 'Tempo', eu: true, etiqueta: recorde ? '★' : '', mais: recorde ? 1 : 0, total: tempoTxt(J.tempo), barra: ganhou ? 100 : ((J.x - PARTIDA) / (m.comp - CHEGADA - PARTIDA)) * 100 },
        { nome: 'Gemas', etiqueta: todas ? '★' : '', mais: todas ? 1 : 0, total: `${J.apanhadas}/${J.gemas.length}`, barra: (J.apanhadas / Math.max(1, J.gemas.length)) * 100 },
        { nome: 'Vidas', etiqueta: '', mais: 0, total: `${Math.max(0, J.vidas)}/${VIDAS}`, barra: (Math.max(0, J.vidas) / VIDAS) * 100 },
      ],
      texto: !ganhou ? `Chegaste a ${Math.round(((J.x - PARTIDA) / (m.comp - CHEGADA - PARTIDA)) * 100)} % da gruta. Voltas a tentar?`
        : recorde && anterior ? `Novo recorde teu nesta gruta! O anterior era ${tempoTxt(anterior)}.`
          : anterior && !recorde ? `O teu recorde nesta gruta é ${tempoTxt(anterior)}.` : todas ? 'E apanhaste as gemas todas!' : 'Consegues apanhar as gemas todas?',
      botao: !ganhou ? 'Tentar outra vez' : ultimo ? 'Escolher gruta' : 'Próxima gruta',
    });
  }

  let tAnt = 0, acum = 0;
  function quadro(agora) {
    requestAnimationFrame(quadro);
    const dt = Math.min(0.05, (agora - tAnt) / 1000 || 0);
    tAnt = agora;
    if (!document.querySelector('dialog[open]')) {
      if (estado === 'voo' || estado === 'espera') {
        acum += dt;
        while (acum >= DT) {
          acum -= DT;
          passo(estado === 'voo' && carregado);
          lerEventos();
          if (J.morto && estado !== 'caiu') { estado = 'caiu'; pausa = 1; }
          if (J.fim === 'ganhou' && estado !== 'fim') { estado = 'caiu'; pausa = 0.9; }
        }
      } else if (estado === 'caiu') {
        J.relogio += dt;
        if ((pausa -= dt) <= 0) {
          if (J.fim) acabar();
          else { renascer(); estado = demo ? 'voo' : 'espera'; carregado = false; }
        }
      }
      animar(dt);
    }
    atualizarJato();
    desenhar();
    painel();
  }

  // ---------- Comando: um só botão (espaço, seta para cima, toque ou clique no ecrã) ----------
  function carregar(valor) {
    if (document.querySelector('dialog[open]')) { carregado = false; return; }
    if (valor) { ligarSom(); if (estado === 'espera') estado = 'voo'; }
    carregado = valor;
  }
  const eBotao = (e) => e.key === ' ' || e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W';
  addEventListener('keydown', (e) => {
    if (!eBotao(e) || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    document.activeElement?.blur?.(); // para o espaço não «clicar» num botão da barra
    if (!e.repeat) carregar(true);
  });
  addEventListener('keyup', (e) => { if (eBotao(e)) carregar(false); });
  addEventListener('blur', () => carregar(false));
  tela.addEventListener('pointerdown', (e) => { e.preventDefault(); tela.setPointerCapture?.(e.pointerId); carregar(true); });
  for (const tipo of ['pointerup', 'pointercancel', 'lostpointercapture']) tela.addEventListener(tipo, () => carregar(false));
  tela.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- Escolha da gruta ----------
  function miniatura(tela2, i) {
    const c = tela2.getContext('2d'), tema = TEMAS[i];
    tela2.width = 260; tela2.height = 156;
    const g = c.createLinearGradient(0, 0, 0, 156);
    g.addColorStop(0, tema.fundo[0]); g.addColorStop(0.5, tema.fundo[1]); g.addColorStop(1, tema.fundo[0]);
    c.fillStyle = g; c.fillRect(0, 0, 260, 156);
    c.fillStyle = tema.rocha[0];
    c.beginPath(); c.moveTo(0, 0); for (let x = 0; x <= 260; x += 20) c.lineTo(x, 34 + Math.sin(x * 0.03 + i * 2) * 14); c.lineTo(260, 0); c.fill();
    c.beginPath(); c.moveTo(0, 156); for (let x = 0; x <= 260; x += 20) c.lineTo(x, 124 + Math.sin(x * 0.035 + i) * 12); c.lineTo(260, 156); c.fill();
    c.fillStyle = tema.espinho[1];
    c.beginPath(); c.moveTo(150, 30); c.lineTo(160, 78); c.lineTo(170, 30); c.fill();
    c.beginPath(); c.moveTo(205, 130); c.lineTo(214, 96); c.lineTo(223, 130); c.fill();
    if (MUNDOS[i].lava) { c.fillStyle = tema.lago[0]; c.fillRect(84, 126, 52, 8); }
    c.fillStyle = tema.gema;
    c.beginPath(); c.moveTo(120, 62); c.lineTo(127, 71); c.lineTo(120, 80); c.lineTo(113, 71); c.fill();
    c.fillStyle = '#ff9f1c'; c.fillRect(52, 70, 13, 14);
    c.fillStyle = '#f4f1ea'; c.beginPath(); c.arc(59, 64, 7, 0, 7); c.fill();
    c.fillStyle = '#5d6672'; c.fillRect(45, 69, 7, 14);
    c.fillStyle = '#ff8c42'; c.beginPath(); c.moveTo(45, 83); c.lineTo(48.5, 98); c.lineTo(52, 83); c.fill();
  }
  function abrirMundos() {
    const d = guardado();
    $('mundos').replaceChildren(...MUNDOS.map((m, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'circuito';
      const mini = document.createElement('canvas');
      miniatura(mini, k);
      const txt = document.createElement('span');
      const nome = document.createElement('b'); nome.textContent = m.nome;
      const desc = document.createElement('small'); desc.textContent = m.desc;
      const rec = document.createElement('em');
      const t = (d.melhor || {})[m.id];
      rec.textContent = t ? `Recorde: ${tempoTxt(t)} · ${((d.gemas || {})[m.id]) | 0} gemas` : 'Ainda por atravessar';
      txt.append(nome, desc, rec);
      b.append(mini, txt);
      b.addEventListener('click', () => { $('dlg-mundos').close(); comecar(k); });
      return b;
    }));
    $('dlg-mundos').showModal();
  }

  $('btn-regras').addEventListener('click', () => $('dlg-regras').showModal());
  $('btn-mundo').addEventListener('click', abrirMundos);
  $('btn-novo').addEventListener('click', () => comecar(J.mundo));
  $('btn-som').addEventListener('click', () => {
    somLigado = !somLigado;
    guardar({ som: somLigado });
    mostrarSom();
    if (somLigado) ligarSom();
  });
  mostrarSom();
  $('fim-btn').addEventListener('click', () => {
    $('dlg-fim').close();
    if (J.fim !== 'ganhou') comecar(J.mundo);
    else if (J.mundo === MUNDOS.length - 1) { comecar(J.mundo); abrirMundos(); }
    else comecar(J.mundo + 1);
  });
  $('dlg-fim').addEventListener('cancel', (e) => { e.preventDefault(); $('fim-btn').click(); });

  // ?demo=1 põe o piloto automático a voar; &m=N escolhe a gruta e &t=S adianta S segundos (para capturas).
  const args = new URLSearchParams(location.search);
  demo = args.has('demo');
  new ResizeObserver(medir).observe(tela.parentElement);
  medir();
  if (demo) {
    comecar(Number(args.get('m')) || 0);
    const n = Math.round((Number(args.get('t')) || 0) / DT);
    for (let k = 0; k < n && !J.fim; k++) { if (J.morto) renascer(); passo(); lerEventos(); }
    const v = vista();
    camX = Math.max(0, Math.min(MUNDOS[J.mundo].comp - v.larg, J.x - v.larg * 0.27));
  } else {
    comecar(MUNDOS[guardado().mundo] ? guardado().mundo : 0);
    abrirMundos();
  }
  requestAnimationFrame(quadro);
})();
