// Enigma da mata: a grade, as dicas e o sorteio das partidas.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../mapa.js');

function ctx(seed) {
  let a = seed >>> 0;
  const random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const randomInt = (n) => Math.floor(random() * n);
  return {
    random,
    randomInt,
    shuffle(items) {
      const l = items.slice();
      for (let i = l.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [l[i], l[j]] = [l[j], l[i]];
      }
      return l;
    },
  };
}
const all = [...Array(M.SIZE).keys()];

test('a grade: vizinhos de mão dupla, e a distância é a do menor caminho', () => {
  for (const i of all) {
    assert.ok(M.NEAR[i].length >= 2 && M.NEAR[i].length <= 6);
    for (const j of M.NEAR[i]) assert.ok(M.NEAR[j].includes(i));
  }
  for (const from of [0, 11, 53, 96, 107]) { // confere a conta andando de vizinho em vizinho
    const dist = Array(M.SIZE).fill(-1);
    dist[from] = 0;
    const line = [from];
    for (const i of line) for (const j of M.NEAR[i]) if (dist[j] < 0) { dist[j] = dist[i] + 1; line.push(j); }
    for (const i of all) assert.equal(M.steps(from, i), dist[i]);
  }
});

test('as dicas: 23 no normal, 48 no avançado, e o contrário é mesmo o contrário', () => {
  assert.equal(M.pool('normal').length, 23);
  assert.equal(M.pool('avancado').length, 48);
  for (const level of M.LEVELS) assert.equal(new Set(M.pool(level)).size, M.pool(level).length);
  const { map } = M.deal(ctx(3), 4, 'avancado');
  for (const clue of M.pool('avancado').filter((c) => !M.isNot(c))) {
    const yes = M.mask(map, clue);
    const no = M.mask(map, `-${clue}`);
    assert.ok(all.every((i) => yes[i] !== no[i]), clue);
    for (const i of M.cited(map, clue)) assert.ok(yes[i], 'o próprio lugar conta: zero passos');
  }
});

test('o mapa: os cinco terrenos equilibrados, três territórios de cada bicho, uma oca e um ipê de cada cor', () => {
  for (let s = 1; s <= 40; s++) for (const level of M.LEVELS) {
    const { map } = M.deal(ctx(s), 4, level);
    assert.equal(map.terrain.length, M.SIZE);
    for (const t of M.TERRAINS) {
      const n = [...map.terrain].filter((x) => x === t).length;
      assert.ok(n >= 14 && n <= 30, `${t}: ${n}`);
    }
    for (const who of M.BEINGS) {
      const seen = new Set();
      let groups = 0;
      for (const i of all) {
        if (map.land[i] !== who || seen.has(i)) continue;
        groups++;
        const line = [i];
        seen.add(i);
        for (const j of line) for (const k of M.NEAR[j]) if (map.land[k] === who && !seen.has(k)) { seen.add(k); line.push(k); }
        assert.ok(line.length >= 3 && line.length <= 5);
      }
      assert.equal(groups, 3);
    }
    const colors = level === 'avancado' ? 4 : 3;
    assert.equal(map.marks.length, 2 * colors);
    assert.equal(new Set(map.marks.map((m) => m.kind + m.color)).size, 2 * colors);
    for (const a of map.marks) for (const b of map.marks) if (a !== b) assert.ok(M.steps(a.i, b.i) > 1);
  }
});

test('muitas partidas, em todos os tamanhos: um lugar só, nenhuma dica sobra e nenhuma entrega o jogo', () => {
  for (const level of M.LEVELS) for (const n of [3, 4, 5]) {
    const targets = new Set();
    for (let s = 1; s <= 120; s++) {
      const { map, clues, target } = M.deal(ctx(s * 977 + n), n, level);
      targets.add(target);
      assert.equal(new Set(clues).size, n);
      const masks = clues.map((c) => M.mask(map, c));
      const left = (list) => all.filter((i) => list.every((m) => m[i]));
      assert.deepEqual(left(masks), [target]);
      masks.forEach((m, k) => {
        const size = m.filter(Boolean).length;
        assert.ok(size >= M.FEWEST && size <= M.MOST, `${clues[k]} deixa ${size}`);
        assert.ok(left(masks.filter((_, j) => j !== k)).length >= M.LEFT_OUT[n], `sem ${clues[k]} ainda sobra um só`);
      });
      const hints = M.trueHints(clues);
      assert.ok(hints.length);
      for (const x of hints) assert.ok(clues.every((c) => !M.about(c, x)));
    }
    assert.ok(targets.size > 45, 'o Saci aparece em todo canto do mapa');
  }
});

test('o mesmo sorteio dá a mesma partida', () => {
  for (const n of [3, 4, 5]) assert.deepEqual(M.deal(ctx(42), n, 'normal'), M.deal(ctx(42), n, 'normal'));
});

test('o que ainda pode ser de uma pessoa: a dica dela nunca some, e só as marcas dela contam', () => {
  for (let s = 1; s <= 30; s++) for (const level of M.LEVELS) {
    const { map, clues } = M.deal(ctx(s + 500), 4, level);
    const c = ctx(s);
    clues.forEach((clue) => {
      const m = M.mask(map, clue);
      const yes = [];
      const no = [];
      let before = M.pool(level).length;
      assert.equal(M.possible(map, level, { yes, no }).length, before);
      for (const i of c.shuffle(all).slice(0, 14)) {
        (m[i] ? yes : no).push(i);
        const list = M.possible(map, level, { yes, no });
        assert.ok(list.includes(clue));
        assert.ok(list.length <= before);
        before = list.length;
        for (const x of list) assert.ok(yes.every((j) => M.fits(map, x, j)) && no.every((j) => !M.fits(map, x, j)));
      }
    });
  }
  // marcas que nenhuma dica explica (alguém marcou errado): fica vazio, sem quebrar
  const { map } = M.deal(ctx(9), 3, 'normal');
  assert.deepEqual(M.possible(map, 'normal', { yes: all, no: [] }), []);
});
