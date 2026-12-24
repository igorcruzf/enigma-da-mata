// Enigma da mata — o que o jogo diz: as dicas, os lugares e a ajuda, em português corrido.
// Os nomes vêm do nomes.js. Tudo aqui é texto puro, sem HTML.
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const N = node ? require('./nomes.js') : root.NOMES;
  const M = node ? require('./mapa.js') : root.Mapa;

  const { terrenos: T, bichos: B, marcos: L, cores: C } = N;
  const lands = `${B.u.de} ou ${B.c.de}`;

  /** De onde se contam os passos: "do brejo", "de uma oca", "do território da Cuca". */
  function from(id, not) {
    const what = id[1];
    if (id === '1t') return not ? 'de qualquer território' : `do território ${lands}`;
    if (id[0] === '1') return T[what].do;
    if (id === '2u' || id === '2c') return `do território ${B[what].de}`;
    if (id[0] === '2') return not ? `de qualquer ${L[what].nome}` : `de ${L[what].um}`;
    return `da oca ${C[what].oca} ${not ? 'e' : 'ou'} do ipê ${C[what].ipe}`;
  }

  /** A dica inteira: "O Saci está a até 2 passos de uma oca." */
  function clue(c) {
    const id = M.idOf(c);
    const not = M.isNot(c);
    if (M.kindOf(id) === 'par') {
      return not ? `O Saci não está ${T[id[0]].no} ${T[id[1]].nem}.` : `O Saci está ${T[id[0]].no} ou ${T[id[1]].no}.`;
    }
    const reach = Number(id[0]);
    return `O Saci está a ${not ? 'mais de' : 'até'} ${reach} ${reach === 1 ? 'passo' : 'passos'} ${from(id, not)}.`;
  }

  /** O que costuma confundir na dica: o próprio lugar também conta. Vazio nas que não contam passos. */
  function detail(c) {
    const id = M.idOf(c);
    if (M.isNot(c) || M.kindOf(id) === 'par') return '';
    if (id === '1t') return 'Dentro de um território também vale.';
    if (id === '2u' || id === '2c') return 'Dentro do território também vale.';
    if (id === '2o' || id === '2i') return `Onde tem ${L[id[1]].nome} também vale.`;
    if (id[0] === '3') return 'No lugar de um deles também vale.';
    const { no } = T[id[1]];
    return `${no[0].toUpperCase()}${no.slice(1)} também vale.`;
  }

  /** O lugar, em poucas palavras: "Mata, território da Cuca, oca amarela". */
  function place(map, i) {
    const mark = map.marks.find((m) => m.i === i);
    const name = T[map.terrain[i]].nome;
    return [
      name[0].toUpperCase() + name.slice(1),
      map.land[i] !== '.' ? `território ${B[map.land[i]].de}` : '',
      mark ? `${L[mark.kind].nome} ${mark.kind === 'o' ? C[mark.color].oca : C[mark.color].ipe}` : '',
    ].filter(Boolean).join(', ');
  }

  /** A ajuda que a mesa pediu: uma coisa que nenhuma dica tem. */
  function hint(x) {
    if (x === 'par') return 'Nenhuma dica fala de dois terrenos.';
    if (x === 't') return 'Nenhuma dica fala de território.';
    if (/^\d$/.test(x)) return `Nenhuma dica é de ${x} ${x === '1' ? 'passo' : 'passos'}.`;
    return `Nenhuma dica fala ${T[x].do}.`;
  }

  /** O título de cada parte da folha de dicas. */
  const group = { par: 'Em um destes dois', 1: 'A até 1 passo', 2: 'A até 2 passos', 3: 'A até 3 passos' };
  const groupNot = { par: 'Fora destes dois', 1: 'A mais de 1 passo', 2: 'A mais de 2 passos', 3: 'A mais de 3 passos' };

  const api = { clue, detail, place, hint, group, groupNot };
  if (node) module.exports = api;
  else root.Falas = api;
})(typeof window !== 'undefined' ? window : globalThis);
