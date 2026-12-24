// Enigma da mata: partidas inteiras com marcas erradas, gente sumindo e correções.
const test = require('node:test');
const assert = require('node:assert/strict');
const { dice, begin } = require('./mesa.js');
const { randomMove, sound } = require('./acaso.js');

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
