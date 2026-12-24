// Enigma da mata: regras pelo log de eventos da biblioteca de salas (sem rede).
const test = require('node:test');
const assert = require('node:assert/strict');
const Salas = require('../vendor/salas.js');
const M = require('../mapa.js');
const E = require('../game.js');

const GAME = E.definition();
const NAMES = ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fe'];
const ALL = [...Array(M.SIZE).keys()];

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
    act: (by, type, data = {}) => push(type, by, type.startsWith('$') ? data : { step: t.st.step, at: t.st.at, ...data }),
    get st() { return t.d.state; },
    view: (pid) => E.viewFor(t.st, pid, t.d.roster, () => true),
    hands: (id) => E.handsOf(t.st, id),
    here: (id) => t.d.roster.isPresent(id),
    ok: (k, i) => M.fits(t.st.map, t.st.hands[k].clue, i),
    out: (i) => E.isOut(t.st, i),
    mark: (i, k) => E.markOf(t.st, i, k),
    /** Os lugares em que esta mão pode pôr esta marca, segundo a dica dela. */
    spots: (k, yes) => ALL.filter((i) => !t.out(i) && t.mark(i, k) === undefined && t.ok(k, i) === yes),
    /** Faz as marcas do começo, sempre certas. */
    opening() {
      for (const id of t.st.order) while (t.st.phase === 'begin' && E.owes(t.st, id) && t.here(id)) {
        const [k] = t.hands(id);
        t.act(id, 'mark', { hex: t.spots(k, false)[0], hand: k, yes: false });
      }
      assert.equal(t.st.phase, 'play');
      return t;
    },
    /** Esta pessoa responde o que a dica diz, no lugar apontado. */
    honest(id) {
      for (const k of t.hands(id)) {
        const { hex } = t.st.spot;
        if (t.mark(hex, k) === undefined && !t.out(hex)) t.act(id, 'mark', { hex, hand: k, yes: t.ok(k, hex) });
      }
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
/** Um lugar em que ninguém falou nada e esta pessoa responderia isto. */
const placeWhere = (t, id, yes) => ALL.find((i) => !t.st.marks[i] && t.hands(id).every((k) => t.ok(k, i)) === yes);

test('começa com 2 a 5 pessoas, uma dica para cada uma, e com duas pessoas são duas dicas', () => {
  const solo = table(['Ana']);
  assert.throws(() => solo.act('ana', 'start'), /pelo menos 2/);
  for (let n = 2; n <= 5; n++) {
    const t = begin(n, `n${n}`);
    assert.equal(t.st.phase, 'begin');
    assert.equal(t.st.hands.length, n === 2 ? 4 : n);
    for (const id of t.ids) assert.equal(t.hands(id).length, n === 2 ? 2 : 1);
    assert.equal(new Set(t.st.hands.map((x) => x.clue)).size, t.st.hands.length, 'dicas todas diferentes');
  }
  const t = table(NAMES.slice(0, 5));
  assert.throws(() => t.act('fe', '$join', { name: 'Fe' }), /cheia/);
  assert.throws(() => t.act('bia', 'start'), /organiza/);
});

test('para começar, cada um põe dois "não pode", em qualquer ordem, e só depois se aponta', () => {
  const t = begin(3, 'p');
  const [a, b, c] = t.st.order;
  const put = (id, n = 0) => t.act(id, 'mark', { hex: t.spots(t.hands(id)[0], false)[n], yes: false });
  assert.throws(() => t.act(a, 'point', { hex: 3, kind: 'ask' }), /Agora não/);
  assert.throws(() => t.act(a, 'mark', { hex: t.spots(t.hands(a)[0], true)[0], yes: true }), /só “não pode”/);
  put(c); put(c); // sem esperar ninguém
  assert.throws(() => put(c), /já marcou os seus/);
  assert.deepEqual(t.view(null).owes, { [a]: 2, [b]: 2, [c]: 0 });
  put(a); put(b); put(a);
  assert.equal(t.st.phase, 'begin');
  put(b);
  assert.equal(t.st.phase, 'play');
  assert.equal(Object.keys(t.view(a).cubes).length, 6);
});

test('no começo, tirar uma marca devolve a vez de pôr, e trocar por "pode ser" não vale', () => {
  const t = begin(3, 'pp');
  const [a] = t.st.order;
  const [i] = t.spots(t.hands(a)[0], false);
  t.act(a, 'mark', { hex: i, yes: false });
  assert.throws(() => t.act(a, 'fix', { hex: i, to: true }), /só dá para tirar/);
  t.act(a, 'fix', { hex: i, to: null });
  assert.equal(E.owes(t.st, a), 2);
  assert.deepEqual(t.st.marks, {});
});

test('quem não está na mesa no começo não segura ninguém', () => {
  const t = begin(3, 'gone0');
  const [a, b, c] = t.st.order;
  for (const id of [a, b]) for (let n = 0; n < 2; n++) t.act(id, 'mark', { hex: t.spots(t.hands(id)[0], false)[0], yes: false });
  assert.equal(t.st.phase, 'begin');
  t.act(a, '$away', { player: c });
  assert.equal(t.st.phase, 'play');
  t.act(c, '$back');
  assert.equal(t.st.phase, 'play', 'voltar não faz a mesa recomeçar');
});

test('perguntar: o app mostra o lugar, e quem foi perguntado marca no próprio celular', () => {
  const t = begin(4, 'q').opening();
  const [a, b, c] = t.st.order;
  const yes = placeWhere(t, b, true);
  t.act(a, 'point', { hex: yes, kind: 'ask' });
  assert.deepEqual([t.view(c).spot.by, t.view(c).spot.hex, t.view(c).spot.state], [a, yes, 'open']);
  assert.deepEqual(t.view(b).answer, t.hands(b), 'todo mundo pode responder: quem sabe de quem é a pergunta é a mesa');
  assert.deepEqual(t.view(c).answer, t.hands(c));
  t.act(b, 'mark', { hex: yes, yes: true });
  assert.equal(t.view(a).spot.state, 'yes');
  assert.deepEqual(t.view(c).answer, [], 'respondida, some dos outros celulares');
  assert.deepEqual(t.view(a).discs[yes], t.hands(b));

  const no = placeWhere(t, c, false);
  t.act(b, 'point', { hex: no, kind: 'ask' });
  t.act(c, 'mark', { hex: no, yes: false });
  assert.equal(t.view(a).spot.state, 'no');
  // o "não pode" de quem perguntou é livre: a hora e o lugar são da pessoa
  t.act(b, 'mark', { hex: t.spots(t.hands(b)[0], false)[0], yes: false });
  t.act(c, 'point', { hex: yes, kind: 'ask' });
  assert.equal(t.view(a).spot.state, 'open', 'uma marca de antes não responde à pergunta de agora');
});

test('onde não dá para apontar nem marcar', () => {
  const t = begin(3, 'x').opening();
  const [a, b] = t.st.order;
  const out = Number(Object.keys(t.st.marks)[0]);
  assert.throws(() => t.act(a, 'point', { hex: out, kind: 'ask' }), /já saiu/);
  assert.throws(() => t.act(a, 'point', { hex: out, kind: 'search' }), /já saiu/);
  assert.throws(() => t.act(b, 'mark', { hex: out, yes: true }), /já saiu|já tem/i);
  assert.throws(() => t.act(a, 'point', { hex: 108, kind: 'ask' }), /inválido/);
  assert.throws(() => t.act(a, 'mark', { hex: -1, yes: true }), /inválido/);
  const i = placeWhere(t, a, true);
  assert.throws(() => t.act(a, 'mark', { hex: i, yes: 'sim' }), /pode ou não pode/);
  t.act(a, 'mark', { hex: i, yes: true });
  assert.throws(() => t.act(a, 'mark', { hex: i, yes: false }), /Já tem uma marca sua/);
  assert.throws(() => t.act(a, 'mark', { hex: i, hand: t.hands(b)[0], yes: true }), /não é sua/);
  assert.throws(() => t.act(b, 'fix', { hex: i, hand: t.hands(a)[0], to: null }), /não é sua/);
  for (const id of t.ids) if (id !== a) t.act(id, 'mark', { hex: i, yes: true });
  assert.throws(() => t.act(a, 'point', { hex: i, kind: 'ask' }), /Todo mundo já disse/);
});

test('procurar: cada um responde quando quiser, e quem procurou abre as dicas', () => {
  const t = begin(4, 's').opening();
  const [a, b, c, e] = t.st.order;
  t.act(a, 'point', { hex: t.st.target, kind: 'search' });
  assert.deepEqual(t.view(b).discs[t.st.target], t.hands(a), 'quem procura diz que pode');
  t.honest(e); t.honest(b);
  assert.deepEqual(t.view(a).spot.waiting, t.hands(c));
  assert.throws(() => t.act(a, 'reveal'), /falta gente/);
  t.honest(c);
  assert.equal(t.view(b).spot.state, 'all');
  assert.deepEqual([t.view(a).reveal, t.view(b).reveal], [true, false]);
  assert.throws(() => t.act(b, 'reveal'), /quem procurou/);
  t.act(a, 'reveal');
  assert.deepEqual([t.st.phase, t.st.result.why, t.st.result.winner], ['end', 'achou', a]);
  assert.deepEqual(t.st.result.wrong, []);
  assert.equal(t.st.wins[a], 1);
});

test('um "não pode" acaba com a procura, e dá para procurar de novo em outro lugar', () => {
  const t = begin(3, 's2').opening();
  const [a, b, c] = t.st.order;
  const i = ALL.find((x) => !t.out(x) && t.ok(t.hands(a)[0], x) && !t.ok(t.hands(b)[0], x));
  t.act(a, 'point', { hex: i, kind: 'search' });
  t.honest(b);
  assert.equal(t.view(c).spot.state, 'no');
  assert.deepEqual(t.view(c).answer, [], 'depois do “não pode”, ninguém mais precisa responder');
  assert.throws(() => t.act(a, 'reveal'), /falta/);
  t.act(c, 'point', { hex: t.st.target, kind: 'search' });
  t.honest(a); t.honest(b);
  t.act(c, 'reveal');
  assert.equal(t.st.result.winner, c);
});

test('procurar onde todo mundo já disse que pode: é só abrir as dicas', () => {
  const t = begin(3, 's3').opening();
  const [a, b, c] = t.st.order;
  for (const id of [a, b, c]) t.act(id, 'mark', { hex: t.st.target, yes: true });
  assert.equal(t.view(a).spot, null, 'três “pode ser” não acabam a partida sozinhos');
  t.act(b, 'point', { hex: t.st.target, kind: 'search' });
  assert.equal(t.view(b).spot.state, 'all');
  t.act(b, 'reveal');
  assert.equal(t.st.result.winner, b);
});

test('duas pessoas apontam ao mesmo tempo: vale a primeira, e a segunda pode trocar de propósito', () => {
  const t = begin(3, 'two').opening();
  const [a, b, c] = t.st.order;
  const [i, j] = ALL.filter((x) => !t.st.marks[x]);
  const { at } = t.st;
  t.act(a, 'point', { hex: i, kind: 'ask', at });
  assert.throws(() => t.act(b, 'point', { hex: j, kind: 'ask', at }), /Outra pessoa apontou/);
  assert.equal(t.st.spot.hex, i);
  t.act(b, 'point', { hex: j, kind: 'ask' });
  assert.deepEqual([t.st.spot.hex, t.st.spot.by], [j, b]);
  // a resposta diz o lugar: a de quem estava olhando o anterior cai no anterior, e não no novo
  t.act(c, 'mark', { hex: i, yes: true, at });
  assert.equal(t.view(a).spot.state, 'open');
  assert.equal(t.mark(j, t.hands(c)[0]), undefined);
});

test('apontou o lugar errado: volta atrás só quem apontou, e só antes da resposta', () => {
  const t = begin(3, 'back').opening();
  const [a, b] = t.st.order;
  const i = placeWhere(t, b, true);
  t.act(a, 'point', { hex: i, kind: 'search' });
  assert.throws(() => t.act(b, 'unpoint'), /outra pessoa/);
  t.act(a, 'unpoint');
  assert.deepEqual([t.st.spot, t.st.marks[i]], [null, undefined], 'a redonda de quem procurou sai junto');
  t.act(a, 'point', { hex: i, kind: 'ask' });
  t.act(b, 'mark', { hex: i, yes: true });
  assert.throws(() => t.act(a, 'unpoint'), /Já responderam/);
  // quem já tinha marca ali não perde a marca de antes
  const j = placeWhere(t, a, true);
  t.act(a, 'mark', { hex: j, yes: true });
  t.act(a, 'point', { hex: j, kind: 'search' });
  t.act(a, 'unpoint');
  assert.equal(t.mark(j, t.hands(a)[0]), true);
});

test('dois toques ao mesmo tempo valem por um', () => {
  const t = begin(3, 'dbl').opening();
  const [a, b] = t.st.order;
  const { at, step } = t.st;
  const i = placeWhere(t, b, true);
  t.act(a, 'point', { hex: i, kind: 'ask', at });
  assert.throws(() => t.act(a, 'point', { hex: i, kind: 'ask', at }), /agora mesmo/);
  t.act(b, 'mark', { hex: i, yes: true });
  assert.throws(() => t.act(b, 'mark', { hex: i, yes: true }), /Já tem/);
  t.act(b, 'fix', { hex: i, to: null });
  assert.throws(() => t.act(b, 'fix', { hex: i, to: null }), /Não tem marca/);
  t.act('ana', 'finish');
  assert.throws(() => t.act('ana', 'finish'), /Agora não/);
  t.act('ana', 'start');
  assert.throws(() => t.act(b, 'mark', { hex: i, yes: false, step }), /já passou/, 'toque da partida anterior');
});

test('ninguém avisa quem marca errado: a partida segue, e o fim mostra as marcas que não batiam', () => {
  const t = begin(3, 'lie').opening();
  const [a, b, c] = t.st.order;
  const [kb] = t.hands(b);
  const i = ALL.find((x) => !t.st.marks[x] && t.ok(t.hands(a)[0], x) && !t.ok(kb, x) && t.ok(t.hands(c)[0], x));
  t.act(a, 'point', { hex: i, kind: 'search' });
  t.act(b, 'mark', { hex: i, yes: true }); // errou
  for (const id of t.ids) assert.equal(t.view(id).result, null, 'nenhuma tela comenta');
  t.act(c, 'mark', { hex: i, yes: true });
  assert.equal(t.view(a).spot.state, 'all', 'a tela diz só que todo mundo disse que pode');
  t.act(a, 'reveal');
  assert.deepEqual([t.st.result.why, t.st.result.winner, t.st.result.by, t.st.result.hex], ['engano', null, a, i]);
  assert.deepEqual(t.st.result.wrong, [{ i, hand: kb, yes: true }]);
  assert.deepEqual(t.st.wins, {});
  assert.ok(t.view(c).hands.every((x) => x.clue));
  assert.equal(t.view(c).target, t.st.target);
});

test('corrigir: qualquer marca, mesmo antiga, de "não" para "pode", o contrário, ou tirar', () => {
  const t = begin(3, 'fix').opening();
  const [a, b, c] = t.st.order;
  const [ka] = t.hands(a);
  const old = t.view(a).hands[ka].no[0]; // a primeira marca da partida
  for (let n = 0; n < 6; n++) t.act(b, 'mark', { hex: placeWhere(t, b, true), yes: true });
  assert.throws(() => t.act(a, 'fix', { hex: old, to: false }), /Escolha o que muda/);
  t.act(a, 'fix', { hex: old, to: true });
  assert.equal(t.out(old), false, 'o lugar volta para o jogo');
  assert.deepEqual(t.view(c).fixes.at(-1), { n: 1, who: a, hex: old, hand: ka, was: false, now: true }, 'a mesa inteira fica sabendo');
  t.act(a, 'fix', { hex: old, to: false });
  assert.equal(t.out(old), true);
  t.act(a, 'fix', { hex: old, to: null });
  assert.equal(t.mark(old, ka), undefined);
  assert.equal(t.view(c).fixed, 3);
  assert.throws(() => t.act(a, 'fix', { hex: old, to: null }), /Não tem marca/);
});

test('corrigir um "pode" para "não" onde outra pessoa já disse que não: ficam as duas', () => {
  const t = begin(3, 'fix2').opening();
  const [a, b] = t.st.order;
  const i = placeWhere(t, a, true);
  t.act(a, 'mark', { hex: i, yes: true });
  t.act(b, 'mark', { hex: i, yes: false });
  t.act(a, 'fix', { hex: i, to: false });
  assert.deepEqual([...t.view(null).cubes[i]].sort(), [...t.hands(a), ...t.hands(b)].sort());
  t.act(b, 'fix', { hex: i, to: true });
  assert.equal(t.out(i), true, 'uma quadrada já basta para o lugar sair');
});

test('uma correção vale na hora para o lugar apontado', () => {
  const t = begin(3, 'fix3').opening();
  const [a, b, c] = t.st.order;
  const i = t.st.target;
  t.act(a, 'point', { hex: i, kind: 'search' });
  t.act(b, 'mark', { hex: i, yes: false }); // escorregou o dedo
  assert.equal(t.view(c).spot.state, 'no');
  t.act(b, 'fix', { hex: i, to: true });
  assert.deepEqual([t.view(c).spot.state, t.view(c).answer], ['open', t.hands(c)], 'a procura continua');
  t.act(c, 'mark', { hex: i, yes: true });
  assert.equal(t.view(a).reveal, true);
  t.act(b, 'fix', { hex: i, to: null });
  assert.deepEqual([t.view(a).reveal, t.view(b).answer], [false, t.hands(b)], 'tirou: responde de novo');
  t.act(b, 'mark', { hex: i, yes: true });
  t.act(a, 'fix', { hex: i, to: false });
  assert.deepEqual([t.view(a).spot.state, t.view(a).reveal], ['no', false], 'até quem procurou pode voltar atrás');
  // numa pergunta, tirar a resposta reabre a pergunta
  const j = placeWhere(t, b, true);
  t.act(c, 'point', { hex: j, kind: 'ask' });
  t.act(b, 'mark', { hex: j, yes: true });
  t.act(b, 'fix', { hex: j, to: null });
  assert.equal(t.view(a).spot.state, 'open');
});

test('as correções guardam só as últimas, e o contador nunca volta', () => {
  const t = begin(3, 'fix4').opening();
  const [a] = t.st.order;
  const i = placeWhere(t, a, true);
  t.act(a, 'mark', { hex: i, yes: true });
  for (let n = 0; n < 9; n++) t.act(a, 'fix', { hex: i, to: n % 2 === 1 });
  assert.equal(t.st.fixed, 9);
  assert.deepEqual(t.st.fixes.map((x) => x.n), [5, 6, 7, 8, 9]);
});

test('com duas pessoas, cada dica responde por si, e a procura espera as quatro', () => {
  const t = begin(2, 'duo').opening();
  const [a, b] = t.st.order;
  const [b1, b2] = t.hands(b);
  const i = t.st.target;
  assert.throws(() => t.act(b, 'mark', { hex: i, yes: true }), /não é sua/, 'com duas dicas, diz com qual');
  t.act(a, 'point', { hex: i, kind: 'search' });
  assert.deepEqual(t.view(a).discs[i], t.hands(a), 'as duas de quem procura');
  assert.deepEqual(t.view(b).answer, [b1, b2]);
  t.act(b, 'mark', { hex: i, hand: b2, yes: true });
  assert.deepEqual(t.view(b).answer, [b1]);
  assert.equal(t.view(a).reveal, false);
  t.act(b, 'mark', { hex: i, hand: b1, yes: true });
  t.act(a, 'reveal');
  assert.equal(t.st.result.winner, a);
  // no começo são duas marcas por pessoa, e não por dica
  const u = begin(2, 'duo2');
  const [c] = u.st.order;
  const [c1, c2] = u.hands(c);
  u.act(c, 'mark', { hex: u.spots(c1, false)[0], hand: c1, yes: false });
  u.act(c, 'mark', { hex: u.spots(c2, false)[0], hand: c2, yes: false });
  assert.equal(E.owes(u.st, c), 0);
});

/** Um passo qualquer, de uma pessoa qualquer. `truthful`: as marcas batem com a dica. */
function randomMove(t, roll, truthful) {
  const { st } = t;
  const any = (l) => l[roll(l.length)];
  const here = st.order.filter((id) => t.here(id));
  const id = any(here);
  const k = any(t.hands(id));
  if (st.phase === 'begin') {
    const who = here.find((x) => E.owes(st, x));
    const [h] = t.hands(who);
    const list = truthful ? t.spots(h, false) : ALL.filter((i) => !t.out(i) && t.mark(i, h) === undefined);
    return t.act(who, 'mark', { hex: any(list), hand: h, yes: false });
  }
  const v = t.view(id);
  if (v.reveal) return t.act(id, 'reveal');
  const mine = [...v.answer, ...v.proxy];
  if (mine.length && roll(5)) {
    const h = any(mine);
    return t.act(id, 'mark', { hex: st.spot.hex, hand: h, yes: truthful ? t.ok(h, st.spot.hex) : !!roll(4) });
  }
  if (v.missing.length) return t.act(id, 'open', { player: v.missing[0] });
  const what = roll(10);
  if (what < 2) {
    const yes = !!roll(3);
    const list = truthful ? t.spots(k, yes) : ALL.filter((i) => !t.out(i) && t.mark(i, k) === undefined);
    return list.length ? t.act(id, 'mark', { hex: any(list), hand: k, yes }) : null;
  }
  if (what < 3 && !truthful) {
    const list = ALL.filter((i) => t.mark(i, k) !== undefined);
    if (!list.length) return null;
    const i = any(list);
    return t.act(id, 'fix', { hex: i, hand: k, to: any([null, !t.mark(i, k)]) });
  }
  if (st.spot && t.view(id).spot.state === 'open' && roll(6)) return null; // a mesa costuma esperar a resposta
  const free = ALL.filter((i) => !t.out(i) && (!truthful || t.hands(id).every((h) => t.ok(h, i))));
  if (!free.length) return null;
  if (!roll(3)) return t.act(id, 'point', { hex: any(free), kind: 'search' });
  const open = ALL.filter((i) => !t.out(i) && E.silentAt(st, i).length);
  return open.length ? t.act(id, 'point', { hex: any(open), kind: 'ask' }) : null;
}

/** O que tem de valer em qualquer momento da partida. */
function sound(t) {
  const { st } = t;
  if (!E.LIVE.includes(st.phase)) return;
  const views = st.order.map((id) => t.view(id));
  if (st.phase === 'begin') {
    assert.ok(st.order.some((id) => t.here(id) && E.owes(st, id)), 'no começo, sempre falta alguém marcar');
    return;
  }
  const { spot } = views[0];
  if (!spot || spot.kind === 'ask') return;
  if (spot.state === 'open') {
    const able = views.filter((v) => t.here(v.me)).some((v) => v.answer.length || v.proxy.length || v.missing.length);
    assert.ok(able, 'numa procura aberta, alguém na mesa sempre pode fazer alguma coisa');
  }
  if (spot.state === 'all') assert.ok(views.some((v) => t.here(v.me) && v.reveal), 'alguém pode abrir as dicas');
}

test('partidas ao acaso e honestas, em todos os tamanhos de mesa: sempre acabam no lugar certo', () => {
  for (let n = 2; n <= 5; n++) for (let s = 0; s < 4; s++) {
    const t = begin(n, `r${n}${s}`, { level: s % 2 ? 'avancado' : 'normal' });
    const roll = dice(n * 100 + s);
    for (let g = 0; g < 4000 && t.st.phase !== 'end'; g++) {
      randomMove(t, roll, true);
      sound(t);
    }
    assert.equal(t.st.phase, 'end', `${n} pessoas, ${s}`);
    assert.equal(t.st.result.why, 'achou');
    assert.deepEqual(t.st.result.wrong, []);
    assert.deepEqual(t.st.wins, { [t.st.result.winner]: 1 });
  }
});

test('partidas com marcas de qualquer jeito, gente sumindo e correções ao acaso também acabam', () => {
  let wrong = 0;
  for (let n = 2; n <= 5; n++) for (let s = 0; s < 5; s++) {
    const t = begin(n, `w${n}${s}`);
    const roll = dice(n * 1000 + s);
    for (let g = 0; g < 4000 && t.st.phase !== 'end'; g++) {
      randomMove(t, roll, false);
      sound(t);
      if (t.st.phase === 'end') break;
      const gone = t.st.order.filter((id) => !t.here(id));
      const here = t.st.order.filter((id) => t.here(id));
      if (roll(25) === 0 && here.length > 1) t.act(here[1], '$away', { player: here[0] });
      else if (roll(12) === 0 && gone.length) t.act(gone[0], '$back');
      sound(t);
    }
    assert.equal(t.st.phase, 'end', `${n} pessoas, ${s}`);
    const { why, winner, hex, by } = t.st.result;
    if (why === 'engano') { assert.equal(winner, null); assert.notEqual(hex, t.st.target); assert.ok(by); }
    if (why === 'achou') assert.equal(hex, t.st.target);
    wrong += t.st.result.wrong.length;
  }
  assert.ok(wrong > 20);
});

test('nada da dica de uma pessoa chega à tela de outra, em nenhum momento', () => {
  for (let n = 2; n <= 5; n++) {
    const t = begin(n, `leak${n}`, { assist: true, level: n % 2 ? 'avancado' : 'normal' });
    const roll = dice(n * 77);
    for (let g = 0; g < 80 && t.st.phase !== 'end'; g++) {
      for (const me of [...t.st.order, 'gente-de-fora', null]) {
        // o mesmo jogo, com outras dicas nas mãos dos outros e o Saci em outro lugar: a tela tem de ser igual
        const other = structuredClone(t.st);
        other.target = (t.st.target + 41) % M.SIZE;
        const spare = M.pool(t.st.level).filter((c) => !t.st.hands.some((x) => x.clue === c));
        other.hands.forEach((x) => { if (x.who !== me && !x.open) [x.clue] = spare.splice(roll(spare.length), 1); });
        assert.deepEqual(E.viewFor(other, me, t.d.roster, () => true), t.view(me), `${me} em ${t.st.phase}`);
      }
      const mine = t.view(t.st.order[0]);
      assert.ok(mine.hands.every((x) => (x.who === mine.me) === !!x.clue));
      assert.equal(mine.target, null);
      randomMove(t, roll, g % 2 === 0);
    }
  }
});

test('quem chega no meio só acompanha, e joga a próxima', () => {
  const t = begin(3, 'late').opening();
  t.act('duda', '$join', { name: 'Duda' });
  const v = t.view('duda');
  assert.deepEqual([v.playing, v.answer, v.proxy, v.reveal], [false, [], [], false]);
  assert.ok(v.hands.every((x) => x.clue === null));
  for (const [type, data] of [['point', { hex: 1, kind: 'ask' }], ['mark', { hex: 1, yes: true }], ['hint', {}], ['reveal', {}]]) {
    assert.throws(() => t.act('duda', type, data), /próxima partida/);
  }
  t.act('ana', 'finish');
  t.act('ana', 'start');
  assert.ok(t.st.order.includes('duda'));
  assert.equal(t.st.hands.length, 4);
});

test('quem sai da sala abre a dica, e a mesa marca por ela', () => {
  const t = begin(4, 'bye').opening();
  const [a, b, c, e] = t.st.order;
  const [kb] = t.hands(b);
  t.act(b, '$leave', { player: b });
  assert.equal(t.view(c).hands[kb].clue, t.st.hands[kb].clue, 'todo mundo vê a dica de quem saiu');
  t.act(a, 'point', { hex: t.st.target, kind: 'search' });
  t.honest(c); t.honest(e);
  assert.deepEqual([t.view(a).reveal, t.view(c).proxy], [false, [kb]]);
  t.act(c, 'mark', { hex: t.st.target, hand: kb, yes: false }); // marcou errado por ela: a mesa também corrige
  t.act(e, 'fix', { hex: t.st.target, hand: kb, to: true });
  t.act(a, 'reveal');
  assert.equal(t.st.result.winner, a);
});

test('quem some não trava nada; numa procura, a mesa espera ou abre a dica', () => {
  const t = begin(3, 'away').opening();
  const [a, b, c] = t.st.order;
  t.act(b, '$away', { player: a });
  t.act(b, 'point', { hex: placeWhere(t, c, true), kind: 'ask' });
  t.honest(c);
  assert.deepEqual(t.view(b).missing, [], 'numa pergunta, quem sumiu não faz falta');
  assert.throws(() => t.act(b, 'open', { player: c }), /está na mesa/);
  t.act(b, 'point', { hex: t.st.target, kind: 'search' });
  t.honest(c);
  assert.deepEqual([t.view(c).missing, t.view(c).proxy], [[a], []], 'sem abrir a dica, ninguém marca por ela');
  assert.throws(() => t.act(c, 'mark', { hex: t.st.target, hand: t.hands(a)[0], yes: true }), /não é sua/);
  t.act(c, 'open', { player: a });
  assert.deepEqual([t.view(c).missing, t.view(c).proxy], [[], t.hands(a)]);
  t.act(a, '$back');
  assert.deepEqual([t.view(c).proxy, t.view(a).answer], [[], t.hands(a)], 'voltou: responde sozinha');
  t.act(a, 'mark', { hex: t.st.target, yes: true });
  // e se quem some é quem procurou, outra pessoa abre
  t.act(a, '$away', { player: b });
  assert.equal(t.view(c).reveal, true);
  t.act(c, 'reveal');
  assert.equal(t.st.result.winner, b, 'quem achou continua sendo quem procurou');
});

test('só sobrou uma pessoa: a tela avisa, e dá para encerrar', () => {
  const t = begin(2, 'stuck').opening();
  assert.equal(t.view('ana').stuck, false);
  t.act('ana', '$away', { player: 'bia' });
  assert.equal(t.view('ana').stuck, true);
  t.act('ana', 'finish');
  assert.equal(t.st.phase, 'end');
});

test('encerrar: só quem organiza, em qualquer momento, sem vencedor, e com as dicas abertas', () => {
  const reach = [
    (t) => t,
    (t) => t.opening(),
    (t) => { t.opening(); t.act(t.st.order[1], 'point', { hex: t.st.target, kind: 'search' }); return t; },
  ];
  reach.forEach((go, n) => {
    const t = go(begin(3, `fin${n}`));
    assert.throws(() => t.act('bia', 'finish'), /organiza/);
    t.act('ana', 'finish');
    assert.deepEqual([t.st.phase, t.st.result.why, t.st.result.winner], ['end', 'encerrada', null]);
    assert.deepEqual(t.st.wins, {});
    assert.ok(t.view('bia').hands.every((x) => x.clue));
    t.act('ana', 'lobby');
    assert.equal(t.st.phase, 'lobby');
  });
});

test('quem abre a partida muda a cada uma, na ordem de chegada', () => {
  const t = begin(4, 'ring');
  const first = [t.st.opener];
  for (let g = 0; g < 4; g++) {
    t.act('ana', 'finish');
    t.act('ana', 'start');
    assert.equal(t.st.order[0], t.st.opener);
    first.push(t.st.opener);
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

test('apontar pela tela da mesa: a pergunta não tem dono, e a procura não marca por ninguém', () => {
  const t = begin(3, 'point').opening();
  const [a, b, c] = t.st.order;
  const i = placeWhere(t, b, true);
  t.act(a, 'point', { hex: i, kind: 'ask', table: true });
  assert.deepEqual([t.view(c).spot.by, t.view(c).spot.state], [null, 'open']);
  t.act(c, 'unpoint'); // sem dono, qualquer pessoa desfaz
  assert.equal(t.st.spot, null);
  t.act(b, 'point', { hex: t.st.target, kind: 'search', table: true });
  assert.equal(t.st.marks[t.st.target], undefined);
  assert.deepEqual(t.view(b).answer, t.hands(b), 'quem procura marca no próprio celular, como todo mundo');
  t.honest(a); t.honest(b); t.honest(c);
  t.act(b, 'reveal');
  assert.equal(t.st.result.winner, b);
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
