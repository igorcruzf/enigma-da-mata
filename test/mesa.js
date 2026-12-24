// Uma mesa de mentira para os testes das regras: o log de eventos da biblioteca de salas, sem rede.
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

module.exports = { Salas, M, E, GAME, NAMES, ALL, dice, table, begin, placeWhere };
