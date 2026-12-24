// Os nomes que aparecem na tela, num lugar só: para trocar um terreno ou um bicho, mude aqui.
// (O nome do jogo também está no index.html, no README e no catálogo da Igoteca.)
(function (root) {
  'use strict';

  const NOMES = {
    jogo: 'Enigma da mata',
    // Os cinco terrenos. `no` e `do` já trazem o artigo certo.
    terrenos: {
      R: { nome: 'rio', no: 'no rio', do: 'do rio', nem: 'nem no rio' },
      M: { nome: 'mata', no: 'na mata', do: 'da mata', nem: 'nem na mata' },
      S: { nome: 'serra', no: 'na serra', do: 'da serra', nem: 'nem na serra' },
      B: { nome: 'brejo', no: 'no brejo', do: 'do brejo', nem: 'nem no brejo' },
      T: { nome: 'sertão', no: 'no sertão', do: 'do sertão', nem: 'nem no sertão' },
    },
    // Os dois territórios.
    bichos: {
      u: { nome: 'Curupira', de: 'do Curupira' },
      c: { nome: 'Cuca', de: 'da Cuca' },
    },
    // O que se ergue no mapa: um de cada cor.
    marcos: {
      o: { nome: 'oca', um: 'uma oca', plural: 'ocas' },
      i: { nome: 'ipê', um: 'um ipê', plural: 'ipês' },
    },
    cores: {
      a: { oca: 'amarela', ipe: 'amarelo', nome: 'amarelo' },
      b: { oca: 'branca', ipe: 'branco', nome: 'branco' },
      x: { oca: 'roxa', ipe: 'roxo', nome: 'roxo' },
      r: { oca: 'rosa', ipe: 'rosa', nome: 'rosa' }, // só no avançado
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = NOMES;
  else root.NOMES = NOMES;
})(typeof window !== 'undefined' ? window : globalThis);
