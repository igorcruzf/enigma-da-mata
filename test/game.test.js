// Enigma da mata: regras pelo log de eventos da biblioteca de salas (sem rede).
const test = require('node:test');
const assert = require('node:assert/strict');
const Salas = require('../vendor/salas.js');
const M = require('../mapa.js');
const E = require('../game.js');

const GAME = E.definition();
const NAMES = ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fe'];

/** Sorteio repetível, para as partidas ao acaso darem sempre o mesmo. */
function dice(seed) {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

/** Uma mesa de mentira: cada ação entra no log e as regras respondem como na sala de verdade. */
function table(names, seed = '', options = {}) {
  const events = [];
  let ts = 0;
  let seq = 0;
  const push = (type, by, data) => {
    const ev = { id: `ev${seed}${String(++seq).padStart(5, '0')}`, ts: ++ts, by, type, data };
    const d = Salas.derive(GAME, [...events, ev]);
    if (d.rejected.has(ev.id)) throw new Error(d.rejected.get(ev.id));
    events.push(ev);
    t.d = d;
    return d;
  };
  const ids = names.map((x) => x.toLowerCase());
  const t = {
    ids,
    d: null,
    events,
    act: (by, type, data = {}) => push(type, by, type.startsWith('$') ? data : { step: t.st.step, ...data }),
    get st() { return t.d.state; },
    view: (pid) => E.viewFor(t.st, pid, t.d.roster, () => true),
    get actor() { return t.view(ids[0]).actor; },
    hands: (id) => E.handsOf(t.st, id),
    ok: (k, i) => M.fits(t.st.map, t.st.hands[k].clue, i),
    /** Os lugares em que esta mão pode pôr esta marca, segundo a dica dela. */
    spots: (k, yes) => [...Array(M.SIZE).keys()].filter((i) => t.st.cubes[i] === undefined && !E.hasMark(t.st, i, k) && t.ok(k, i) === yes),
    /** Faz as marcas do começo, sempre certas. */
    opening() {
      while (t.st.phase === 'place') {
        const [k] = t.hands(t.st.turn);
        t.act(t.st.turn, 'place', { hex: t.spots(k, false)[0], hand: k });
      }
      return t;
    },
    /** Responde o que a dica diz. */
    honest() {
      const who = t.st.pawn.queue[0];
      const i = t.st.pawn.hex;
      const no = E.silent(t.st, i, who).find((k) => !t.ok(k, i));
      return t.act(who, 'answer', no === undefined ? { yes: true } : { yes: false, hand: no });
    },
    /** Paga com um "não pode" certo. */
    pay() {
      const [k] = t.hands(t.st.turn);
      return t.act(t.st.turn, 'place', { hex: t.spots(k, false)[0], hand: k });
    },
  };
  push('$create', ids[0], { options });
  ids.forEach((id, i) => push('$join', id, { name: names[i] }));
  return t;
}
const begin = (count, seed, options) => {
  const t = table(NAMES.slice(0, count), seed, options);
  t.act('ana', 'start');
  return t;
};
const others = (t, id) => t.st.order.filter((x) => x !== id);
/** Um lugar em que esta pessoa ainda não falou nada e responderia isto. */
const placeWhere = (t, id, yes) => [...Array(M.SIZE).keys()].find((i) => t.st.cubes[i] === undefined && E.silent(t.st, i, id).length === t.hands(id).length && t.hands(id).every((k) => t.ok(k, i)) === yes);

test('começa com 2 a 5 pessoas, uma dica para cada uma, e com duas pessoas são duas dicas', () => {
  const solo = table(['Ana']);
  assert.throws(() => solo.act('ana', 'start'), /pelo menos 2/);
  for (let n = 2; n <= 5; n++) {
    const t = begin(n, `n${n}`);
    assert.equal(t.st.phase, 'place');
    assert.equal(t.st.hands.length, n === 2 ? 4 : n);
    for (const id of t.ids) assert.equal(t.hands(id).length, n === 2 ? 2 : 1);
    assert.equal(new Set(t.st.hands.map((x) => x.clue)).size, t.st.hands.length, 'dicas todas diferentes');
  }
  const t = table(NAMES.slice(0, 5));
  assert.throws(() => t.act('fe', '$join', { name: 'Fe' }), /cheia/);
  assert.throws(() => t.act('bia', 'start'), /organiza/);
});

test('as marcas do começo: duas voltas na roda, uma por vez', () => {
  const t = begin(3, 'p');
  const ring = [...t.st.order, ...t.st.order];
  for (const id of ring) {
    assert.equal(t.st.phase, 'place');
    assert.equal(t.st.turn, id);
    const [k] = t.hands(id);
    const other = others(t, id)[0];
    assert.throws(() => t.act(other, 'place', { hex: 5 }), /outra pessoa/);
    t.act(id, 'place', { hex: t.spots(k, false)[0] });
  }
  assert.equal(Object.keys(t.st.cubes).length, 6);
  assert.equal(t.st.phase, 'turn');
  assert.equal(t.st.turn, t.st.order[0]);
});

test('perguntar: "pode" põe uma redonda e passa a vez; "não pode" faz quem perguntou pagar', () => {
  const t = begin(3, 'q').opening();
  const [a, b, c] = t.st.order;
  const yes = placeWhere(t, b, true);
  t.act(a, 'ask', { hex: yes, to: b });
  assert.equal(t.st.phase, 'answer');
  assert.equal(t.view(c).actor, b);
  assert.throws(() => t.act(c, 'answer', { yes: true }), /outra pessoa/);
  assert.throws(() => t.act(a, 'answer', { yes: true }), /outra pessoa/);
  t.act(b, 'answer', { yes: true });
  assert.deepEqual(t.st.discs[yes], t.hands(b));
  assert.deepEqual([t.st.phase, t.st.turn], ['turn', b]);
  const no = placeWhere(t, a, false);
  t.act(b, 'ask', { hex: no, to: a });
  t.act(a, 'answer', { yes: false });
  assert.equal(t.st.cubes[no], t.hands(a)[0]);
  assert.deepEqual([t.st.phase, t.st.turn, t.view(b).acting], ['pay', b, true]);
  t.pay();
  assert.deepEqual([t.st.phase, t.st.turn], ['turn', c]);
});

test('onde não dá para perguntar, procurar nem marcar', () => {
  const t = begin(3, 'r').opening();
  const [a, b] = t.st.order;
  const out = Number(Object.keys(t.st.cubes)[0]);
  for (const [type, data] of [['ask', { hex: out, to: b }], ['search', { hex: out }]]) assert.throws(() => t.act(a, type, data), /já saiu/);
  for (const hex of [-1, 108, 1.5, null, '3']) assert.throws(() => t.act(a, 'search', { hex }), /inválido/);
  const i = placeWhere(t, b, true);
  assert.throws(() => t.act(a, 'ask', { hex: i, to: a }), /alguém/);
  t.act(a, 'ask', { hex: i, to: b });
  t.act(b, 'answer', { yes: true });
  t.act(b, 'ask', { hex: placeWhere(t, a, true), to: a });
  t.honest();
  const third = t.st.turn;
  assert.throws(() => t.act(third, 'ask', { hex: i, to: b }), /já respondeu/);
});

test('procurar: a roda responde em ordem, e o primeiro "não pode" acaba com a procura', () => {
  const t = begin(4, 's').opening();
  const [a, b, c, e] = t.st.order;
  const [k] = t.hands(a);
  const i = t.spots(k, true).find((x) => t.ok(t.hands(b)[0], x) && !t.ok(t.hands(c)[0], x));
  t.act(a, 'search', { hex: i });
  assert.deepEqual(t.st.discs[i], [k], 'quem procura marca primeiro');
  assert.deepEqual(t.st.pawn.queue, [b, c, e]);
  t.honest();
  assert.equal(t.st.phase, 'answer');
  t.honest();
  assert.equal(t.st.cubes[i], t.hands(c)[0]);
  assert.deepEqual([t.st.phase, t.st.turn], ['pay', a]);
  assert.equal((t.st.discs[i] || []).includes(t.hands(e)[0]), false, 'a última pessoa nem responde');
  t.pay();
  assert.equal(t.st.turn, b);
});

test('procurar onde já tem marca sua pede outra marca em outro lugar, e quem já respondeu ali não responde de novo', () => {
  const t = begin(3, 'x').opening();
  const [a, b, c] = t.st.order;
  const i = t.st.target;
  t.act(a, 'ask', { hex: i, to: b });
  t.honest();
  t.act(b, 'ask', { hex: i, to: c });
  t.honest();
  t.act(c, 'search', { hex: i });
  assert.equal(t.st.phase, 'extra');
  assert.equal(t.view(c).acting, true);
  const [k] = t.hands(c);
  assert.throws(() => t.act(c, 'place', { hex: i }), /Já tem uma marca/);
  t.act(c, 'place', { hex: t.spots(k, true)[0] });
  assert.deepEqual(t.st.pawn.queue, [a], 'a Bia já tinha dito que pode');
  t.honest();
  assert.deepEqual([t.st.phase, t.st.result.why, t.st.result.winner, t.st.result.hex], ['end', 'achou', c, i]);
  assert.equal(t.st.wins[c], 1);
  assert.deepEqual(t.st.result.wrong, []);
});

test('ninguém avisa quem marca errado: a partida segue, e o fim mostra as marcas que não batiam', () => {
  const t = begin(3, 'e').opening();
  const [a, b, c] = t.st.order;
  // a Bia responde "não pode" justamente no lugar do Saci
  t.act(a, 'ask', { hex: t.st.target, to: b });
  t.act(b, 'answer', { yes: false });
  assert.equal(t.st.phase, 'pay');
  for (const id of t.ids) assert.equal(JSON.stringify(t.view(id)).includes('wrong'), false, 'nada na tela de ninguém');
  t.pay();
  assert.throws(() => t.act(b, 'search', { hex: t.st.target }), /já saiu/);
  // e procuram num lugar errado, em que todo mundo diz que pode
  const other = [...Array(M.SIZE).keys()].find((i) => t.st.cubes[i] === undefined && !t.st.discs[i]);
  t.act(b, 'search', { hex: other });
  t.act(c, 'answer', { yes: true });
  t.act(a, 'answer', { yes: true });
  assert.equal(t.st.phase, 'end');
  assert.deepEqual([t.st.result.why, t.st.result.winner, t.st.result.by], ['engano', null, b]);
  assert.ok(t.st.result.wrong.some((x) => x.i === t.st.target && x.hand === t.hands(b)[0] && !x.yes));
  assert.ok(t.st.result.wrong.some((x) => x.i === other && x.yes));
  assert.deepEqual(t.st.wins, {});
  t.act('ana', 'start');
  assert.equal(t.st.phase, 'place', 'dá para começar outra');
});

test('percebeu que marcou errado: a marca troca, e a que saiu vai para outro lugar', () => {
  const t = begin(3, 'f').opening();
  const [a, b] = t.st.order;
  const [kb] = t.hands(b);
  const i = placeWhere(t, b, true);
  t.act(a, 'ask', { hex: i, to: b });
  t.act(b, 'answer', { yes: false });
  assert.equal(t.st.phase, 'pay');
  const to = t.spots(kb, false)[0];
  assert.throws(() => t.act(a, 'fix', { hex: i, to }), /Não tem marca sua/);
  assert.throws(() => t.act(b, 'fix', { hex: i, to: i }), /outro lugar|já saiu/);
  assert.throws(() => t.act(b, 'fix', { hex: 200, to }), /Não tem marca sua/);
  t.act(b, 'fix', { hex: i, to });
  assert.deepEqual([t.st.cubes[i], t.st.discs[i], t.st.cubes[to]], [undefined, [kb], kb]);
  assert.deepEqual([t.st.phase, t.st.turn], ['turn', b], 'era "pode": ninguém paga, e a vez passa');
  // o contrário, no meio de uma procura
  const [k] = t.hands(b);
  const j = t.spots(k, true)[0];
  t.act(b, 'search', { hex: j });
  const first = t.st.pawn.queue[0];
  t.act(first, 'answer', { yes: true });
  const [kf] = t.hands(first);
  t.act(first, 'fix', { hex: j, to: t.spots(kf, true)[0] });
  assert.deepEqual([t.st.cubes[j], t.st.phase, t.st.turn], [kf, 'pay', b]);
});

test('corrigir um "não pode" no meio de uma procura faz a procura continuar', () => {
  const t = begin(3, 'g').opening();
  const [a, b, c] = t.st.order;
  const i = t.st.target;
  t.act(a, 'search', { hex: i });
  t.act(b, 'answer', { yes: false });
  assert.equal(t.st.phase, 'pay');
  t.act(b, 'fix', { hex: i, to: null });
  assert.deepEqual([t.st.phase, t.st.pawn.queue], ['answer', [c]]);
  t.honest();
  assert.equal(t.st.result.winner, a);
});

test('voltar atrás de uma pergunta só vale antes da resposta, e só para quem perguntou', () => {
  const t = begin(3, 'h').opening();
  const [a, b] = t.st.order;
  t.act(a, 'ask', { hex: placeWhere(t, b, true), to: b });
  assert.throws(() => t.act(b, 'takeBack'), /Agora não/);
  t.act(a, 'takeBack');
  assert.deepEqual([t.st.phase, t.st.turn, t.st.pawn], ['turn', a, null]);
  t.act(a, 'search', { hex: t.spots(t.hands(a)[0], true)[0] });
  assert.throws(() => t.act(a, 'takeBack'), /Agora não/);
});

test('dois toques ao mesmo tempo valem por um', () => {
  const t = begin(3, 'i').opening();
  const [a, b, c] = t.st.order;
  const { step } = t.st;
  t.act(a, 'ask', { hex: placeWhere(t, b, true), to: b, step });
  assert.throws(() => t.act(a, 'ask', { hex: placeWhere(t, c, true), to: c, step }), /já passou/);
  const s2 = t.st.step;
  t.act(b, 'answer', { yes: true, step: s2 });
  assert.throws(() => t.act(b, 'answer', { yes: false, step: s2 }), /já passou/);
  const third = begin(3, 'i2');
  const s3 = third.st.step;
  const id = third.st.turn;
  const list = third.spots(third.hands(id)[0], false);
  third.act(id, 'place', { hex: list[0], step: s3 });
  assert.throws(() => third.act(id, 'place', { hex: list[1], step: s3 }), /já passou/);
});

test('com duas pessoas: um "não pode" de uma das dicas, ou os dois "pode"', () => {
  const t = begin(2, 'two').opening();
  const [a, b] = t.st.order;
  const [k1, k2] = t.hands(b);
  const split = [...Array(M.SIZE).keys()].find((i) => t.st.cubes[i] === undefined && t.ok(k1, i) && !t.ok(k2, i));
  t.act(a, 'ask', { hex: split, to: b });
  assert.throws(() => t.act(b, 'answer', { yes: false }), /Escolha uma/);
  assert.throws(() => t.act(b, 'answer', { yes: false, hand: t.hands(a)[0] }), /Escolha uma/);
  t.act(b, 'answer', { yes: false, hand: k2 });
  assert.equal(t.st.cubes[split], k2);
  assert.equal(t.st.phase, 'pay');
  assert.throws(() => t.act(a, 'place', { hex: 0 }), /Escolha uma|já saiu/);
  t.act(a, 'place', { hex: t.spots(t.hands(a)[1], false)[0], hand: t.hands(a)[1] });
  assert.equal(t.st.turn, b);
  // procurar no lugar certo põe as duas redondas de cada um
  t.act(b, 'search', { hex: t.st.target });
  assert.deepEqual(t.st.discs[t.st.target], [k1, k2]);
  t.honest();
  assert.equal(t.st.result.winner, b);
  assert.equal(t.st.discs[t.st.target].length, 4);
});

test('com duas pessoas: procurar com as duas marcas já no lugar pede duas marcas em outros', () => {
  const t = begin(2, 'two2').opening();
  const [a, b] = t.st.order;
  t.act(a, 'ask', { hex: t.st.target, to: b });
  t.honest();
  assert.equal(t.st.turn, b);
  t.act(b, 'search', { hex: t.st.target });
  assert.deepEqual([t.st.phase, t.st.extra], ['extra', t.hands(b)]);
  for (const k of t.hands(b)) t.act(b, 'place', { hex: t.spots(k, true)[0] });
  assert.equal(t.st.phase, 'answer');
  t.honest();
  assert.equal(t.st.result.winner, b);
});

test('nada da dica de uma pessoa chega à tela de outra, em nenhuma fase', () => {
  for (const n of [2, 3, 5]) for (const level of M.LEVELS) {
    const t = table(NAMES.slice(0, n), `v${n}${level}`, { level });
    t.act('ana', 'start');
    const roll = dice(n);
    const seen = new Set();
    for (let g = 0; g < 400 && t.st.phase !== 'end'; g++) {
      seen.add(t.st.phase);
      for (const me of [...t.ids, null]) {
        const v = t.view(me);
        for (const x of v.hands) {
          assert.equal(x.clue, x.who === me ? t.st.hands[x.k].clue : null, `${me} em ${v.phase}`);
        }
        assert.deepEqual([v.target, v.result], [null, null]);
        const { hands, map, cubes, discs, ...rest } = v;
        for (const x of t.st.hands) if (x.who !== me) assert.equal(JSON.stringify(rest).includes(`"${x.clue}"`), false);
      }
      randomMove(t, roll, true);
    }
    assert.ok(['place', 'turn', 'answer', 'pay'].every((p) => seen.has(p)), [...seen].join());
    assert.equal(t.st.phase, 'end');
    assert.ok(t.view(null).hands.every((x) => x.clue), 'no fim, todas se abrem');
  }
});

/** Uma jogada qualquer que as regras aceitam. Honesta, ou sem olhar a dica. */
function randomMove(t, roll, honest) {
  const any = (list) => list[roll(list.length)];
  const { st } = t;
  const who = t.actor;
  const open = (k) => [...Array(M.SIZE).keys()].filter((i) => st.cubes[i] === undefined && !E.hasMark(st, i, k));
  if (st.phase === 'place' || st.phase === 'pay' || st.phase === 'extra') {
    const yes = st.phase === 'extra';
    const list = (yes ? [st.extra[0]] : t.hands(who)).map((k) => [k, honest ? t.spots(k, yes) : open(k)]).filter(([, spots]) => spots.length);
    if (!list.length) return honest ? t.act(who, 'nowhere') : t.act('ana', 'finish');
    const [k, spots] = any(list);
    return t.act(who, 'place', { hex: any(spots), hand: k });
  }
  if (st.phase === 'answer') {
    if (honest) return t.honest();
    const hand = any(E.silent(st, st.pawn.hex, who));
    return t.act(who, 'answer', roll(3) ? { yes: true } : { yes: false, hand });
  }
  const free = [...Array(M.SIZE).keys()].filter((i) => st.cubes[i] === undefined);
  const mine = t.hands(who);
  const good = honest ? free.filter((i) => mine.every((k) => t.ok(k, i))) : free;
  if (good.length && (!honest || roll(3) === 0)) return t.act(who, 'search', { hex: any(good) });
  const asks = others(t, who).flatMap((to) => free.filter((i) => E.silent(st, i, to).length).map((hex) => ({ hex, to })));
  if (asks.length) return t.act(who, 'ask', any(asks));
  return good.length ? t.act(who, 'search', { hex: any(good) }) : t.act('ana', 'finish');
}

/** Alguém troca uma marca sua, às vezes levando a que saiu para outro lugar. */
function randomFix(t, roll) {
  const { st } = t;
  const list = st.hands.flatMap((x, hand) => [...Array(M.SIZE).keys()].filter((i) => E.hasMark(st, i, hand)).map((hex) => ({ hand, hex })));
  if (!list.length) return;
  const { hand, hex } = list[roll(list.length)];
  const to = [null, ...[...Array(M.SIZE).keys()].filter((i) => i !== hex && st.cubes[i] === undefined && !E.hasMark(st, i, hand) && !(st.pawn && st.pawn.hex === i))];
  t.act(st.hands[hand].who, 'fix', { hand, hex, to: to[roll(to.length)] });
}

test('partidas inteiras ao acaso, honestas, em todos os tamanhos de mesa: sempre acaba no lugar certo', () => {
  for (let n = 2; n <= 5; n++) for (const level of M.LEVELS) for (let s = 0; s < 3; s++) {
    const t = table(NAMES.slice(0, n), `h${n}${level}${s}`, { level });
    t.act('ana', 'start');
    const roll = dice(n * 100 + s);
    for (let g = 0; g < 700 && t.st.phase !== 'end'; g++) randomMove(t, roll, true);
    assert.equal(t.st.phase, 'end', `${n} pessoas, ${level}`);
    assert.deepEqual([t.st.result.why, t.st.result.hex], ['achou', t.st.target]);
    assert.equal(t.st.wins[t.st.result.winner], 1);
    assert.deepEqual(t.st.result.wrong, []);
    for (const [i, list] of Object.entries(t.st.discs)) assert.equal(new Set(list).size, list.length, `sem marca repetida em ${i}`);
  }
});

test('partidas inteiras com todo mundo marcando errado também acabam, e as marcas erradas aparecem', () => {
  let wrong = 0;
  for (let n = 2; n <= 5; n++) for (let s = 0; s < 4; s++) {
    const t = begin(n, `w${n}${s}`);
    const roll = dice(n * 1000 + s);
    for (let g = 0; g < 900 && t.st.phase !== 'end'; g++) {
      randomMove(t, roll, false);
      if (roll(4) === 0 && t.st.phase !== 'end') randomFix(t, roll);
      if (t.st.phase === 'answer') {
        assert.equal(t.st.cubes[t.st.pawn.hex], undefined, 'o lugar em jogo não saiu');
        assert.ok(E.silent(t.st, t.st.pawn.hex, t.st.pawn.queue[0]).length, 'quem responde ainda não respondeu');
      }
      if (t.st.phase === 'pay') assert.notEqual(t.st.cubes[t.st.pawn.hex], undefined, 'só paga quem ouviu um "não pode"');
    }
    assert.equal(t.st.phase, 'end');
    const { why, winner, hex, by } = t.st.result;
    if (why === 'engano') { assert.equal(winner, null); assert.notEqual(hex, t.st.target); assert.ok(by); }
    if (why === 'achou') assert.equal(hex, t.st.target);
    wrong += t.st.result.wrong.length;
  }
  assert.ok(wrong > 20);
});

test('quem chega no meio só acompanha, e joga a próxima', () => {
  const t = begin(3, 'late').opening();
  t.act('duda', '$join', { name: 'Duda' });
  const v = t.view('duda');
  assert.deepEqual([v.playing, v.mine, v.acting], [false, [], false]);
  assert.ok(v.hands.every((x) => x.clue === null));
  assert.throws(() => t.act('duda', 'ask', { hex: 1, to: 'ana' }), /outra pessoa/);
  t.act('ana', 'finish');
  t.act('ana', 'start');
  assert.ok(t.st.order.includes('duda'));
  assert.equal(t.st.hands.length, 4);
});

test('quem sai da sala abre a dica, e a mesa marca por ela', () => {
  const t = begin(4, 'bye').opening();
  const [a, b, c, e] = t.st.order;
  t.act(b, '$leave', { player: b });
  const kb = t.hands(b)[0];
  assert.equal(t.view(c).hands[kb].clue, t.st.hands[kb].clue, 'todo mundo vê a dica de quem saiu');
  assert.throws(() => t.act(a, 'ask', { hex: 3, to: b }), /alguém|já saiu/);
  t.act(a, 'search', { hex: t.st.target });
  assert.equal(t.st.pawn.queue[0], b);
  assert.equal(t.view(c).proxy, true);
  t.act(c, 'answer', { yes: true });
  assert.ok(t.st.discs[t.st.target].includes(kb));
  assert.throws(() => t.act(a, 'answer', { yes: true }), /outra pessoa/, 'só por quem saiu');
  t.honest();
  t.honest();
  assert.equal(t.st.result.winner, a);
  assert.deepEqual(t.st.ranked, [a, c, e]);
});

test('quem sai na própria vez, em cada fase, não trava a roda', () => {
  const inPhase = {
    place: (t) => t,
    turn: (t) => t.opening(),
    pay: (t) => { t.opening(); const [a, b] = t.st.order; t.act(a, 'ask', { hex: placeWhere(t, b, false), to: b }); t.honest(); return t; },
    extra: (t) => {
      t.opening();
      const [a, b, c] = t.st.order;
      t.act(a, 'ask', { hex: t.st.target, to: b }); t.honest();
      t.act(b, 'search', { hex: t.st.target });
      assert.equal(c.length > 0, true);
      return t;
    },
  };
  for (const [phase, go] of Object.entries(inPhase)) {
    const t = go(begin(3, `gone${phase}`));
    assert.equal(t.st.phase, phase);
    const who = t.st.turn;
    t.act(who, '$leave', { player: who });
    assert.notEqual(t.st.turn, who, phase);
    assert.ok(['place', 'turn'].includes(t.st.phase), phase);
    const roll = dice(7);
    const alive = t.ids.filter((id) => id !== who);
    for (let g = 0; g < 700 && t.st.phase !== 'end'; g++) {
      if (t.st.phase === 'answer' && t.st.pawn.queue[0] === who) {
        const k = t.hands(who)[0];
        t.act(alive[0], 'answer', t.ok(k, t.st.pawn.hex) ? { yes: true } : { yes: false });
      } else if (t.st.phase === 'turn') {
        const id = t.st.turn;
        const to = alive.find((x) => x !== id);
        const free = [...Array(M.SIZE).keys()].filter((i) => t.st.cubes[i] === undefined && E.silent(t.st, i, to).length);
        if (free.length && roll(4)) t.act(id, 'ask', { hex: free[roll(free.length)], to });
        else t.act(id, 'search', { hex: t.st.target });
      } else randomMove(t, roll, true);
    }
    assert.equal(t.st.result.why, 'achou', phase);
  }
});

test('quem devia responder sai: a pergunta volta para quem perguntou', () => {
  const t = begin(3, 'ans').opening();
  const [a, b] = t.st.order;
  t.act(a, 'ask', { hex: placeWhere(t, b, true), to: b });
  t.act(b, '$leave', { player: b });
  assert.deepEqual([t.st.phase, t.st.turn, t.st.pawn], ['turn', a, null]);
});

test('quem some por um tempo: a mesa espera, pula a vez ou abre a dica', () => {
  const t = begin(3, 'away').opening();
  const [a, b, c] = t.st.order;
  assert.throws(() => t.act(b, 'skip'), /está na mesa/);
  t.act(b, '$away', { player: a });
  assert.equal(t.view(c).missing, a);
  t.act(c, 'skip');
  assert.equal(t.st.turn, b);
  assert.throws(() => t.act(b, 'ask', { hex: 5, to: a }), /alguém|já saiu/);
  t.act(b, 'search', { hex: t.st.target });
  t.honest();
  assert.deepEqual([t.view(b).actor, t.view(b).missing, t.view(b).proxy], [a, a, false]);
  assert.throws(() => t.act(b, 'answer', { yes: true }), /outra pessoa/, 'sem abrir a dica, ninguém marca por ela');
  t.act(c, 'open');
  assert.equal(t.view(b).proxy, true);
  t.act(a, '$back');
  assert.equal(t.view(b).proxy, false, 'voltou: responde sozinha');
  t.act(a, 'answer', { yes: true });
  assert.equal(t.st.result.winner, b);
});

test('só sobrou uma pessoa: a tela avisa, e dá para encerrar', () => {
  const t = begin(2, 'stuck').opening();
  assert.equal(t.view('ana').stuck, false);
  t.act('ana', '$away', { player: 'bia' });
  assert.equal(t.view('ana').stuck, true);
  t.act('ana', 'finish');
  assert.equal(t.st.phase, 'end');
});

test('encerrar: só quem organiza, em qualquer fase, sem vencedor, e com as dicas abertas', () => {
  const reach = {
    place: (t) => t,
    turn: (t) => t.opening(),
    answer: (t) => { t.opening(); t.act(t.st.turn, 'ask', { hex: placeWhere(t, t.st.order[1], true), to: t.st.order[1] }); return t; },
    pay: (t) => { t.opening(); t.act(t.st.turn, 'ask', { hex: placeWhere(t, t.st.order[1], false), to: t.st.order[1] }); t.honest(); return t; },
  };
  for (const [phase, go] of Object.entries(reach)) {
    const t = go(begin(3, `fin${phase}`));
    assert.equal(t.st.phase, phase);
    assert.throws(() => t.act('bia', 'finish'), /organiza/);
    t.act('ana', 'finish');
    assert.deepEqual([t.st.phase, t.st.result.why, t.st.result.winner], ['end', 'encerrada', null]);
    assert.deepEqual(t.st.wins, {});
    assert.ok(t.view('bia').hands.every((x) => x.clue));
    assert.throws(() => t.act('ana', 'finish'), /Agora não/);
  }
});

test('quem começa muda a cada partida, na ordem de chegada', () => {
  const t = begin(4, 'ring');
  const first = [t.st.order[0]];
  for (let g = 0; g < 4; g++) {
    t.act('ana', 'finish');
    t.act('ana', 'start');
    first.push(t.st.order[0]);
  }
  const from = t.ids.indexOf(first[0]);
  assert.deepEqual(first, [0, 1, 2, 3, 4].map((k) => t.ids[(from + k) % 4]));
});

test('refazer a partida do log dá sempre o mesmo, na mesma página ou em outra', () => {
  const t = begin(4, 'same').opening();
  const again = Salas.derive(E.definition(), t.events);
  assert.deepEqual(again.state, t.st);
  assert.deepEqual(Salas.derive(GAME, t.events).state, t.st);
});

test('a ajuda da mesa: verdadeira, uma vez por partida', () => {
  for (let s = 0; s < 12; s++) {
    const t = begin(3 + (s % 3), `hint${s}`, { level: s % 2 ? 'avancado' : 'normal' });
    t.act('bia', 'hint');
    assert.ok(M.HINTS.includes(t.st.hint));
    assert.ok(t.st.hands.every((x) => !M.about(x.clue, t.st.hint)));
    assert.throws(() => t.act('ana', 'hint'), /já usou/);
  }
});

test('a tela da mesa aponta pela pessoa da vez, e só por ela', () => {
  const t = begin(3, 'point').opening();
  const [a, b] = t.st.order;
  const i = placeWhere(t, b, true);
  t.act(a, 'point', { hex: i });
  assert.equal(t.view(null).point, i);
  assert.throws(() => t.act(b, 'point', { hex: i }), /outra pessoa/);
  t.act(a, 'ask', { hex: i, to: b });
  assert.equal(t.st.point, null);
  assert.throws(() => t.act(b, 'point', { hex: i }), /Agora não/);
});

test('as opções: só quem organiza, só na espera, e valem desde a criação da sala', () => {
  const t = table(['Ana', 'Bia'], 'opt', { mode: 'cada', assist: true, level: 'avancado' });
  assert.deepEqual([t.st.mode, t.st.assist, t.st.level], ['cada', true, 'avancado']);
  assert.throws(() => t.act('bia', 'setMode', { mode: 'tela' }), /organiza/);
  t.act('ana', 'setMode', { mode: 'tela' });
  t.act('ana', 'setAssist', { on: false });
  t.act('ana', 'setLevel', { level: 'normal' });
  assert.deepEqual([t.st.mode, t.st.assist, t.st.level], ['tela', false, 'normal']);
  assert.throws(() => t.act('ana', 'setMode', { mode: 'lua' }), /desconhecido/);
  t.act('ana', 'start');
  assert.throws(() => t.act('ana', 'setLevel', { level: 'avancado' }), /antes da partida/);
  const d = table(['Ana'], 'def').st;
  assert.deepEqual([d.mode, d.assist, d.level], ['tela', false, 'normal'], 'sem escolher nada: tela na mesa');
});

test('as letras das marcas não se repetem', () => {
  for (const names of [['Ana', 'Andre', 'Alice'], ['Bia', 'Bruno', 'Caio', 'Bia C'], ['Zé', 'Ze2', 'Zeca']]) {
    const t = table(names, 'lab');
    t.act(t.ids[0], 'start');
    const labels = t.view(t.ids[0]).hands.map((x) => x.label);
    assert.equal(new Set(labels).size, labels.length, labels.join());
    assert.ok(labels.every((x) => x.length <= 2));
  }
});
