'use strict';

/* Sudoku: motor (gerador com solução única, por nível) e interface.
   Casas numeradas 0–80 (fila × 9 + coluna); 0 = casa vazia. */

// ---------- Motor ----------

const NIVEIS = [
  // pistas: quantas casas ficam preenchidas (o gerador para quando lá chega ou já não pode tirar mais);
  // simples: a grelha tem de se resolver só com «casa com um único número» e «número com uma única casa».
  { nome: 'Fácil', pistas: 40, simples: true },
  { nome: 'Médio', pistas: 31, simples: true },
  { nome: 'Difícil', pistas: 24, simples: false },
];

const FILA = (c) => Math.floor(c / 9);
const COLUNA = (c) => c % 9;
const CAIXA = (c) => Math.floor(FILA(c) / 3) * 3 + Math.floor(COLUNA(c) / 3);

/** VIZINHOS[c]: as 20 casas que partilham fila, coluna ou caixa com c. */
const VIZINHOS = Array.from({ length: 81 }, (_, c) => {
  const v = [];
  for (let o = 0; o < 81; o++) {
    if (o !== c && (FILA(o) === FILA(c) || COLUNA(o) === COLUNA(c) || CAIXA(o) === CAIXA(c))) v.push(o);
  }
  return v;
});

/** As 27 unidades (9 filas, 9 colunas, 9 caixas), cada uma com as suas 9 casas. */
const UNIDADES = [];
for (let i = 0; i < 9; i++) {
  UNIDADES.push(Array.from({ length: 9 }, (_, k) => i * 9 + k));
  UNIDADES.push(Array.from({ length: 9 }, (_, k) => k * 9 + i));
  UNIDADES.push(Array.from({ length: 9 }, (_, k) => (Math.floor(i / 3) * 3 + Math.floor(k / 3)) * 9 + (i % 3) * 3 + (k % 3)));
}

const U = {
  nivel: 0,
  inicial: [],   // pistas (números fixos)
  solucao: [],
  grelha: [],    // o que está escrito agora (pistas + números do jogador)
  ajudas: [],    // casas preenchidas com a ajuda
  tempo: 0,      // segundos a jogar
  pistasUsadas: 0,
  fim: false,
};

function baralhar(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Números (1–9) que cabem na casa c sem repetir na fila, coluna ou caixa. */
function possiveis(g, c) {
  const usados = new Set();
  for (const v of VIZINHOS[c]) if (g[v]) usados.add(g[v]);
  const r = [];
  for (let n = 1; n <= 9; n++) if (!usados.has(n)) r.push(n);
  return r;
}

/** Máscara de bits dos números possíveis (bit n = número n). */
function mascara(g, c) {
  let m = 0b1111111110;
  for (const v of VIZINHOS[c]) m &= ~(1 << g[v]);
  return m;
}

const BITS = (m) => { let k = 0; while (m) { m &= m - 1; k++; } return k; };

/** Conta soluções até `limite` (procura com retrocesso, escolhendo a casa com menos opções). */
function contarSolucoes(g0, limite = 2) {
  const g = g0.slice();
  let total = 0;
  (function procura() {
    let melhor = -1;
    let melhorM = 0;
    let menos = 10;
    for (let c = 0; c < 81; c++) {
      if (g[c]) continue;
      const m = mascara(g, c);
      const k = BITS(m);
      if (k === 0) return;
      if (k < menos) { menos = k; melhor = c; melhorM = m; if (k === 1) break; }
    }
    if (melhor < 0) { total++; return; }
    for (let n = 1; n <= 9 && total < limite; n++) {
      if (!(melhorM & (1 << n))) continue;
      g[melhor] = n;
      procura();
    }
    g[melhor] = 0;
  })();
  return total;
}

/** Grelha completa ao acaso. */
function grelhaCheia(rnd = Math.random) {
  const g = new Array(81).fill(0);
  (function enche(c) {
    if (c === 81) return true;
    for (const n of baralhar([1, 2, 3, 4, 5, 6, 7, 8, 9], rnd)) {
      if (!(mascara(g, c) & (1 << n))) continue;
      g[c] = n;
      if (enche(c + 1)) return true;
    }
    g[c] = 0;
    return false;
  })(0);
  return g;
}

/** Tenta resolver só com as duas regras simples (casa única e número único). Devolve true se acabar. */
function resolveSimples(g0) {
  const g = g0.slice();
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (let c = 0; c < 81; c++) {
      if (g[c]) continue;
      const m = mascara(g, c);
      if (m === 0) return false;
      if (BITS(m) === 1) { g[c] = 31 - Math.clz32(m); mudou = true; }
    }
    for (const u of UNIDADES) {
      for (let n = 1; n <= 9; n++) {
        let onde = -1;
        let quantas = 0;
        for (const c of u) {
          if (g[c] === n) { quantas = -1; break; }
          if (!g[c] && (mascara(g, c) & (1 << n))) { onde = c; quantas++; }
        }
        if (quantas === 1) { g[onde] = n; mudou = true; }
      }
    }
  }
  return g.every((v) => v);
}

/** Gera { inicial, solucao } para o nível dado. */
function gerar(nivel, rnd = Math.random) {
  const cfg = NIVEIS[nivel];
  for (let tentativa = 0; ; tentativa++) {
    const solucao = grelhaCheia(rnd);
    const g = solucao.slice();
    let pistas = 81;
    for (const c of baralhar([...Array(81).keys()], rnd)) {
      if (pistas <= cfg.pistas) break;
      const guardado = g[c];
      g[c] = 0;
      if (contarSolucoes(g) !== 1 || (cfg.simples && !resolveSimples(g))) g[c] = guardado;
      else pistas--;
    }
    // O difícil tem de precisar de mais do que as regras simples (ao fim de algumas tentativas aceita-se o que houver).
    if (!cfg.simples && resolveSimples(g) && tentativa < 8) continue;
    if (pistas > cfg.pistas + 4 && tentativa < 8) continue;
    return { inicial: g, solucao };
  }
}

function novaPartida(nivel = U.nivel, rnd = Math.random) {
  const { inicial, solucao } = gerar(nivel, rnd);
  Object.assign(U, {
    nivel, inicial, solucao, grelha: inicial.slice(), ajudas: [], tempo: 0, pistasUsadas: 0, fim: false,
  });
}

/** Escreve n (1–9) ou apaga (0) a casa c. Devolve false se não for permitido. */
function escrever(c, n) {
  if (U.fim || U.inicial[c]) return false;
  if (n && !possiveis(U.grelha, c).includes(n)) return false;
  U.grelha[c] = n;
  U.ajudas = U.ajudas.filter((a) => a !== c);
  U.fim = U.grelha.every((v, i) => v === U.solucao[i]);
  return true;
}

/** Casas preenchidas pelo jogador com um número que não é o da solução. */
const erradas = () => U.grelha.map((v, c) => (v && v !== U.solucao[c] ? c : -1)).filter((c) => c >= 0);

/** Ajuda: põe o número certo na casa c (se estiver vazia ou errada). */
function ajudar(c) {
  if (U.fim || U.inicial[c] || U.grelha[c] === U.solucao[c]) return false;
  U.grelha[c] = U.solucao[c];
  U.ajudas.push(c);
  U.pistasUsadas++;
  // Números do jogador que deixaram de caber (repetem o que a ajuda pôs) saem.
  for (const v of VIZINHOS[c]) if (!U.inicial[v] && U.grelha[v] === U.solucao[c]) U.grelha[v] = 0;
  U.fim = U.grelha.every((v, i) => v === U.solucao[i]);
  return true;
}

if (typeof module !== 'undefined') {
  module.exports = { U, NIVEIS, VIZINHOS, UNIDADES, possiveis, contarSolucoes, resolveSimples, gerar, novaPartida, escrever, ajudar, erradas };
}

// ---------- Interface ----------

if (typeof document !== 'undefined') (() => {
  const $ = (id) => document.getElementById(id);
  const CHAVE = 'sudoku-v1';
  const tab = $('tab');
  const lista = $('numeros');
  let sel = -1;
  let melhor = {};       // melhor tempo por nível (sem ajudas)
  let relogio = 0;
  let ultimoTique = 0;

  const tempoTxt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  function guardar() {
    try {
      localStorage.setItem(CHAVE, JSON.stringify({
        melhor,
        partida: { nivel: U.nivel, inicial: U.inicial, solucao: U.solucao, grelha: U.grelha, ajudas: U.ajudas, tempo: U.tempo, pistasUsadas: U.pistasUsadas, fim: U.fim },
      }));
    } catch { /* sem armazenamento */ }
  }

  function carregar() {
    try {
      const d = JSON.parse(localStorage.getItem(CHAVE));
      if (!d) return false;
      melhor = d.melhor || {};
      const p = d.partida;
      if (!p || p.fim || !Array.isArray(p.grelha) || p.grelha.length !== 81) {
        if (p && NIVEIS[p.nivel]) U.nivel = p.nivel;
        return false;
      }
      Object.assign(U, p);
      return true;
    } catch { return false; }
  }

  // As 81 casas, criadas uma vez.
  const casas = [];
  for (let c = 0; c < 81; c++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sd-casa';
    if (COLUNA(c) % 3 === 2 && COLUNA(c) < 8) b.classList.add('sd-dir');
    if (FILA(c) % 3 === 2 && FILA(c) < 8) b.classList.add('sd-baixo-c');
    b.addEventListener('click', () => escolher(c));
    tab.append(b);
    casas.push(b);
  }

  function escolher(c) {
    sel = sel === c && !U.inicial[c] ? -1 : c;
    desenhar();
  }

  function desenhar() {
    const valorSel = sel >= 0 ? U.grelha[sel] : 0;
    const vizinhos = sel >= 0 ? new Set(VIZINHOS[sel]) : new Set();
    for (let c = 0; c < 81; c++) {
      const b = casas[c];
      const v = U.grelha[c];
      b.textContent = v || '';
      b.classList.toggle('sd-fixa', Boolean(U.inicial[c]));
      b.classList.toggle('sd-ajuda', U.ajudas.includes(c));
      b.classList.toggle('sd-sel', c === sel);
      b.classList.toggle('sd-linha', vizinhos.has(c));
      b.classList.toggle('sd-igual', Boolean(valorSel) && v === valorSel && c !== sel);
      b.setAttribute('aria-label', `Fila ${FILA(c) + 1}, coluna ${COLUNA(c) + 1}: ${v || 'vazia'}`);
    }
    tab.classList.toggle('sd-acabou', U.fim);

    // Lista dos números possíveis para a casa escolhida.
    const pode = sel >= 0 && !U.inicial[sel] && !U.fim;
    lista.classList.toggle('sd-aberta', pode);
    lista.replaceChildren();
    if (pode) {
      const p = possiveis(U.grelha, sel).filter((n) => n !== U.grelha[sel]);
      if (U.grelha[sel] && !p.includes(U.grelha[sel])) p.push(U.grelha[sel]);
      p.sort((a, b) => a - b);
      for (const n of p) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sd-num';
        b.classList.toggle('sd-atual', n === U.grelha[sel]);
        b.textContent = n;
        b.addEventListener('click', () => porNumero(n));
        lista.append(b);
      }
      if (U.grelha[sel]) lista.append(botao('sd-acao', '⌫', 'Apagar', () => porNumero(0)));
      lista.append(botao('sd-acao', '💡', 'Ajuda', () => pedirAjuda()));
    }

    let txt = '';
    if (U.fim) txt = 'Sudoku completo! 🎉';
    else if (sel < 0) txt = 'Toca numa casa vazia para ver os números que lá cabem.';
    else if (U.inicial[sel]) txt = `O ${U.inicial[sel]} já vinha no tabuleiro.`;
    else if (!possiveis(U.grelha, sel).length && !U.grelha[sel]) txt = 'Nenhum número cabe aqui: há um engano noutra casa. Usa a ajuda ou apaga números.';
    else if (U.grelha[sel]) txt = 'Escolhe outro número ou apaga este.';
    else txt = 'Números que cabem nesta casa:';
    $('estado').textContent = txt;

    $('nivel-nome').textContent = NIVEIS[U.nivel].nome;
    $('cheias').textContent = U.grelha.filter((v) => v).length;
    $('ajudas').textContent = U.pistasUsadas;
    $('tempo').textContent = tempoTxt(U.tempo);
  }

  function botao(classe, icone, texto, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = classe;
    b.innerHTML = `<span aria-hidden="true">${icone}</span><small>${texto}</small>`;
    b.setAttribute('aria-label', texto);
    b.addEventListener('click', fn);
    return b;
  }

  function porNumero(n) {
    if (sel < 0 || !escrever(sel, n)) return;
    const b = casas[sel];
    b.classList.remove('sd-entra');
    void b.offsetWidth;
    if (n) b.classList.add('sd-entra');
    depoisDeJogar();
  }

  function pedirAjuda() {
    let c = sel;
    if (c < 0 || U.inicial[c] || U.grelha[c] === U.solucao[c]) {
      // Sem casa escolhida: corrige a primeira errada, ou preenche uma vazia.
      c = erradas()[0] ?? U.grelha.findIndex((v) => !v);
    }
    if (c < 0 || !ajudar(c)) return;
    sel = c;
    casas[c].classList.remove('sd-entra');
    void casas[c].offsetWidth;
    casas[c].classList.add('sd-entra');
    depoisDeJogar();
  }

  function depoisDeJogar() {
    if (U.fim) {
      sel = -1;
      tab.classList.add('sd-festa');
      setTimeout(() => tab.classList.remove('sd-festa'), 1500);
    }
    guardar();
    desenhar();
    if (U.fim) setTimeout(acabou, 900);
  }

  function acabou() {
    const nivel = NIVEIS[U.nivel].nome;
    const anterior = melhor[U.nivel];
    const conta = U.pistasUsadas === 0;
    const recorde = conta && (!anterior || U.tempo < anterior);
    if (recorde) melhor[U.nivel] = Math.floor(U.tempo);
    guardar();
    mostrarFim({
      estado: recorde ? 'campeao' : 'vitoria',
      icone: recorde ? '🏆' : '🧩',
      titulo: 'Sudoku resolvido!',
      etiqueta: `Nível ${nivel}`,
      linhas: [
        { nome: 'Tempo', eu: true, etiqueta: recorde ? '★' : '', mais: recorde ? 1 : 0, total: tempoTxt(U.tempo), barra: 100 },
        { nome: 'Ajudas', etiqueta: '', mais: 0, total: U.pistasUsadas, barra: Math.min(100, U.pistasUsadas * 10) },
      ],
      texto: !conta ? `Para contar como recorde, tenta resolver sem ajudas${anterior ? ` (o teu melhor é ${tempoTxt(anterior)})` : ''}.`
        : recorde && anterior ? `Novo recorde no nível ${nivel}! O anterior era ${tempoTxt(anterior)}.`
          : recorde ? `É o teu primeiro recorde no nível ${nivel}.`
            : `O teu recorde no nível ${nivel} é ${tempoTxt(anterior)}.`,
      botao: 'Novo sudoku',
    });
  }

  function comecar(nivel) {
    novaPartida(nivel);
    sel = -1;
    guardar();
    tab.classList.remove('sd-entra');
    void tab.offsetWidth;
    tab.classList.add('sd-entra');
    desenhar();
  }

  // Relógio: só conta com a página visível e o jogo a decorrer.
  function tique(t) {
    if (ultimoTique && !U.fim && !document.hidden && !document.querySelector('dialog[open]')) {
      const antes = Math.floor(U.tempo);
      U.tempo += Math.min(1, (t - ultimoTique) / 1000);
      if (Math.floor(U.tempo) !== antes) {
        $('tempo').textContent = tempoTxt(U.tempo);
        if (Math.floor(U.tempo) % 5 === 0) guardar();
      }
    }
    ultimoTique = t;
    relogio = requestAnimationFrame(tique);
  }

  // Teclado: setas mexem a seleção, algarismos escrevem, Backspace apaga.
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
    const setas = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
    if (setas[e.key] !== undefined) {
      e.preventDefault();
      if (sel < 0) sel = 40;
      else {
        const f = FILA(sel) + (Math.abs(setas[e.key]) === 9 ? Math.sign(setas[e.key]) : 0);
        const col = COLUNA(sel) + (Math.abs(setas[e.key]) === 1 ? setas[e.key] : 0);
        sel = ((f + 9) % 9) * 9 + ((col + 9) % 9);
      }
      casas[sel].focus();
      desenhar();
    } else if (/^[1-9]$/.test(e.key)) {
      porNumero(Number(e.key));
    } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
      porNumero(0);
    } else if (e.key === 'Escape') {
      sel = -1;
      desenhar();
    }
  });

  // Nível.
  const dlgNivel = $('dlg-nivel');
  function abrirNiveis() {
    const caixa = $('niveis');
    caixa.replaceChildren(...NIVEIS.map((n, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'circuito';
      b.classList.toggle('atual', i === U.nivel);
      const vazias = 81 - n.pistas;
      b.innerHTML = `<span class="sd-estrelas" aria-hidden="true">${'★'.repeat(i + 1)}${'☆'.repeat(2 - i)}</span><span><b>${n.nome}</b><small>${['Cerca de 40 números já postos. Resolve-se só a olhar para cada casa.', 'Cerca de 31 números. É preciso procurar onde cabe cada número.', 'Uns 24 números. Às vezes é preciso pensar vários passos à frente.'][i]}</small>${melhor[i] ? `<em>Recorde: ${tempoTxt(melhor[i])}</em>` : `<em>${vazias} casas para preencher</em>`}</span>`;
      b.addEventListener('click', () => {
        dlgNivel.close();
        comecar(i);
      });
      return b;
    }));
    dlgNivel.showModal();
  }

  $('btn-nivel').addEventListener('click', abrirNiveis);
  $('btn-novo').addEventListener('click', abrirNiveis);
  $('btn-regras').addEventListener('click', () => $('dlg-regras').showModal());
  for (const d of [dlgNivel, $('dlg-regras')]) d.addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  $('fim-btn').addEventListener('click', () => {
    $('dlg-fim').close();
    abrirNiveis();
  });
  $('dlg-fim').addEventListener('cancel', (e) => { e.preventDefault(); $('fim-btn').click(); });
  // Tocar fora do tabuleiro e da lista tira a seleção.
  document.querySelector('.sd-mesa').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) { sel = -1; desenhar(); }
  });

  // Arranque. `sudoku.html?demo=N` preenche N casas certas (para capturas); `&sel=C` escolhe a casa C.
  const q = new URLSearchParams(location.search);
  if (q.has('demo')) {
    novaPartida(Number(q.get('nivel')) || 0);
    let n = Number(q.get('demo')) || 0;
    for (let c = 0; c < 81 && n > 0; c++) if (!U.grelha[c]) { U.grelha[c] = U.solucao[c]; n--; }
    if (q.has('sel')) sel = Number(q.get('sel'));
    else sel = U.grelha.findIndex((v) => !v);
    desenhar();
  } else if (carregar()) {
    desenhar();
  } else {
    novaPartida(U.nivel);
    desenhar();
    abrirNiveis();
  }
  relogio = requestAnimationFrame(tique);
  addEventListener('pagehide', guardar);
})();
