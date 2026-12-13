'use strict';

/* Damas clássicas, com as regras usadas em Portugal:
   tabuleiro de 8×8 com a casa escura no canto inferior direito, 12 peças por jogador nas casas escuras,
   peões que só andam e capturam para a frente, damas que correm a diagonal toda, captura obrigatória
   do maior número de peças (lei da quantidade) e, em igualdade, do maior número de damas (lei da qualidade). */

// =====================================================================
// Motor
// =====================================================================

const JOGOS_PARA_GANHAR = 3;
const LANCES_DAMAS = 20;   // lances de dama de cada jogador, sem capturas nem peões movidos, que dão empate
const LANCES_FINAL = 12;   // lances para ganhar com 3 damas contra 1
const NIVEIS = ['Fácil', 'Médio', 'Difícil'];
const DIRECOES = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const DIAGONAL = [0, 9, 18, 27, 36, 45, 54, 63]; // diagonal principal (do canto inferior direito ao superior esquerdo)
const INFINITO = 100000;

/* Casas: índice = fila × 8 + coluna, com a fila 0 em cima (lado das pretas) e a 7 em baixo (lado das brancas).
   Conteúdo: 0 vazia, 1 peão branco, 2 dama branca, -1 peão preto, -2 dama preta.
   Cor: 1 brancas (sobem, jogam primeiro), -1 pretas. */
const T = {
  tab: new Array(64).fill(0),
  vez: 1,
  humano: 1,          // cor do jogador humano nesta partida
  legais: [],         // jogadas legais de quem tem a vez
  fim: false,
  vencedor: 0,        // cor de quem ganhou; 0 = empate
  motivo: '',         // 'capturas' | 'bloqueio' | 'damas' | 'final'
  semProgresso: 0,    // lances seguidos de dama sem capturas (dos dois jogadores)
  final3: null,       // { forte, lances } no final de 3 damas contra 1
  lances: 0,
  ultima: null,
  jogos: [0, 0],      // partidas ganhas: [humano, Duarte]
  nivel: 0,
};

const dentro = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const casaEscura = (sq) => ((sq >> 3) + (sq & 7)) % 2 === 0;
const coordenada = (sq) => 'abcdefgh'[sq & 7] + (8 - (sq >> 3));

function tabuleiroInicial() {
  const tab = new Array(64).fill(0);
  for (let sq = 0; sq < 64; sq++) {
    if (!casaEscura(sq)) continue;
    if (sq >> 3 <= 2) tab[sq] = -1;
    else if (sq >> 3 >= 5) tab[sq] = 1;
  }
  return tab;
}

/** Todas as capturas completas da peça em `de`. As peças capturadas só saem no fim do lance:
    até lá continuam a estorvar e nenhuma pode ser saltada duas vezes. */
function capturasDe(tab, de, lista) {
  const cor = Math.sign(tab[de]);
  const dama = Math.abs(tab[de]) === 2;
  const caminho = [];
  const capturas = [];
  const vazia = (sq) => tab[sq] === 0 || sq === de;
  const passo = (r, c) => {
    let continua = false;
    for (const [dr, dc] of DIRECOES) {
      if (!dama && dr !== -cor) continue; // o peão só captura para a frente
      let rr = r + dr;
      let cc = c + dc;
      if (dama) while (dentro(rr, cc) && vazia(rr * 8 + cc)) { rr += dr; cc += dc; }
      if (!dentro(rr, cc)) continue;
      const alvo = rr * 8 + cc;
      if (alvo === de || Math.sign(tab[alvo]) !== -cor || capturas.includes(alvo)) continue;
      rr += dr;
      cc += dc;
      while (dentro(rr, cc) && vazia(rr * 8 + cc)) {
        continua = true;
        capturas.push(alvo);
        caminho.push(rr * 8 + cc);
        passo(rr, cc);
        capturas.pop();
        caminho.pop();
        if (!dama) break; // a dama pode parar em qualquer casa livre depois da peça
        rr += dr;
        cc += dc;
      }
    }
    if (!continua && capturas.length) lista.push({ de, para: caminho[caminho.length - 1], caminho: [...caminho], capturas: [...capturas] });
  };
  passo(de >> 3, de & 7);
  return lista;
}

function simplesDe(tab, de, lista) {
  const cor = Math.sign(tab[de]);
  const dama = Math.abs(tab[de]) === 2;
  for (const [dr, dc] of DIRECOES) {
    if (!dama && dr !== -cor) continue;
    let rr = (de >> 3) + dr;
    let cc = (de & 7) + dc;
    while (dentro(rr, cc) && tab[rr * 8 + cc] === 0) {
      lista.push({ de, para: rr * 8 + cc, caminho: [rr * 8 + cc], capturas: [] });
      if (!dama) break;
      rr += dr;
      cc += dc;
    }
  }
  return lista;
}

/** Jogadas legais: havendo capturas, só as que apanham mais peças e, entre essas, as que apanham mais damas. */
function jogadasLegais(tab = T.tab, cor = T.vez) {
  let lista = [];
  for (let sq = 0; sq < 64; sq++) if (Math.sign(tab[sq]) === cor) capturasDe(tab, sq, lista);
  if (lista.length) {
    let max = 0;
    for (const j of lista) if (j.capturas.length > max) max = j.capturas.length;
    lista = lista.filter((j) => j.capturas.length === max);
    const damas = (j) => j.capturas.reduce((n, sq) => n + (Math.abs(tab[sq]) === 2 ? 1 : 0), 0);
    let melhor = 0;
    for (const j of lista) { j.damas = damas(j); if (j.damas > melhor) melhor = j.damas; }
    return lista.filter((j) => j.damas === melhor);
  }
  for (let sq = 0; sq < 64; sq++) if (Math.sign(tab[sq]) === cor) simplesDe(tab, sq, lista);
  return lista;
}

/** Faz a jogada no tabuleiro dado. O peão que acaba o lance na última fila passa a dama. */
function aplicar(tab, j) {
  const p = tab[j.de];
  tab[j.de] = 0;
  for (const sq of j.capturas) tab[sq] = 0;
  const coroa = Math.abs(p) === 1 && (j.para >> 3) === (p > 0 ? 0 : 7);
  tab[j.para] = coroa ? p * 2 : p;
  return coroa;
}

function contar(tab = T.tab) {
  const n = { peoes: { 1: 0, '-1': 0 }, damas: { 1: 0, '-1': 0 } };
  for (const p of tab) if (p) n[Math.abs(p) === 2 ? 'damas' : 'peoes'][Math.sign(p)]++;
  return n;
}
const pecas = (cor, tab = T.tab) => tab.reduce((n, p) => n + (Math.sign(p) === cor ? 1 : 0), 0);

function verificarFim() {
  T.legais = jogadasLegais();
  if (!T.legais.length) {
    T.fim = true;
    T.vencedor = -T.vez;
    T.motivo = pecas(T.vez) ? 'bloqueio' : 'capturas';
  } else if (T.final3 && T.final3.lances >= LANCES_FINAL) {
    T.fim = true; T.vencedor = 0; T.motivo = 'final';
  } else if (T.semProgresso >= 2 * LANCES_DAMAS) {
    T.fim = true; T.vencedor = 0; T.motivo = 'damas';
  }
  if (T.fim) T.legais = [];
}

/** Final de 3 damas contra 1: quem tem as três, com uma na diagonal principal, tem 12 lances para ganhar. */
function atualizarFinal(quem) {
  const n = contar();
  let forte = 0;
  for (const cor of [1, -1]) {
    if (!n.peoes[1] && !n.peoes[-1] && n.damas[cor] === 3 && n.damas[-cor] === 1) forte = cor;
  }
  if (!forte) { T.final3 = null; return; }
  if (!T.final3 || T.final3.forte !== forte) {
    T.final3 = DIAGONAL.some((sq) => T.tab[sq] === 2 * forte) ? { forte, lances: 0 } : null;
  } else if (quem === forte) T.final3.lances++;
}

function novaPartida({ humano = T.humano } = {}) {
  Object.assign(T, { tab: tabuleiroInicial(), vez: 1, humano, fim: false, vencedor: 0, motivo: '', semProgresso: 0, final3: null, lances: 0, ultima: null });
  verificarFim();
  return T;
}

/** Retoma uma partida guardada. Devolve false se os dados não fizerem sentido. */
function retomar(d) {
  if (!d || !Array.isArray(d.tab) || d.tab.length !== 64) return false;
  if (!d.tab.every((p, sq) => Number.isInteger(p) && p >= -2 && p <= 2 && (p === 0 || casaEscura(sq)))) return false;
  if (pecas(1, d.tab) > 12 || pecas(-1, d.tab) > 12) return false;
  const f = d.final3;
  Object.assign(T, {
    tab: [...d.tab], vez: d.vez === -1 ? -1 : 1, fim: false, vencedor: 0, motivo: '',
    semProgresso: Math.max(0, d.semProgresso | 0), lances: Math.max(0, d.lances | 0), ultima: null,
    final3: f && (f.forte === 1 || f.forte === -1) ? { forte: f.forte, lances: Math.max(0, f.lances | 0) } : null,
  });
  verificarFim();
  return !T.fim;
}

/** Joga uma das jogadas de `T.legais` e passa a vez. */
function jogar(j) {
  const quem = T.vez;
  const dama = Math.abs(T.tab[j.de]) === 2;
  const coroada = aplicar(T.tab, j);
  T.semProgresso = dama && !j.capturas.length ? T.semProgresso + 1 : 0;
  T.ultima = { de: j.de, para: j.para, caminho: j.caminho, capturas: j.capturas, cor: quem, coroada };
  T.vez = -quem;
  T.lances++;
  atualizarFinal(quem);
  verificarFim();
  return T.ultima;
}

/** Fecha a partida: marca-a a quem ganhou. Devolve o lado vencedor (0 humano, 1 Duarte, -1 empate). */
function fecharPartida() {
  const vencedor = T.vencedor === 0 ? -1 : T.vencedor === T.humano ? 0 : 1;
  if (vencedor >= 0) T.jogos[vencedor]++;
  return { vencedor, fimDeJogo: Math.max(...T.jogos) >= JOGOS_PARA_GANHAR };
}

// ---------- IA: procura minimax com cortes alfa-beta ----------

/** Valor da posição para as brancas: material, peões avançados, última fila guardada e centro. */
function avaliar(tab) {
  let v = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = tab[sq];
    if (!p) continue;
    const r = sq >> 3;
    const c = sq & 7;
    if (p === 1) v += 100 + (7 - r) * 4 + (r === 7 ? 9 : 0) + (c >= 2 && c <= 5 ? 3 : 0);
    else if (p === -1) v -= 100 + r * 4 + (r === 0 ? 9 : 0) + (c >= 2 && c <= 5 ? 3 : 0);
    else v += Math.sign(p) * (330 + (sq % 9 === 0 ? 14 : 0));
  }
  return v;
}

let nos = 0;
let prazo = Infinity;
let esgotado = false;

function procurar(tab, cor, prof, alfa, beta, altura) {
  if ((++nos & 1023) === 0 && Date.now() > prazo) esgotado = true;
  if (esgotado) return 0;
  const lista = jogadasLegais(tab, cor);
  if (!lista.length) return -INFINITO + altura; // sem jogadas: perdeu
  // Não se avalia a meio de uma troca: enquanto houver capturas, continua.
  if ((prof <= 0 && !lista[0].capturas.length) || altura > 40) return cor * avaliar(tab);
  let melhor = -INFINITO;
  for (const j of lista) {
    const t = tab.slice();
    aplicar(t, j);
    const v = -procurar(t, -cor, prof - 1, -beta, -alfa, altura + 1);
    if (v > melhor) melhor = v;
    if (v > alfa) alfa = v;
    if (alfa >= beta) break;
  }
  return melhor;
}

function baralhar(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
}

/** Escolhe a jogada de quem tem a vez. Nível 0: vê pouco e distrai-se; 1: vê 4 lances; 2: pensa até `limite` ms. */
function escolherJogada(nivel = T.nivel, limite = 700) {
  const cor = T.vez;
  const lista = baralhar(jogadasLegais(T.tab, cor));
  if (lista.length <= 1) return lista[0] || null;
  if (nivel === 0 && Math.random() < 0.2) return lista[0];
  const [fundo, ruido] = [[2, 45], [4, 8], [14, 0]][nivel] || [4, 8];
  nos = 0;
  esgotado = false;
  prazo = ruido ? Infinity : Date.now() + limite;
  let melhor = lista[0];
  for (let prof = ruido ? fundo : 2; prof <= fundo; prof++) {
    let alfa = -INFINITO;
    let escolhida = null;
    const notas = new Map();
    for (const j of lista) {
      const t = T.tab.slice();
      aplicar(t, j);
      const v = -procurar(t, -cor, prof - 1, -INFINITO, ruido ? INFINITO : -alfa, 1) + (Math.random() - 0.5) * 2 * ruido;
      if (esgotado) break;
      notas.set(j, v);
      if (v > alfa) { alfa = v; escolhida = j; }
    }
    if (escolhida) melhor = escolhida; // a primeira da lista é a melhor da volta anterior: uma volta a meio também serve
    if (esgotado || Math.abs(alfa) > INFINITO - 100) break;
    lista.sort((a, b) => notas.get(b) - notas.get(a));
  }
  prazo = Infinity;
  return melhor;
}

if (typeof module !== 'undefined') {
  module.exports = { T, JOGOS_PARA_GANHAR, LANCES_DAMAS, LANCES_FINAL, NIVEIS, casaEscura, coordenada, tabuleiroInicial, capturasDe, jogadasLegais, aplicar, contar, pecas, novaPartida, retomar, jogar, fecharPartida, avaliar, escolherJogada, verificarFim };
}

// =====================================================================
// Interface
// =====================================================================

if (typeof document !== 'undefined') (() => {
  const $ = (id) => document.getElementById(id);
  const CHAVE = 'damas-v1';
  const ESPERA_IA = 650;
  const PASSO = 330;      // duração de cada salto na animação
  const NOMES = ['Noah', 'Duarte'];
  const NOME_COR = { 1: 'brancas', '-1': 'pretas' };

  let epoca = 0; // invalida temporizadores quando se recomeça
  const depois = (ms, fn) => {
    const e = epoca;
    setTimeout(() => { if (e === epoca) fn(); }, ms);
  };

  const tabEl = $('tab');
  const camada = document.createElement('div');
  camada.className = 'dm-pecas';
  const casas = [];        // elementos das casas, pela ordem do ecrã
  let elPecas = new Map(); // casa → elemento da peça
  let sel = null;          // { de, caminho: [casas já escolhidas], presas: [...] }
  let ocupado = false;     // a meio de uma animação
  let recado = '';         // explicação de uma regra, até à jogada seguinte
  let fimDeJogo = false;

  // O jogador vê sempre as suas peças em baixo: com as pretas, o tabuleiro roda meia volta.
  const vista = (sq) => (T.humano === 1 ? sq : 63 - sq);

  function guardar() {
    const partida = T.fim ? null : { tab: T.tab, vez: T.vez, semProgresso: T.semProgresso, final3: T.final3, lances: T.lances };
    try { localStorage.setItem(CHAVE, JSON.stringify({ jogos: T.jogos, nivel: T.nivel, humano: T.humano, partida })); } catch { /* sem armazenamento */ }
  }

  /** Lê o que ficou guardado. Devolve true se havia uma partida a meio para retomar. */
  function carregar() {
    try {
      const d = JSON.parse(localStorage.getItem(CHAVE));
      if (!d) return false;
      if (NIVEIS[d.nivel]) T.nivel = d.nivel;
      if (Array.isArray(d.jogos) && d.jogos.length === 2 && d.jogos.every((j) => j >= 0 && j < JOGOS_PARA_GANHAR)) {
        T.jogos = [d.jogos[0] | 0, d.jogos[1] | 0];
        T.humano = d.humano === -1 ? -1 : 1;
        return retomar(d.partida);
      }
    } catch { /* ignora */ }
    return false;
  }

  function criarTabuleiro() {
    for (let i = 0; i < 64; i++) {
      const escura = casaEscura(i); // a meia volta troca a casa i pela 63 - i, que tem a mesma cor
      const casa = document.createElement(escura ? 'button' : 'div');
      casa.className = `dm-casa ${escura ? 'escura' : 'clara'}`;
      if (escura) {
        casa.type = 'button';
        casa.addEventListener('click', () => tocar(vista(i)));
      }
      casas.push(casa);
    }
    tabEl.append(...casas, camada);
  }

  const colocar = (el, sq) => {
    const v = vista(sq);
    el.style.transform = `translate(${(v & 7) * 100}%, ${(v >> 3) * 100}%)`;
  };

  /** Reconstrói todas as peças a partir do estado (início de partida ou partida retomada). */
  function construir() {
    elPecas = new Map();
    camada.replaceChildren();
    T.tab.forEach((p, sq) => {
      if (!p) return;
      const el = document.createElement('span');
      el.className = `dm-peca ${p > 0 ? 'branca' : 'preta'}${Math.abs(p) === 2 ? ' dama' : ''}`;
      el.append(document.createElement('i')); // o disco: as animações ficam nele, a posição no elemento de fora
      colocar(el, sq);
      camada.append(el);
      elPecas.set(sq, el);
    });
  }

  function retirar(sq) {
    const el = elPecas.get(sq);
    if (!el) return;
    elPecas.delete(sq);
    el.classList.add('sai');
    setTimeout(() => el.remove(), 320);
  }

  /** Jogadas que continuam o que o jogador já escolheu. */
  const candidatas = () => (sel
    ? T.legais.filter((j) => j.de === sel.de && sel.caminho.every((sq, k) => j.caminho[k] === sq))
    : []);

  function textoEstado() {
    if (T.fim) return '';
    if (T.vez !== T.humano) return 'Joga o Duarte…';
    if (recado) return recado;
    const captura = T.legais[0].capturas.length > 0;
    if (sel && sel.caminho.length) return 'Continua a captura';
    let texto = captura ? 'É a tua vez — tens de capturar' : 'É a tua vez';
    const restam = 2 * LANCES_DAMAS - T.semProgresso;
    if (T.final3) texto += ` · empate em ${LANCES_FINAL - T.final3.lances} lances`;
    else if (restam <= 20) texto += ` · empate em ${Math.ceil(restam / 2)} lances`;
    return texto;
  }

  function desenhar() {
    const minhaVez = !T.fim && T.vez === T.humano && !ocupado;
    const cands = candidatas();
    const alvos = new Set(cands.map((j) => j.caminho[sel.caminho.length]));
    const podem = new Set(minhaVez && !(sel && sel.caminho.length) ? T.legais.map((j) => j.de) : []);
    const u = T.ultima;
    casas.forEach((casa, i) => {
      const sq = vista(i);
      casa.classList.toggle('alvo', alvos.has(sq));
      casa.classList.toggle('ultimo', Boolean(u && !sel && (u.de === sq || u.para === sq)));
      if (casa.tagName === 'BUTTON') {
        const p = T.tab[sq];
        casa.setAttribute('aria-label', `${coordenada(sq)}${p ? `, ${Math.abs(p) === 2 ? 'dama' : 'peão'} ${p > 0 ? 'branco' : 'preto'}` : ''}${alvos.has(sq) ? ', podes jogar aqui' : ''}`);
      }
    });
    for (const [sq, el] of elPecas) {
      el.classList.toggle('pode', podem.has(sq));
      el.classList.toggle('escolhida', Boolean(sel && sel.de === sq));
      el.classList.toggle('presa', Boolean(sel && sel.presas.includes(sq)));
    }

    const adversario = -T.humano;
    $('lugar-1').querySelector('.nome').innerHTML = `Duarte <small>· ${NOME_COR[adversario]}</small>`;
    $('lugar-1').classList.toggle('ativo', !T.fim && T.vez === adversario);
    $('lugar-0').classList.toggle('ativo', !T.fim && T.vez === T.humano);
    $('estado').textContent = textoEstado();
    $('pontos-0').textContent = pecas(T.humano);
    $('pontos-1').textContent = pecas(adversario);
    $('jogos-0').textContent = T.jogos[0];
    $('jogos-1').textContent = T.jogos[1];
    $('nivel-nome').textContent = NIVEIS[T.nivel];
  }

  /** Devolve a peça escolhida à casa de onde saiu (captura deixada a meio). */
  function largar() {
    if (sel && sel.caminho.length) colocar(elPecas.get(sel.de), sel.de);
    sel = null;
  }

  /** Porque é que esta peça não pode jogar agora. */
  function explicar(sq) {
    if (!T.legais[0].capturas.length) return 'Essa peça não tem para onde ir';
    const suas = capturasDe(T.tab, sq, []);
    if (!suas.length) return 'É obrigatório capturar: joga uma das peças a brilhar';
    const max = T.legais[0].capturas.length;
    return suas.some((j) => j.capturas.length === max)
      ? 'Tens de escolher a captura que apanha mais damas'
      : `Tens de fazer a captura maior (${max} peças)`;
  }

  function tocar(sq) {
    if (T.fim || T.vez !== T.humano || ocupado) return;
    recado = '';
    if (sel) {
      const n = sel.caminho.length;
      const cands = candidatas().filter((j) => j.caminho[n] === sq);
      if (cands.length) {
        const j = cands[0];
        sel.caminho.push(sq);
        if (j.capturas.length) sel.presas.push(j.capturas[n]);
        colocar(elPecas.get(sel.de), sq);
        if (sel.caminho.length === j.caminho.length) return executar(j, true);
        return desenhar();
      }
      largar();
    }
    if (T.legais.some((j) => j.de === sq)) sel = { de: sq, caminho: [], presas: [] };
    else if (Math.sign(T.tab[sq]) === T.humano) {
      recado = explicar(sq);
      const el = elPecas.get(sq);
      el.classList.remove('abana');
      void el.offsetWidth; // recomeça a animação
      el.classList.add('abana');
    }
    desenhar();
  }

  /** Faz a jogada no motor e anima-a. `jaMovida`: o jogador já levou a peça até ao fim, toque a toque. */
  function executar(j, jaMovida) {
    const el = elPecas.get(j.de);
    const r = jogar(j);
    ocupado = true;
    sel = null;
    recado = '';
    elPecas.delete(j.de);
    el.classList.remove('pode', 'escolhida');
    el.classList.add('anda');
    const passos = jaMovida ? [] : j.caminho;
    passos.forEach((sq, k) => depois(k * PASSO, () => {
      colocar(el, sq);
      if (k > 0) retirar(j.capturas[k - 1]);
    }));
    desenhar();
    depois(jaMovida ? 160 : passos.length * PASSO, () => {
      for (const sq of j.capturas) retirar(sq);
      elPecas.set(j.para, el);
      el.classList.remove('anda');
      if (r.coroada) el.classList.add('dama', 'coroada');
      ocupado = false;
      guardar();
      desenhar();
      continuar();
    });
  }

  function continuar() {
    if (T.fim) return depois(700, fimDaPartida);
    if (T.vez !== T.humano) {
      const t0 = Date.now();
      depois(ESPERA_IA, () => {
        const j = escolherJogada();
        depois(Math.max(0, 250 - (Date.now() - t0 - ESPERA_IA)), () => executar(j, false));
      });
    }
  }

  function fimDaPartida() {
    const restam = [pecas(T.humano), pecas(-T.humano)];
    const motivo = T.motivo;
    const r = fecharPartida();
    fimDeJogo = r.fimDeJogo;
    let titulo = r.vencedor < 0 ? 'Empate' : r.vencedor === 0 ? 'Ganhaste a partida!' : 'Perdeste a partida…';
    let estado = r.vencedor < 0 ? 'empate' : r.vencedor === 0 ? 'vitoria' : 'derrota';
    if (fimDeJogo) {
      const campeao = T.jogos[0] > T.jogos[1];
      titulo = campeao ? 'Vitória! O jogo é teu!' : 'Derrota — o Duarte ganhou o jogo';
      estado = campeao ? 'campeao' : 'eliminado';
    }
    const quem = r.vencedor === 0 ? ['Capturaste', 'O Duarte ficou'] : ['O Duarte capturou', 'Ficaste'];
    const texto = {
      capturas: `${quem[0]} as peças todas.`,
      bloqueio: `${quem[1]} sem jogadas possíveis.`,
      damas: `Empate: ${LANCES_DAMAS} lances de dama de cada um, sem capturas nem peões movidos.`,
      final: `Empate: três damas contra uma, sem vitória em ${LANCES_FINAL} lances.`,
    }[motivo];

    if (fimDeJogo) { try { localStorage.removeItem(CHAVE); } catch { /* ignora */ } } else guardar();
    desenhar();
    mostrarFim({
      estado,
      titulo,
      etiqueta: 'Peças no tabuleiro',
      texto,
      pontos: restam,
      nomes: NOMES,
      jogos: T.jogos,
      novos: [r.vencedor === 0 ? 1 : 0, r.vencedor === 1 ? 1 : 0],
      meta: JOGOS_PARA_GANHAR,
      botao: fimDeJogo ? 'Novo jogo' : 'Próxima partida',
    });
  }

  function arrancar() {
    epoca++;
    sel = null;
    ocupado = false;
    recado = '';
    construir();
    camada.classList.remove('entra');
    void camada.offsetWidth;
    camada.classList.add('entra');
    desenhar();
    continuar();
  }

  /** Partida nova. As cores trocam de partida para partida; as brancas jogam primeiro. */
  function comecarPartida(humano) {
    novaPartida({ humano });
    guardar();
    arrancar();
  }

  function novoJogo() {
    T.jogos = [0, 0];
    fimDeJogo = false;
    comecarPartida(1);
  }

  $('fim-btn').addEventListener('click', () => {
    $('dlg-fim').close();
    if (fimDeJogo) novoJogo(); else comecarPartida(-T.humano);
  });
  $('dlg-fim').addEventListener('cancel', (e) => { e.preventDefault(); $('fim-btn').click(); });

  $('btn-novo').addEventListener('click', () => {
    const aMeio = T.jogos[0] + T.jogos[1] > 0 || T.lances > 0;
    if (!aMeio || confirm('Começar um jogo novo? O resultado atual será apagado.')) novoJogo();
  });

  $('btn-nivel').addEventListener('click', () => {
    T.nivel = (T.nivel + 1) % NIVEIS.length;
    guardar();
    desenhar();
  });

  $('btn-regras').addEventListener('click', () => $('dlg-regras').showModal());
  $('dlg-regras').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  criarTabuleiro();
  // damas.html?demo=N joga N lances sozinho antes de mostrar o tabuleiro (para capturas de ecrã).
  const demo = Number(new URLSearchParams(location.search).get('demo')) || 0;
  if (demo) {
    novaPartida({ humano: 1 });
    for (let k = 0; k < demo && !T.fim; k++) jogar(escolherJogada(1));
    arrancar();
  } else if (carregar()) arrancar();
  else comecarPartida(T.humano);
})();
