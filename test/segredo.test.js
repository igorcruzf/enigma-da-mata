// Enigma da mata: o que cada tela pode ver.
const test = require('node:test');
const assert = require('node:assert/strict');
const { M, E, dice, begin } = require('./mesa.js');
const { randomMove } = require('./acaso.js');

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
