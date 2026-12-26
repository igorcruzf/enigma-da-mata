// Como a partida acabou, para o perfil de cada pessoa (a opção `results` do base.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game.js');

const end = (why, winner) => ({ phase: 'end', order: ['a', 'b'], result: { why, winner } });

test('vence quem achou o Saci', () => {
  assert.deepEqual(G.results(end('achou', 'b')), { by: { a: 'lost', b: 'won' } });
  assert.deepEqual(G.results(end('engano', null)), { by: { a: 'played', b: 'played' } });
  assert.deepEqual(G.results(end('encerrada', null)), null);
  assert.deepEqual(G.results({ phase: 'play', order: ['a', 'b'], result: null }), null);
});
