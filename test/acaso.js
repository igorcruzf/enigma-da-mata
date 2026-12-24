// Partidas ao acaso: um passo qualquer de cada vez, e o que tem de valer em qualquer momento.
const assert = require('node:assert/strict');
const { M, E, ALL } = require('./mesa.js');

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

module.exports = { randomMove, sound };
