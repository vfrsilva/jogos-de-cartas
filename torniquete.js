'use strict';

/* Torniquete: quebra-cabeças numa grelha. Empurra caixas, enche os lagos com elas e roda os
   torniquetes até levares todos os miúdos à saída.

   Motor (topo, sem DOM, exportado para Node) e interface (fundo).

   Mapa de cada nível (uma cadeia por linha):
     #  sebe (parede)          .  chão              ~  lago (só se passa depois de cheio)
     E  saída                  1 2  miúdos (Noah, Duarte), em chão
     a–z  caixas: as casas com a mesma letra formam uma caixa retangular
     +  eixo de um torniquete; |  braço acima/abaixo do eixo; -  braço à esquerda/direita */

const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], O: [-1, 0] };
const RODA = ['N', 'E', 'S', 'O']; // sentido dos ponteiros do relógio
const MIUDOS = [
  { nome: 'Noah', cor: '#3a86ff' },
  { nome: 'Duarte', cor: '#ff8a3d' },
];

/* Níveis originais, verificados com resolver(): `minimo` é a solução mais curta. */
const NIVEIS = [
  { nome: 'Primeiros passos', minimo: 8, mapa: [
    '#########',
    '#1.a...##',
    '###.##E##',
    '###....##',
    '#########',
  ] },
  { nome: 'O lago', minimo: 7, mapa: [
    '#########',
    '#1..#####',
    '#.a.~..E#',
    '#...#####',
    '#########',
  ] },
  { nome: 'A porta que roda', minimo: 4, mapa: [
    '#######',
    '#..#..#',
    '#1.|.E#',
    '#..+..#',
    '#######',
  ] },
  { nome: 'Caixa comprida', minimo: 10, mapa: [
    '#########',
    '#1......#',
    '#...aa..#',
    '#.......#',
    '####~~###',
    '###....E#',
    '#########',
  ] },
  { nome: 'Passagem', minimo: 23, mapa: [
    '#########',
    '#1..|...#',
    '#...+.a.#',
    '#...|...#',
    '###~#####',
    '###.#####',
    '###E#####',
    '#########',
  ] },
  { nome: 'Três braços', minimo: 15, mapa: [
    '#########',
    '##..#..##',
    '#.a.|..##',
    '#.#.+-.##',
    '#1#.|.b.#',
    '##...~~E#',
    '#########',
  ] },
  { nome: 'Lago fundo', minimo: 23, mapa: [
    '##########',
    '#1.......#',
    '#..aa....#',
    '#.....bb.#',
    '#........#',
    '####~~####',
    '####~~####',
    '####..E###',
    '##########',
  ] },
  { nome: 'Portas em fila', minimo: 17, mapa: [
    '###########',
    '#.1|......#',
    '#.-+.#..#.#',
    '#.....-+..#',
    '#...##.|E##',
    '###########',
  ] },
  { nome: 'Os dois amigos', minimo: 26, mapa: [
    '############',
    '#....#....2#',
    '#..#.~..a.##',
    '#..###.....#',
    '#1-+..-+.###',
    '#.#E.......#',
    '############',
  ] },
  { nome: 'Uma de cada vez', minimo: 50, mapa: [
    '###########',
    '#1........#',
    '#..a..b...#',
    '#.........#',
    '#######.#.#',
    '#E.~~.....#',
    '###########',
  ] },
  { nome: 'Ponte para dois', minimo: 21, mapa: [
    '###########',
    '#1.a.#..2.#',
    '#....~..b.#',
    '#.-+.#....#',
    '#...~~~~###',
    '#.......E##',
    '###########',
  ] },
  { nome: 'Grande final', minimo: 51, mapa: [
    '##########',
    '#1.|....~#',
    '#.-+..|.~#',
    '#.a...+-##',
    '#.~.#.b..#',
    '#.~...#~E#',
    '##########',
  ] },
];

/** Estado do jogo. */
const T = {
  n: 0,          // índice do nível
  larg: 0, alt: 0,
  paredes: null, // Set de "x,y"
  saida: null,   // { x, y }
  lagos: null,   // Set de "x,y" ainda por encher
  caixas: [],    // { id, x, y, w, h }
  portas: [],    // { x, y, bracos: Set de 'N'|'E'|'S'|'O' }
  miudos: [],    // { i, x, y, saiu, olha }
  ativo: 0,
  movimentos: 0,
  historia: [],  // fotografias para desfazer
  feito: false,
};

const chave = (x, y) => `${x},${y}`;

function carregar(n) {
  const mapa = NIVEIS[n].mapa;
  T.n = n;
  T.alt = mapa.length;
  T.larg = Math.max(...mapa.map((l) => l.length));
  T.paredes = new Set();
  T.lagos = new Set();
  T.caixas = [];
  T.portas = [];
  T.miudos = [];
  T.saida = null;
  const letras = {};
  const bracos = [];
  for (let y = 0; y < T.alt; y++) {
    for (let x = 0; x < T.larg; x++) {
      const c = mapa[y][x] || '#';
      if (c === '#') T.paredes.add(chave(x, y));
      else if (c === '~') T.lagos.add(chave(x, y));
      else if (c === 'E') T.saida = { x, y };
      else if (c === '1' || c === '2') T.miudos[+c - 1] = { i: +c - 1, x, y, saiu: false, olha: 'S' };
      else if (c >= 'a' && c <= 'z') (letras[c] = letras[c] || []).push([x, y]);
      else if (c === '+') T.portas.push({ x, y, bracos: new Set() });
      else if (c === '|' || c === '-') bracos.push([x, y, c]);
    }
  }
  for (const [id, casas] of Object.entries(letras)) {
    const xs = casas.map((c) => c[0]), ys = casas.map((c) => c[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    const w = Math.max(...xs) - x + 1, h = Math.max(...ys) - y + 1;
    if (w * h !== casas.length) throw new Error(`caixa ${id} não é retangular no nível ${n + 1}`);
    T.caixas.push({ id, x, y, w, h });
  }
  for (const [x, y, c] of bracos) {
    const viz = c === '|' ? [['S', 0, 1], ['N', 0, -1]] : [['E', 1, 0], ['O', -1, 0]];
    // O braço pertence ao eixo vizinho: «|» por cima do eixo é o braço N, etc.
    const achou = viz.map(([d, dx, dy]) => [d, T.portas.find((p) => p.x === x + dx && p.y === y + dy)]).filter((v) => v[1]);
    if (achou.length !== 1) throw new Error(`braço sem eixo único em ${x},${y} no nível ${n + 1}`);
    const [d, p] = achou[0];
    p.bracos.add(oposta(d));
  }
  T.ativo = 0;
  T.movimentos = 0;
  T.historia = [];
  T.feito = false;
}

function oposta(d) { return RODA[(RODA.indexOf(d) + 2) % 4]; }
function horario(d) { return RODA[(RODA.indexOf(d) + 1) % 4]; }
function antiHorario(d) { return RODA[(RODA.indexOf(d) + 3) % 4]; }

function fotografia() {
  return {
    lagos: [...T.lagos],
    caixas: T.caixas.map((c) => ({ ...c })),
    portas: T.portas.map((p) => ({ x: p.x, y: p.y, bracos: [...p.bracos] })),
    miudos: T.miudos.map((m) => ({ ...m })),
    ativo: T.ativo,
    movimentos: T.movimentos,
  };
}

function repor(f) {
  T.lagos = new Set(f.lagos);
  T.caixas = f.caixas.map((c) => ({ ...c }));
  T.portas = f.portas.map((p) => ({ x: p.x, y: p.y, bracos: new Set(p.bracos) }));
  T.miudos = f.miudos.map((m) => ({ ...m }));
  T.ativo = f.ativo;
  T.movimentos = f.movimentos;
  T.feito = false;
}

function desfazer() {
  const f = T.historia.pop();
  if (!f) return false;
  repor(f);
  return true;
}

/** O que está numa casa (além do chão): 'parede', { caixa }, { porta, braco }, { miudo }, ou null. */
function oQueHa(x, y) {
  if (x < 0 || y < 0 || x >= T.larg || y >= T.alt || T.paredes.has(chave(x, y))) return { tipo: 'parede' };
  for (const c of T.caixas) if (x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h) return { tipo: 'caixa', caixa: c };
  for (const p of T.portas) {
    if (p.x === x && p.y === y) return { tipo: 'eixo', porta: p };
    for (const b of p.bracos) if (p.x + DIRS[b][0] === x && p.y + DIRS[b][1] === y) return { tipo: 'braco', porta: p, braco: b };
  }
  for (const m of T.miudos) if (!m.saiu && m.x === x && m.y === y) return { tipo: 'miudo', miudo: m };
  return null;
}

const ehSaida = (x, y) => T.saida && T.saida.x === x && T.saida.y === y;

/**
 * Move o miúdo ativo uma casa na direção `d` ('N','E','S','O').
 * Devolve o que aconteceu, para a interface animar:
 *   null (não se mexeu) ou { tipo: 'andar'|'empurrar'|'afundar'|'rodar', ..., saiu, feito }.
 */
function mover(d) {
  if (T.feito) return null;
  const m = T.miudos[T.ativo];
  if (!m || m.saiu) return null;
  m.olha = d;
  const [dx, dy] = DIRS[d];
  const nx = m.x + dx, ny = m.y + dy;
  const ha = oQueHa(nx, ny);
  const antes = fotografia();
  let ev = null;

  if (!ha) {
    if (T.lagos.has(chave(nx, ny))) return null;
    ev = { tipo: 'andar' };
  } else if (ha.tipo === 'caixa') {
    const c = ha.caixa;
    let agua = 0;
    for (let y = c.y + dy; y < c.y + dy + c.h; y++) {
      for (let x = c.x + dx; x < c.x + dx + c.w; x++) {
        const o = oQueHa(x, y);
        if (o && o.caixa !== c) return null;
        if (ehSaida(x, y)) return null;
        if (T.lagos.has(chave(x, y))) agua++;
      }
    }
    // Uma caixa só entra num lago se couber toda lá dentro; meio dentro e meio fora não pode.
    if (agua > 0 && agua < c.w * c.h) return null;
    const de = { x: c.x, y: c.y };
    c.x += dx; c.y += dy;
    if (agua) {
      for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) T.lagos.delete(chave(x, y));
      T.caixas.splice(T.caixas.indexOf(c), 1);
      ev = { tipo: 'afundar', caixa: { ...c }, de };
    } else ev = { tipo: 'empurrar', caixa: { ...c }, de };
  } else if (ha.tipo === 'braco') {
    const p = ha.porta, b = ha.braco;
    if (b === d || b === oposta(d)) return null; // empurrar ao comprido não roda
    const roda = horario(b) === d ? horario : antiHorario;
    const novos = [...p.bracos].map(roda);
    // A casa para onde o miúdo vai tem de ficar livre depois de a porta rodar.
    if (novos.includes(b)) return null;
    for (const a of p.bracos) {
      const na = roda(a);
      const destino = [p.x + DIRS[na][0], p.y + DIRS[na][1]];
      const canto = [p.x + DIRS[a][0] + DIRS[na][0], p.y + DIRS[a][1] + DIRS[na][1]];
      const od = oQueHa(...destino);
      if (od && od.porta !== p) return null;
      if (T.lagos.has(chave(...destino)) || ehSaida(...destino)) return null;
      const oc = oQueHa(...canto);
      if (oc && !(oc.tipo === 'miudo' && oc.miudo === m)) return null;
    }
    p.bracos = new Set(novos);
    ev = { tipo: 'rodar', porta: { x: p.x, y: p.y }, sentido: roda === horario ? 1 : -1, bracos: [...p.bracos] };
  } else return null; // parede, eixo, outro miúdo

  ev.de = ev.de || null;
  ev.miudo = { i: m.i, de: { x: m.x, y: m.y } };
  m.x = nx; m.y = ny;
  T.historia.push(antes);
  T.movimentos++;
  if (ehSaida(nx, ny)) {
    m.saiu = true;
    ev.saiu = true;
    const resto = T.miudos.filter((o) => !o.saiu);
    if (!resto.length) { T.feito = true; ev.feito = true; } else T.ativo = resto[0].i;
  }
  return ev;
}

/** Passa para o miúdo seguinte que ainda não saiu. Não conta como movimento. */
function trocar() {
  const n = T.miudos.length;
  for (let k = 1; k < n; k++) {
    const i = (T.ativo + k) % n;
    if (!T.miudos[i].saiu) { T.ativo = i; return true; }
  }
  return false;
}

/** Procura em largura a solução mais curta (para verificar os níveis em Node). */
function resolver(n, limite = 2e6) {
  carregar(n);
  const codigo = () => JSON.stringify([
    [...T.lagos].sort(), T.caixas.map((c) => [c.id, c.x, c.y]).sort(),
    T.portas.map((p) => [...p.bracos].sort().join('')), T.miudos.map((m) => (m.saiu ? 'x' : `${m.x},${m.y}`)),
  ]);
  const vistos = new Map([[codigo(), null]]);
  let fila = [[fotografia(), '']];
  while (fila.length) {
    const prox = [];
    for (const [f, cam] of fila) {
      for (let i = 0; i < T.miudos.length; i++) {
        for (const d of RODA) {
          repor(f);
          if (T.miudos[i].saiu) continue;
          T.ativo = i;
          const ev = mover(d);
          T.historia.length = 0;
          if (!ev) continue;
          const c = codigo();
          if (vistos.has(c)) continue;
          vistos.set(c, true);
          const passo = cam + (T.miudos.length > 1 ? `${i + 1}` : '') + d;
          if (ev.feito) { carregar(n); return { movimentos: passo.replace(/\d/g, '').length, caminho: passo, estados: vistos.size }; }
          prox.push([fotografia(), passo]);
        }
      }
      if (vistos.size > limite) return null;
    }
    fila = prox;
  }
  carregar(n);
  return null;
}

if (typeof module !== 'undefined') module.exports = { T, NIVEIS, MIUDOS, carregar, mover, trocar, desfazer, resolver, oQueHa };

/* ---------------------------------------------------------------- Interface */

if (typeof document !== 'undefined') (() => {
  const $ = (id) => document.getElementById(id);
  const tela = $('tela');
  const ctx = tela.getContext('2d');
  const CHAVE = 'torniquete-v1';
  const DUR = 120;          // ms de cada passo
  const DUR_AFUNDAR = 260;  // a caixa a afundar no lago
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ----- Progresso guardado: { melhor: { [nível]: movimentos }, nivel } ----- */
  function lerGuardado() {
    try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch { return {}; }
  }
  let guardado = lerGuardado();
  guardado.melhor = guardado.melhor || {};
  const guardar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(guardado)); } catch { /* sem espaço */ } };
  const resolvido = (n) => guardado.melhor[n] !== undefined;
  const aberto = (n) => n === 0 || resolvido(n - 1) || resolvido(n);

  /* ----- Animação ----- */
  let anim = null;      // { ev, t0, dur, lagos: [[x,y]] }
  let fila = null;      // próxima direção pedida durante uma animação
  let agitar = null;    // { t0, i }: o miúdo bateu numa parede
  let fimMostrado = false;

  function comecarNivel(n) {
    carregar(n);
    guardado.nivel = n;
    guardar();
    anim = null; fila = null; agitar = null; fimMostrado = false;
    atualizarHud();
    medir();
  }

  // Se o desenho parou (separador escondido), a animação acaba pelo relógio e não fica presa.
  function animacaoAcabou() {
    if (anim && performance.now() - anim.t0 >= anim.dur) fimDeAnimacao();
    return !anim;
  }

  function passo(d) {
    if (T.feito || $('dlg-fim').open) return;
    animacaoAcabou();
    if (anim) { fila = d; return; }
    const ev = mover(d);
    if (!ev) { agitar = { t0: performance.now(), i: T.ativo }; return; }
    const dur = ev.tipo === 'afundar' ? DUR_AFUNDAR : DUR;
    anim = { ev, t0: performance.now(), dur: calmo ? 1 : dur };
    if (ev.tipo === 'afundar') {
      anim.lagos = [];
      for (let y = ev.caixa.y; y < ev.caixa.y + ev.caixa.h; y++) for (let x = ev.caixa.x; x < ev.caixa.x + ev.caixa.w; x++) anim.lagos.push([x, y]);
    }
    atualizarHud();
  }

  function fimDeAnimacao() {
    const ev = anim.ev;
    anim = null;
    if (ev.feito) { setTimeout(acabou, 250); return; }
    if (ev.saiu) atualizarHud();
    if (fila) { const d = fila; fila = null; passo(d); }
  }

  function acabou() {
    if (fimMostrado) return;
    fimMostrado = true;
    const n = T.n, mov = T.movimentos, min = NIVEIS[n].minimo;
    const antes = guardado.melhor[n];
    const recorde = antes === undefined || mov < antes;
    if (recorde) guardado.melhor[n] = mov;
    const ultimo = n === NIVEIS.length - 1;
    guardado.nivel = ultimo ? n : n + 1;
    guardar();
    const melhor = guardado.melhor[n];
    const perfeito = mov <= min;
    const topo = Math.max(mov, melhor, min);
    mostrarFim({
      estado: perfeito || ultimo ? 'campeao' : 'vitoria',
      icone: perfeito ? '🌟' : ultimo ? '🏆' : '🎉',
      titulo: ultimo ? 'Resolveste todos os níveis!' : perfeito ? 'Perfeito!' : 'Nível resolvido!',
      etiqueta: `Nível ${n + 1} · ${NIVEIS[n].nome}`,
      linhas: [
        { nome: 'Agora', eu: true, etiqueta: '', mais: 0, total: mov, barra: (mov / topo) * 100 },
        { nome: 'Recorde', etiqueta: '', mais: 0, total: melhor, barra: (melhor / topo) * 100 },
        { nome: 'Mínimo', etiqueta: '', mais: 0, total: min, barra: (min / topo) * 100 },
      ],
      texto: perfeito
        ? `Conseguiste com o mínimo possível: ${min} movimentos.`
        : `Fizeste ${mov} movimentos. Dá para resolver com ${min}.`,
      botao: ultimo ? 'Escolher nível' : 'Nível seguinte',
    });
  }

  /* ----- HUD ----- */
  function atualizarHud() {
    $('hud-nivel').textContent = T.n + 1;
    $('hud-mov').textContent = T.movimentos;
    $('hud-nome').textContent = NIVEIS[T.n].nome;
    const m = guardado.melhor[T.n];
    $('hud-recorde').textContent = m === undefined ? `Mínimo: ${NIVEIS[T.n].minimo}` : `Recorde: ${m} · mínimo: ${NIVEIS[T.n].minimo}`;
    const varios = T.miudos.length > 1;
    for (const b of document.querySelectorAll('.tq-trocar')) {
      b.hidden = !varios;
      b.disabled = T.miudos.filter((m) => !m.saiu).length < 2;
    }
    const ativo = T.miudos[T.ativo];
    $('hud-quem').hidden = !varios;
    if (varios) {
      $('hud-quem').textContent = ativo ? `A mexer: ${MIUDOS[ativo.i].nome}` : '';
      $('hud-quem').style.color = ativo ? MIUDOS[ativo.i].cor : '';
    }
    for (const b of document.querySelectorAll('.tq-desfazer')) b.disabled = !T.historia.length;
  }

  /* ----- Medidas do tabuleiro ----- */
  let lado = 32, ox = 0, oy = 0, dpr = 1;
  function medir() {
    const r = tela.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    tela.width = Math.round(r.width * dpr);
    tela.height = Math.round(r.height * dpr);
    const margemTopo = 64; // espaço para o painel do nível
    const w = r.width - 16, h = r.height - margemTopo - 10;
    lado = Math.max(12, Math.floor(Math.min(w / T.larg, h / T.alt, 84)));
    ox = Math.round((r.width - lado * T.larg) / 2);
    oy = Math.round(margemTopo + (h - lado * T.alt) / 2);
  }

  /* ----- Desenho ----- */
  const suave = (k) => 1 - Math.pow(1 - k, 3);
  function arred(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  // Ruído fixo por casa, para as sebes e o chão não parecerem todos iguais.
  const sorte = (x, y, k = 0) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };

  function desenharChao(x, y, cheio) {
    const px = ox + x * lado, py = oy + y * lado;
    const claro = (x + y) % 2 ? '#d9c7a0' : '#e2d1ab';
    ctx.fillStyle = claro;
    ctx.fillRect(px, py, lado, lado);
    ctx.strokeStyle = 'rgba(110, 86, 50, .28)';
    ctx.lineWidth = Math.max(1, lado / 32);
    ctx.strokeRect(px + 0.5, py + 0.5, lado - 1, lado - 1);
    if (cheio) {
      // Lago tapado por uma caixa: tábuas de madeira.
      ctx.fillStyle = '#a7773f';
      ctx.fillRect(px + lado * 0.06, py + lado * 0.06, lado * 0.88, lado * 0.88);
      ctx.strokeStyle = 'rgba(60, 34, 10, .55)';
      ctx.lineWidth = Math.max(1, lado / 28);
      for (let k = 1; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(px + lado * 0.06, py + lado * (0.06 + 0.293 * k));
        ctx.lineTo(px + lado * 0.94, py + lado * (0.06 + 0.293 * k));
        ctx.stroke();
      }
      ctx.strokeRect(px + lado * 0.06, py + lado * 0.06, lado * 0.88, lado * 0.88);
    }
  }

  function desenharLago(x, y, t) {
    const px = ox + x * lado, py = oy + y * lado;
    const g = ctx.createLinearGradient(px, py, px, py + lado);
    g.addColorStop(0, '#1f6fb2');
    g.addColorStop(1, '#134a86');
    ctx.fillStyle = g;
    ctx.fillRect(px, py, lado, lado);
    ctx.strokeStyle = 'rgba(190, 230, 255, .55)';
    ctx.lineWidth = Math.max(1, lado / 22);
    ctx.lineCap = 'round';
    for (let k = 0; k < 2; k++) {
      const yy = py + lado * (0.35 + k * 0.32);
      const fase = t / 700 + sorte(x, y, k) * 6;
      const x0 = px + lado * (0.18 + 0.12 * Math.sin(fase));
      ctx.beginPath();
      ctx.moveTo(x0, yy);
      ctx.quadraticCurveTo(x0 + lado * 0.15, yy - lado * 0.08, x0 + lado * 0.3, yy);
      ctx.quadraticCurveTo(x0 + lado * 0.45, yy + lado * 0.08, x0 + lado * 0.6, yy);
      ctx.stroke();
    }
  }

  function desenharSebe(x, y) {
    const px = ox + x * lado, py = oy + y * lado;
    ctx.fillStyle = '#1d5a2c';
    ctx.fillRect(px, py, lado, lado);
    for (let k = 0; k < 5; k++) {
      const cx = px + lado * (0.2 + 0.6 * sorte(x, y, k));
      const cy = py + lado * (0.2 + 0.6 * sorte(x, y, k + 9));
      ctx.fillStyle = k % 2 ? '#2f7d3c' : '#276d34';
      ctx.beginPath();
      ctx.arc(cx, cy, lado * (0.18 + 0.1 * sorte(x, y, k + 3)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(160, 220, 120, .35)';
    ctx.beginPath();
    ctx.arc(px + lado * (0.3 + 0.4 * sorte(x, y, 20)), py + lado * 0.3, lado * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }

  function desenharSaida(t) {
    const { x, y } = T.saida;
    const px = ox + x * lado, py = oy + y * lado;
    ctx.fillStyle = '#3b2a12';
    arred(px + lado * 0.08, py + lado * 0.08, lado * 0.84, lado * 0.84, lado * 0.12);
    ctx.fill();
    // Degraus a descer.
    for (let k = 0; k < 4; k++) {
      const c = 200 - k * 42;
      ctx.fillStyle = `rgb(${c}, ${Math.round(c * 0.8)}, ${Math.round(c * 0.45)})`;
      ctx.fillRect(px + lado * (0.16 + k * 0.05), py + lado * (0.16 + k * 0.17), lado * (0.68 - k * 0.1), lado * 0.15);
    }
    const brilho = 0.55 + 0.45 * Math.sin(t / 320);
    ctx.strokeStyle = `rgba(242, 201, 76, ${0.5 + 0.5 * brilho})`;
    ctx.lineWidth = Math.max(2, lado / 14);
    ctx.shadowColor = '#f2c94c';
    ctx.shadowBlur = lado * 0.4 * brilho;
    arred(px + lado * 0.08, py + lado * 0.08, lado * 0.84, lado * 0.84, lado * 0.12);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  function desenharCaixa(x, y, w, h, escala = 1, alfa = 1) {
    const m = lado * 0.06;
    const cx = ox + (x + w / 2) * lado, cy = oy + (y + h / 2) * lado;
    const W = (w * lado - 2 * m) * escala, H = (h * lado - 2 * m) * escala;
    const px = cx - W / 2, py = cy - H / 2;
    ctx.globalAlpha = alfa;
    ctx.fillStyle = 'rgba(0, 0, 0, .25)';
    arred(px + lado * 0.05, py + lado * 0.07, W, H, lado * 0.1);
    ctx.fill();
    ctx.fillStyle = '#c98b45';
    arred(px, py, W, H, lado * 0.1);
    ctx.fill();
    ctx.strokeStyle = '#6b3f14';
    ctx.lineWidth = Math.max(1.5, lado / 16);
    ctx.stroke();
    // Moldura e travessa em cruz.
    const b = lado * 0.16 * escala;
    ctx.strokeStyle = 'rgba(107, 63, 20, .8)';
    ctx.lineWidth = Math.max(1, lado / 22);
    ctx.strokeRect(px + b, py + b, W - 2 * b, H - 2 * b);
    ctx.beginPath();
    ctx.moveTo(px + b, py + b); ctx.lineTo(px + W - b, py + H - b);
    ctx.moveTo(px + W - b, py + b); ctx.lineTo(px + b, py + H - b);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 230, 170, .35)';
    ctx.fillRect(px + lado * 0.08, py + lado * 0.05, W - lado * 0.16, lado * 0.05);
    ctx.globalAlpha = 1;
  }

  function desenharPorta(p, angulo) {
    const cx = ox + (p.x + 0.5) * lado, cy = oy + (p.y + 0.5) * lado;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angulo);
    for (const b of p.bracos) {
      const [dx, dy] = DIRS[b];
      ctx.save();
      ctx.rotate(Math.atan2(dy, dx));
      // Braço: do eixo até ao fim da casa vizinha.
      ctx.fillStyle = 'rgba(0, 0, 0, .25)';
      arred(lado * 0.02, -lado * 0.2 + lado * 0.06, lado * 1.38, lado * 0.4, lado * 0.16);
      ctx.fill();
      const g = ctx.createLinearGradient(0, -lado * 0.2, 0, lado * 0.2);
      g.addColorStop(0, '#ff6b6b');
      g.addColorStop(1, '#b8202e');
      ctx.fillStyle = g;
      arred(0, -lado * 0.2, lado * 1.4, lado * 0.4, lado * 0.16);
      ctx.fill();
      ctx.strokeStyle = '#5c0d16';
      ctx.lineWidth = Math.max(1.5, lado / 18);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, .35)';
      ctx.fillRect(lado * 0.4, -lado * 0.13, lado * 0.85, lado * 0.06);
      ctx.restore();
    }
    ctx.restore();
    // Eixo de metal.
    const g = ctx.createRadialGradient(cx - lado * 0.1, cy - lado * 0.1, lado * 0.02, cx, cy, lado * 0.34);
    g.addColorStop(0, '#f4f6f8');
    g.addColorStop(1, '#6f7a86');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, lado * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2d343c';
    ctx.lineWidth = Math.max(1.5, lado / 18);
    ctx.stroke();
    ctx.fillStyle = '#2d343c';
    ctx.beginPath();
    ctx.arc(cx, cy, lado * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  function desenharMiudo(m, x, y, ativo, t, escala = 1) {
    const cx = ox + (x + 0.5) * lado, cy = oy + (y + 0.5) * lado;
    const cor = MIUDOS[m.i].cor;
    const r = lado * 0.4 * escala;
    if (ativo && T.miudos.length > 1) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.55 + 0.35 * Math.sin(t / 250)})`;
      ctx.lineWidth = Math.max(2, lado / 14);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.32, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0, 0, 0, .28)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.9, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    const [dx, dy] = DIRS[m.olha || 'S'];
    const px = -dy, py = dx; // perpendicular ao olhar
    // Cara (vista de cima, só a parte da frente fica de fora do boné).
    ctx.fillStyle = '#f3c9a0';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(80, 40, 20, .6)';
    ctx.lineWidth = Math.max(1, lado / 26);
    ctx.stroke();
    // Boné na cor do miúdo, puxado para trás, com a pala para a frente.
    ctx.fillStyle = cor;
    ctx.beginPath();
    ctx.arc(cx - dx * r * 0.3, cy - dy * r * 0.3, r * 0.74, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, .28)';
    ctx.beginPath();
    ctx.arc(cx - dx * r * 0.35 + px * r * 0.25, cy - dy * r * 0.35 + py * r * 0.25, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cor;
    ctx.save();
    ctx.translate(cx + dx * r * 0.3, cy + dy * r * 0.3);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.26, r * 0.56, 0, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.restore();
    // Olhos, à frente da pala.
    for (const s of [-1, 1]) {
      const ex = cx + dx * r * 0.7 + px * s * r * 0.36, ey = cy + dy * r * 0.7 + py * s * r * 0.36;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1b1b1b';
      ctx.beginPath();
      ctx.arc(ex + dx * r * 0.06, ey + dy * r * 0.06, r * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!ativo && T.miudos.length > 1) {
      ctx.fillStyle = 'rgba(20, 30, 25, .25)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function desenhar(t) {
    requestAnimationFrame(desenhar);
    const k = anim ? Math.min(1, (t - anim.t0) / anim.dur) : 1;
    const ks = suave(k);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, tela.width, tela.height);

    const ev = anim && anim.ev;
    const lagosAnim = new Set((anim && anim.lagos || []).map(([x, y]) => chave(x, y)));
    const mapa = NIVEIS[T.n].mapa;
    for (let y = 0; y < T.alt; y++) {
      for (let x = 0; x < T.larg; x++) {
        const c = chave(x, y);
        if (T.paredes.has(c)) {
          // Só se desenham as sebes que tocam no jardim.
          let perto = false;
          for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) if (mapa[yy] && mapa[yy][xx] && mapa[yy][xx] !== '#') perto = true;
          if (perto) desenharSebe(x, y);
        } else if (T.lagos.has(c) || lagosAnim.has(c)) desenharLago(x, y, t);
        else desenharChao(x, y, mapa[y][x] === '~');
      }
    }
    if (T.saida) desenharSaida(t);

    // Caixas (a que se mexe vem interpolada; a que afunda encolhe no fim).
    for (const c of T.caixas) {
      if (ev && ev.caixa && ev.tipo === 'empurrar' && ev.caixa.id === c.id) {
        desenharCaixa(ev.de.x + (c.x - ev.de.x) * ks, ev.de.y + (c.y - ev.de.y) * ks, c.w, c.h);
      } else desenharCaixa(c.x, c.y, c.w, c.h);
    }
    if (ev && ev.tipo === 'afundar') {
      const c = ev.caixa;
      const kk = Math.min(1, k / 0.5);
      const mx = ev.de.x + (c.x - ev.de.x) * suave(kk), my = ev.de.y + (c.y - ev.de.y) * suave(kk);
      const afunda = k < 0.5 ? 0 : (k - 0.5) / 0.5;
      desenharCaixa(mx, my, c.w, c.h, 1 - afunda * 0.25, 1 - afunda);
    }

    // Torniquetes.
    for (const p of T.portas) {
      let ang = 0;
      if (ev && ev.tipo === 'rodar' && ev.porta.x === p.x && ev.porta.y === p.y) ang = -ev.sentido * (Math.PI / 2) * (1 - ks);
      desenharPorta(p, ang);
    }

    // Miúdos.
    const ab = agitar && t - agitar.t0 < 220 ? Math.sin((t - agitar.t0) / 22) * 0.06 * (1 - (t - agitar.t0) / 220) : 0;
    for (const m of T.miudos) {
      let x = m.x, y = m.y, escala = 1;
      if (ev && ev.miudo.i === m.i) {
        x = ev.miudo.de.x + (m.x - ev.miudo.de.x) * ks;
        y = ev.miudo.de.y + (m.y - ev.miudo.de.y) * ks;
        if (m.saiu) escala = 1 - ks * 0.6;
      } else if (m.saiu) continue;
      if (agitar && agitar.i === m.i) x += ab;
      desenharMiudo(m, x, y, m.i === T.ativo && !m.saiu, t, escala);
    }

    if (anim && k >= 1) fimDeAnimacao();
  }

  /* ----- Teclado (e comando, que chega como teclas) ----- */
  const TECLAS = {
    ArrowUp: 'N', ArrowRight: 'E', ArrowDown: 'S', ArrowLeft: 'O',
    w: 'N', d: 'E', s: 'S', a: 'O', W: 'N', D: 'E', S: 'S', A: 'O',
  };
  let premida = null, repetir = null;
  function largar() { premida = null; clearTimeout(repetir); }
  function premir(d) {
    if (premida === d) return;
    largar();
    premida = d;
    passo(d);
    const continuar = (ms) => { repetir = setTimeout(() => { if (premida === d) { passo(d); continuar(140); } }, ms); };
    continuar(260);
  }
  addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const d = TECLAS[e.key];
    if (d) { e.preventDefault(); if (!e.repeat) premir(d); return; }
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Tab') { e.preventDefault(); trocarMiudo(); }
    else if (e.key === 'z' || e.key === 'Z' || e.key === 'Backspace' || e.key === 'u') { e.preventDefault(); voltarAtras(); }
    else if (e.key === 'r' || e.key === 'R') recomecar();
  });
  addEventListener('keyup', (e) => { if (TECLAS[e.key] === premida) largar(); });
  addEventListener('blur', largar);

  function trocarMiudo() {
    if (!animacaoAcabou() || T.feito) return;
    if (trocar()) atualizarHud();
  }
  function voltarAtras() {
    if (T.feito) return;
    anim = null; fila = null;
    if (desfazer()) atualizarHud();
  }
  function recomecar() {
    if (!T.historia.length && !T.feito) return;
    comecarNivel(T.n);
  }

  /* ----- Toque: deslizar no tabuleiro, tocar num miúdo para o escolher, botões ----- */
  let toque = null;
  tela.addEventListener('pointerdown', (e) => { toque = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
  tela.addEventListener('pointerup', (e) => {
    if (!toque || toque.id !== e.pointerId) return;
    const dx = e.clientX - toque.x, dy = e.clientY - toque.y;
    toque = null;
    if (Math.hypot(dx, dy) > 24) {
      passo(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'E' : 'O') : (dy > 0 ? 'S' : 'N'));
      return;
    }
    // Um toque: num miúdo escolhe-o; numa casa ao lado do miúdo ativo, anda para lá.
    const r = tela.getBoundingClientRect();
    const gx = Math.floor((e.clientX - r.left - ox) / lado), gy = Math.floor((e.clientY - r.top - oy) / lado);
    const outro = T.miudos.find((m) => !m.saiu && m.x === gx && m.y === gy);
    if (outro && outro.i !== T.ativo && animacaoAcabou()) { T.ativo = outro.i; atualizarHud(); return; }
    const a = T.miudos[T.ativo];
    if (!a) return;
    const ddx = gx - a.x, ddy = gy - a.y;
    if (Math.abs(ddx) + Math.abs(ddy) === 1) passo(ddx > 0 ? 'E' : ddx < 0 ? 'O' : ddy > 0 ? 'S' : 'N');
  });
  tela.addEventListener('pointercancel', () => { toque = null; });

  for (const b of document.querySelectorAll('[data-dir]')) {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('ativo'); premir(b.dataset.dir); });
    const solta = () => { b.classList.remove('ativo'); if (premida === b.dataset.dir) largar(); };
    b.addEventListener('pointerup', solta);
    b.addEventListener('pointercancel', solta);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  for (const b of document.querySelectorAll('.tq-trocar')) b.addEventListener('click', trocarMiudo);
  for (const b of document.querySelectorAll('.tq-desfazer')) b.addEventListener('click', voltarAtras);
  $('btn-novo').addEventListener('click', recomecar);
  $('btn-regras').addEventListener('click', () => $('dlg-regras').showModal());

  /* ----- Escolha do nível ----- */
  function mostrarNiveis() {
    const lista = $('niveis');
    lista.replaceChildren(...NIVEIS.map((nv, n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tq-nivel';
      const pode = aberto(n);
      b.disabled = !pode;
      if (n === T.n) b.classList.add('atual');
      const m = guardado.melhor[n];
      if (m !== undefined) b.classList.add(m <= nv.minimo ? 'perfeito' : 'feito');
      const num = document.createElement('b');
      num.textContent = pode ? n + 1 : '🔒';
      const nome = document.createElement('small');
      nome.textContent = nv.nome;
      const est = document.createElement('em');
      est.textContent = m === undefined ? (pode ? 'por resolver' : 'fechado') : m <= nv.minimo ? `★ ${m} mov.` : `✓ ${m} mov.`;
      b.append(num, nome, est);
      b.addEventListener('click', () => { $('dlg-niveis').close(); comecarNivel(n); });
      return b;
    }));
    $('dlg-niveis').showModal();
    lista.querySelector('.atual')?.focus();
  }
  $('btn-niveis').addEventListener('click', mostrarNiveis);

  $('fim-btn').addEventListener('click', () => {
    $('dlg-fim').close();
    if (T.n < NIVEIS.length - 1) comecarNivel(T.n + 1);
    else mostrarNiveis();
  });
  $('dlg-fim').addEventListener('cancel', (e) => { e.preventDefault(); $('fim-btn').click(); });

  addEventListener('resize', medir);

  /* ----- Arranque. ?n=N abre o nível N (para capturas); &mov=… faz os movimentos dados;
     &toque=1 mostra os botões de toque mesmo sem ecrã tátil. ----- */
  const params = new URLSearchParams(location.search);
  if (params.has('toque')) document.body.classList.add('tq-toque');
  let inicial = Number.isInteger(guardado.nivel) ? guardado.nivel : 0;
  if (params.has('n')) inicial = Math.max(0, Math.min(NIVEIS.length - 1, (+params.get('n') || 1) - 1));
  inicial = Math.max(0, Math.min(NIVEIS.length - 1, inicial));
  if (!aberto(inicial) && !params.has('n')) inicial = 0;
  comecarNivel(inicial);
  if (params.has('mov')) {
    for (const ch of params.get('mov')) {
      if ('12'.includes(ch)) { if (T.miudos[+ch - 1] && !T.miudos[+ch - 1].saiu) T.ativo = +ch - 1; } else if (DIRS[ch]) mover(ch);
    }
    atualizarHud();
    if (T.feito) setTimeout(acabou, 300);
  }
  requestAnimationFrame(desenhar);
})();
