// Enigma da mata: partidas inteiras ao acaso, com todo mundo marcando o que a dica diz.
const test = require('node:test');
const assert = require('node:assert/strict');
const { dice, begin } = require('./mesa.js');
const { randomMove, sound } = require('./acaso.js');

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
