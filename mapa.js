// Enigma da mata — o mapa e as dicas: distâncias, o que cada dica quer dizer e o sorteio de uma partida.
//
// O mapa é uma grade de 12 por 9 lugares de seis lados. Cada lugar tem um terreno, pode estar no território de um
// bicho e pode ter uma oca ou um ipê. Uma partida é um mapa e uma dica para cada mão, e todas as dicas juntas deixam
// um lugar só: é lá que o Saci está. `deal` sorteia tudo isso com o sorteio da sala, que dá o mesmo em todo celular.
//
// Uma dica é um texto curto:
//   RM    fica num destes dois terrenos            1R    a até 1 passo deste terreno
//   1t    a até 1 passo de um território            2o    a até 2 passos de uma oca (2i: de um ipê)
//   2u    a até 2 passos do Curupira (2c: da Cuca)  3a    a até 3 passos de oca ou ipê desta cor
// Com um "-" na frente, é o contrário (só no avançado).
(function (root) {
  'use strict';

  const COLS = 12;
  const ROWS = 9;
  const SIZE = COLS * ROWS;
  const TERRAINS = ['R', 'M', 'S', 'B', 'T'];
  const BEINGS = ['u', 'c'];
  const KINDS = ['o', 'i'];
  const COLORS = ['a', 'b', 'x', 'r']; // a última só no avançado
  const LEVELS = ['normal', 'avancado'];

  // Nenhuma dica deixa menos lugares que isto, nem mais que isto: a primeira entregaria o jogo, a segunda não diz nada.
  const FEWEST = 22;
  const MOST = 84;
  // Quantos lugares sobram, no mínimo, quando falta uma dica qualquer: sem nenhuma delas o lugar não é um só, e quem
  // descobre a dica de uma pessoa não ganha na hora. Com três dicas, faltar uma é conhecer só a dica de mais uma pessoa.
  const LEFT_OUT = { 3: 4, 4: 3, 5: 2 };

  // ---------------------------------------------------------------- a grade

  const colOf = (i) => i % COLS;
  const rowOf = (i) => Math.floor(i / COLS);
  /** Colunas ímpares ficam meio lugar abaixo. Coordenada em que dá para contar passos. */
  const cube = Array.from({ length: SIZE }, (_, i) => {
    const q = colOf(i);
    return [q, rowOf(i) - (q - (q & 1)) / 2];
  });
  const DIST = cube.map(([q, r]) => cube.map(([q2, r2]) => {
    const dq = q - q2;
    const dr = r - r2;
    return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
  }));
  /** Quantos passos de um lugar a outro. */
  const steps = (a, b) => DIST[a][b];
  const NEAR = DIST.map((row) => row.flatMap((d, i) => (d === 1 ? [i] : [])));

  // ---------------------------------------------------------------- as dicas

  const kindOf = (id) => (id.length === 2 && /\d/.test(id[0]) ? id[0] : 'par');
  const isNot = (clue) => clue[0] === '-';
  const idOf = (clue) => (isNot(clue) ? clue.slice(1) : clue);

  /** As dicas possíveis, por tipo, na ordem em que a folha mostra. */
  function groups(level) {
    const pairs = TERRAINS.flatMap((a, i) => TERRAINS.slice(i + 1).map((b) => a + b));
    const colors = level === 'avancado' ? COLORS : COLORS.slice(0, 3);
    return [
      { id: 'par', clues: pairs },
      { id: '1', clues: [...TERRAINS.map((t) => `1${t}`), '1t'] },
      { id: '2', clues: ['2o', '2i', '2u', '2c'] },
      { id: '3', clues: colors.map((c) => `3${c}`) },
    ];
  }
  function pool(level) {
    const ids = groups(level).flatMap((g) => g.clues);
    return level === 'avancado' ? [...ids, ...ids.map((id) => `-${id}`)] : ids;
  }

  /** Os lugares que uma dica cita: o terreno, o território, as ocas… É deles que se contam os passos. */
  function cited(map, clue) {
    const id = idOf(clue);
    const where = (test) => Array.from({ length: SIZE }, (_, i) => i).filter(test);
    if (kindOf(id) === 'par') return where((i) => id.includes(map.terrain[i]));
    const what = id[1];
    if (id[0] === '1') return where(what === 't' ? (i) => map.land[i] !== '.' : (i) => map.terrain[i] === what);
    if (id === '2u' || id === '2c') return where((i) => map.land[i] === what);
    const marks = map.marks.filter((m) => (id[0] === '2' ? m.kind === what : m.color === what));
    return marks.map((m) => m.i);
  }

  /** Para cada lugar, se o Saci pode estar lá segundo a dica. */
  function mask(map, clue) {
    const id = idOf(clue);
    const reach = kindOf(id) === 'par' ? 0 : Number(id[0]);
    const from = cited(map, clue);
    return Array.from({ length: SIZE }, (_, i) => from.some((j) => DIST[i][j] <= reach) !== isNot(clue));
  }
  const fits = (map, clue, i) => mask(map, clue)[i];

  // ---------------------------------------------------------------- a ajuda da mesa

  /**
   * O que a mesa pode pedir quando empaca: uma coisa que ninguém tem. `par`, `1`, `2` e `3` são tipos de dica;
   * `R`, `M`… e `t` são um terreno e os territórios.
   */
  const HINTS = ['par', '1', '2', '3', ...TERRAINS, 't'];
  function about(clue, hint) {
    const id = idOf(clue);
    const kind = kindOf(id);
    if (['par', '1', '2', '3'].includes(hint)) return kind === hint;
    if (hint === 't') return id === '1t' || id === '2u' || id === '2c';
    return kind === 'par' ? id.includes(hint) : id === `1${hint}`;
  }
  const trueHints = (clues) => HINTS.filter((x) => !clues.some((c) => about(c, x)));

  /**
   * Quais dicas ainda podem ser as de uma mão, só pelo que ela já marcou no mapa: `yes` e `no` são os lugares em que
   * disse que pode e que não pode. Uma mão por vez, e nada do que as outras disseram.
   */
  function possible(map, level, { yes, no }, hint = null) {
    return pool(level).filter((clue) => {
      if (hint && about(clue, hint)) return false;
      const m = mask(map, clue);
      return yes.every((i) => m[i]) && no.every((i) => !m[i]);
    });
  }

  // ---------------------------------------------------------------- o sorteio

  /** Manchas de terreno: cada uma cresce de um lugar vazio até uns seis, e ninguém repete o vizinho. */
  function makeTerrain(ctx) {
    const patch = Array(SIZE).fill(-1);
    const cells = [];
    for (const start of ctx.shuffle([...Array(SIZE).keys()])) {
      if (patch[start] >= 0) continue;
      const id = cells.length;
      const mine = [start];
      patch[start] = id;
      const goal = 3 + ctx.randomInt(5);
      while (mine.length < goal) {
        const edge = [...new Set(mine.flatMap((i) => NEAR[i]))].filter((i) => patch[i] < 0).sort((a, b) => a - b);
        if (!edge.length) break;
        const next = edge[ctx.randomInt(edge.length)];
        patch[next] = id;
        mine.push(next);
      }
      cells.push(mine);
    }
    const terrain = Array(SIZE).fill(null);
    const count = Object.fromEntries(TERRAINS.map((t) => [t, 0]));
    // as maiores primeiro: as pequenas, no fim, equilibram a conta
    const order = cells.map((_, id) => id).sort((a, b) => cells[b].length - cells[a].length || a - b);
    for (const id of order) {
      const around = new Set(cells[id].flatMap((i) => NEAR[i]).map((i) => terrain[i]));
      const free = TERRAINS.filter((t) => !around.has(t));
      const mixed = ctx.shuffle(free.length ? free : TERRAINS);
      const pick = mixed.reduce((best, t) => (count[t] < count[best] ? t : best));
      for (const i of cells[id]) terrain[i] = pick;
      count[pick] += cells[id].length;
    }
    return { terrain: terrain.join(''), count };
  }

  /** Três territórios de cada bicho, de 3 a 5 lugares, sem encostar um no outro. */
  function makeLand(ctx) {
    const land = Array(SIZE).fill('.');
    for (const who of ['u', 'c', 'u', 'c', 'u', 'c']) {
      const free = (i) => land[i] === '.' && NEAR[i].every((j) => land[j] === '.');
      const start = ctx.shuffle([...Array(SIZE).keys()]).find(free);
      if (start === undefined) return null;
      const mine = [start];
      const goal = 3 + ctx.randomInt(3);
      while (mine.length < goal) {
        const edge = [...new Set(mine.flatMap((i) => NEAR[i]))].filter((i) => !mine.includes(i) && free(i)).sort((a, b) => a - b);
        if (!edge.length) break;
        mine.push(edge[ctx.randomInt(edge.length)]);
      }
      if (mine.length < 3) return null;
      for (const i of mine) land[i] = who;
    }
    return land.join('');
  }

  /** Uma oca e um ipê de cada cor, com pelo menos um lugar vazio entre eles. */
  function makeMarks(ctx, level) {
    const marks = [];
    for (const color of level === 'avancado' ? COLORS : COLORS.slice(0, 3)) {
      for (const kind of KINDS) {
        const i = ctx.shuffle([...Array(SIZE).keys()]).find((x) => marks.every((m) => DIST[m.i][x] > 1));
        marks.push({ i, kind, color });
      }
    }
    return marks.sort((a, b) => a.i - b.i);
  }

  function makeMap(ctx, level) {
    for (;;) {
      const { terrain, count } = makeTerrain(ctx);
      if (TERRAINS.some((t) => count[t] < 14 || count[t] > 30)) continue;
      const land = makeLand(ctx);
      if (land) return { terrain, land, marks: makeMarks(ctx, level) };
    }
  }

  // Conjuntos de lugares em quatro números de 27 bits, para cruzar dicas depressa.
  const toBits = (m) => [0, 1, 2, 3].map((w) => m.slice(w * 27, w * 27 + 27).reduce((n, on, b) => (on ? n | (1 << b) : n), 0));
  const both = (a, b) => a.map((x, w) => x & b[w]);
  const ALL = toBits(Array(SIZE).fill(true));
  function size(bits) {
    let n = 0;
    for (let x of bits) for (; x; x &= x - 1) n++;
    return n;
  }

  /** Estas dicas deixam um lugar só, e nenhuma sobra? */
  function solves(sets) {
    if (size(sets.reduce(both, ALL)) !== 1) return false;
    return sets.every((_, k) => size(sets.filter((_s, j) => j !== k).reduce(both, ALL)) >= LEFT_OUT[sets.length]);
  }

  /** Um mapa, `n` dicas (3, 4 ou 5) e o lugar do Saci. */
  function deal(ctx, n, level) {
    for (;;) {
      const map = makeMap(ctx, level);
      const all = pool(level).map((clue) => ({ clue, on: mask(map, clue) }))
        .map((c) => ({ ...c, bits: toBits(c.on) }))
        .filter((c) => size(c.bits) >= FEWEST && size(c.bits) <= MOST);
      // com três dicas é bem mais raro dar certo: insiste mais no mesmo mapa, que é o que demora a fazer
      const [targets, tries] = n === 3 ? [24, 90] : [6, 60];
      for (const target of ctx.shuffle([...Array(SIZE).keys()]).slice(0, targets)) {
        const here = all.filter((c) => c.on[target]);
        for (let t = 0; t < tries; t++) {
          const hand = ctx.shuffle(here).slice(0, n);
          const clues = hand.map((c) => c.clue);
          if (hand.length === n && solves(hand.map((c) => c.bits)) && trueHints(clues).length) return { map, clues, target };
        }
      }
    }
  }

  const api = {
    COLS, ROWS, SIZE, TERRAINS, BEINGS, KINDS, COLORS, LEVELS, HINTS, FEWEST, MOST, LEFT_OUT, NEAR,
    colOf, rowOf, steps, kindOf, isNot, idOf, groups, pool, cited, mask, fits, about, trueHints, possible, deal,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Mapa = api;
})(typeof window !== 'undefined' ? window : globalThis);
