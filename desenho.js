// Enigma da mata — os desenhos, em SVG: a mata à noite vista de cima, as marcas de cada pessoa, os ícones das dicas e o
// Saci no redemoinho.
//
// O luar vem do alto à esquerda, e tudo clareia desse lado. Cada coisa tem forma própria além da cor: cada terreno tem o
// seu desenho, o território do Curupira é uma trilha de pegadas e o da Cuca é uma fileira de dentes, "não pode" é
// quadrado e "pode ser" é redondo e aceso.
//
// O chão do mapa tem milhares de folhas. Ele é pintado uma vez por partida, numa imagem (`ground`), e o resto fica por
// cima dela. Por isso o app chama `plant` depois de cada redesenho: a imagem pronta volta para o lugar sem piscar.
(function (root) {
  'use strict';

  const M = typeof module !== 'undefined' && module.exports ? require('./mapa.js') : root.Mapa;

  const NIGHT = '#071A24';
  const INK = '#0B1C24';
  const MOON = '#F6EBCF';
  const GOLD = '#FFD36B';
  const RED = '#E2382C';
  const LETTERS = "'Baloo 2', 'Atkinson Hyperlegible', system-ui, sans-serif";
  /** Uma cor por mão, na ordem da roda, com a letra que se lê melhor em cima. */
  const HANDS = [
    { fill: '#E8362A', text: '#fff', dark: '#8A170F' },
    { fill: '#2D63FA', text: '#fff', dark: '#10318F' },
    { fill: '#B4F000', text: '#1D2A00', dark: '#5C7D00' },
    { fill: '#35E3D0', text: '#04302B', dark: '#0B7A6E' },
    { fill: '#14171C', text: '#FFF6D8', dark: '#FFF6D8' }, // a preta tem contorno claro, para não sumir no escuro
  ];
  /** As cores das ocas e dos ipês: [cor, luz, sombra]. `n` é a de uma oca ou ipê qualquer, nos ícones. */
  const COLOR = {
    a: ['#FFD23C', '#FFF0A0', '#C98A0E'], b: ['#F7F6F0', '#FFFFFF', '#A9B4C6'], x: ['#9A3FE0', '#CF9BFF', '#4F1694'],
    r: ['#FF6FAE', '#FFC0DA', '#B02A66'], n: ['#C3B07F', '#EADFB9', '#84713F'],
  };
  const LAND = { u: ['#FF7A2E', '#FFD9A8'], c: ['#F4F1E4', '#FFFFFF'] };
  const FLAT = { R: '#4A9CCB', M: '#2F8C5C', S: '#A2ACB8', B: '#5C3A2C', T: '#E3C38F' };

  // ---------------------------------------------------------------- medidas

  const W = 100; // largura de um lugar; a altura é 86,6
  const H = 86.6;
  const WIDTH = 75 * (M.COLS - 1) + W;
  const HEIGHT = H * M.ROWS + H / 2;
  const PAD = 14; // folga para o anel do lugar escolhido não ser cortado na beirada
  const n = (v) => Math.round(v * 10) / 10;
  const at = (i) => ({ x: 75 * M.colOf(i) + 50, y: H * M.rowOf(i) + H / 2 + (M.colOf(i) & 1 ? H / 2 : 0) });
  const CORNERS = [[50, 0], [25, H / 2], [-25, H / 2], [-50, 0], [-25, -H / 2], [25, -H / 2]];
  const hexagon = (k = 1) => CORNERS.map(([x, y]) => `${n(x * k)} ${n(y * k)}`).join(' ');
  /** O vizinho do outro lado de cada aresta (a aresta e vai do canto e ao canto e + 1), ou -1 na borda. */
  const ACROSS = Array.from({ length: M.SIZE }, (_, i) => CORNERS.map((a, e) => {
    const b = CORNERS[(e + 1) % 6];
    const c = at(i);
    const j = M.NEAR[i].find((k) => Math.hypot(at(k).x - c.x - a[0] - b[0], at(k).y - c.y - a[1] - b[1]) < 5);
    return j === undefined ? -1 : j;
  }));
  const put = (x, y, inner, k = 1, r = 0) => `<g transform="translate(${n(x)} ${n(y)})${r ? ` rotate(${n(r)})` : ''}${k !== 1 ? ` scale(${Math.round(k * 100) / 100})` : ''}">${inner}</g>`;
  const use = (id, x, y, k = 1) => `<use href="#${id}" transform="translate(${n(x)} ${n(y)})${k !== 1 ? ` scale(${Math.round(k * 100) / 100})` : ''}"/>`;

  // ---------------------------------------------------------------- formas tortas, sempre as mesmas

  /** Sorteio que dá sempre o mesmo para a mesma semente: o mapa sai igual em todos os aparelhos. */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hash = (x, y, s) => {
    let v = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s, 1274126177);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  function noise(x, y, s) {
    const [xi, yi] = [Math.floor(x), Math.floor(y)];
    const ease = (t) => t * t * (3 - 2 * t);
    const [u, v] = [ease(x - xi), ease(y - yi)];
    const row = (dy) => hash(xi, yi + dy, s) * (1 - u) + hash(xi + 1, yi + dy, s) * u;
    return row(0) * (1 - v) + row(1) * v;
  }
  /** Curva fechada que passa macia pelos pontos. */
  function smooth(pts) {
    const N = pts.length;
    const mid = (i) => `${n((pts[i % N][0] + pts[(i + 1) % N][0]) / 2)} ${n((pts[i % N][1] + pts[(i + 1) % N][1]) / 2)}`;
    let d = `M${mid(0)}`;
    for (let i = 1; i <= N; i++) d += `Q${n(pts[i % N][0])} ${n(pts[i % N][1])} ${mid(i)}`;
    return `${d}Z`;
  }
  /** As beiradas de um conjunto de lugares: listas de cantos em volta, no sentido do relógio. */
  function loops(inside) {
    const key = (p) => `${Math.round(p[0])},${Math.round(p[1])}`;
    const from = new Map();
    for (let i = 0; i < M.SIZE; i++) {
      if (!inside(i)) continue;
      const c = at(i);
      ACROSS[i].forEach((j, e) => {
        if (j >= 0 && inside(j)) return;
        const [a, b] = [CORNERS[e], CORNERS[(e + 1) % 6]].map(([x, y]) => [c.x + x, c.y + y]);
        from.set(key(a), { a, b });
      });
    }
    const out = [];
    while (from.size) {
      const loop = [];
      let [k] = from.keys();
      while (from.has(k)) {
        const s = from.get(k);
        from.delete(k);
        loop.push(s.a);
        k = key(s.b);
      }
      out.push(loop);
    }
    return out;
  }
  /** Beirada torta: o mesmo ponto do mapa é sempre empurrado do mesmo jeito, e dois terrenos vizinhos combinam. */
  function wobble(loop, amp) {
    return loop.flatMap((a, k) => {
      const b = loop[(k + 1) % loop.length];
      return [0, 1, 2].map((t) => {
        const [x, y] = [a[0] + ((b[0] - a[0]) * t) / 3, a[1] + ((b[1] - a[1]) * t) / 3];
        return [x + (noise(x / 26 + 50, y / 26 + 50, 7) - 0.5) * 2 * amp, y + (noise(x / 26 + 90, y / 26 + 10, 8) - 0.5) * 2 * amp];
      });
    });
  }
  /** O contorno, d para dentro. */
  function inset(pts, d) {
    const N = pts.length;
    return pts.map((p, i) => {
      const [a, b] = [pts[(i + N - 1) % N], pts[(i + 1) % N]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(dx, dy) || 1;
      return [p[0] - (dy / l) * d, p[1] + (dx / l) * d];
    });
  }

  // ---------------------------------------------------------------- o que cresce em cada terreno

  function lobed(R, lobes, r, amp = 0.16) {
    const start = r() * 6.28;
    return smooth(Array.from({ length: lobes * 4 }, (_, i) => {
      const a = (i / (lobes * 4)) * 6.2832;
      const k = R * (1 - amp + amp * Math.abs(Math.sin((a * lobes) / 2 + start)) * 1.6 + (r() - 0.5) * 0.05);
      return [Math.cos(a) * k, Math.sin(a) * k];
    }));
  }
  /** Uma copa vista de cima, com raio 16. */
  function crown(r, [dark, mid, light, moon]) {
    const R = 16;
    const d = lobed(R, 7 + Math.floor(r() * 3), r);
    const tufts = Array.from({ length: 5 }, () => {
      const a = 2.6 + r() * 2.6;
      const q = R * (0.25 + r() * 0.42);
      return `<circle cx="${n(Math.cos(a) * q)}" cy="${n(Math.sin(a) * q)}" r="${n(R * (0.13 + r() * 0.1))}"/>`;
    }).join('');
    return `<path d="${d}" transform="translate(3.2 4.8)" fill="#03100F" fill-opacity=".55"/><path d="${d}" fill="${dark}"/><path d="${d}" transform="translate(-1.4 -1.9) scale(.82)" fill="${mid}"/><path d="${d}" transform="translate(-3.2 -4.2) scale(.52)" fill="${light}"/><g fill="${moon}" fill-opacity=".75">${tufts}</g>`;
  }
  const GREENS = [['#155C40', '#2B8C5A', '#47B06F', '#A6EBA8'], ['#18624A', '#309764', '#51BC7B', '#B4F2B8'], ['#155B45', '#29885C', '#41A877', '#98E3B2']];
  const SHADE = ['#06201F', '#0A2D2B', '#0F3B36', '#1D574B'];

  /** Um pico de serra, 44 de largura por 38 de altura. */
  function peak(r) {
    const [w, h] = [44, 38];
    const a = -w * (0.12 + r() * 0.16);
    const j = () => (r() - 0.5) * 3;
    const ridge = [[a, -h], [a + w * 0.08 + j(), -h * 0.62], [a - w * 0.03 + j(), -h * 0.34], [a + w * 0.12, 0]];
    const right = [[w / 2, 0], [w * 0.33 + j(), -h * 0.3], [w * 0.16 + j(), -h * 0.55]];
    const left = [[a - w * 0.13 + j(), -h * 0.66], [-w * 0.36 + j(), -h * 0.28], [-w / 2, 0]];
    const poly = (list, fill) => `<polygon points="${list.map((p) => p.map(n).join(' ')).join(' ')}" fill="${fill}"/>`;
    return poly([...ridge, ...right], '#56616E') + poly([[a, -h], ...left, ridge[3], ridge[2], ridge[1]], '#C8D1DA')
      + poly([[a, -h], left[0], [a - w * 0.02, -h * 0.72], [a + w * 0.05, -h * 0.6]], '#FFFFFF');
  }
  const pad = `<g transform="scale(1 .72)"><circle cx="2" cy="4" r="13" fill="#1C0F0A" fill-opacity=".5"/><path d="M0 0L13 -2.9A13 13 0 1 0 13 2.9Z" fill="#7FA03C"/><path d="M0 0L9.4 -2.3A9.6 9.6 0 1 0 9.4 2.3Z" fill="#B4D168"/></g>`;
  const flower = `${[-60, -30, 0, 30, 60].map((q) => `<path d="M0 3Q-4 -4 0 -11Q4 -4 0 3Z" transform="rotate(${q})" fill="${q % 60 ? '#F0DDB8' : '#FFF3D6'}"/>`).join('')}<circle cy="1" r="2.2" fill="${GOLD}"/>`;
  const reed = '<path d="M-5 8Q-6 -6 -11 -14M0 8V-20M5 8Q6 -4 11 -11" stroke="#C9D27A" stroke-width="2.4" stroke-linecap="round" fill="none"/><rect x="-2.6" y="-22" width="5.2" height="11" rx="2.6" fill="#E8AE78"/>';
  const cactus = '<ellipse cx="6" cy="17" rx="15" ry="4.5" fill="#4E2C10" fill-opacity=".45"/><path d="M0 17V-18M0 5H-10V-6M0 0H10V-12" stroke="#1F6448" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M-1.4 16V-18M-1 4H-11V-6M9 -1V-12" stroke="#74C984" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cy="-22" r="3.4" fill="#FF5A6E"/><circle cx="-11" cy="-11" r="2.6" fill="#FF5A6E"/>';
  const stone = '<ellipse cx="2" cy="3" rx="6" ry="3.6" fill="#5A3515" fill-opacity=".5"/><ellipse rx="6" ry="3.7" fill="#A87A47"/><ellipse cx="-1.2" cy="-1.1" rx="3.6" ry="1.8" fill="#F6D59C"/>';

  /** As peças que se repetem, uma vez só: `m-copa0`… */
  function pieces() {
    const r = rng(404);
    const list = {
      ...Object.fromEntries(Array.from({ length: 12 }, (_, k) => [`copa${k}`, crown(r, GREENS[k % 3])])),
      ...Object.fromEntries(Array.from({ length: 9 }, (_, k) => [`pico${k}`, peak(r)])),
      folha0: pad, folha1: `<g transform="rotate(140)">${pad}</g>`, folha2: `<g transform="rotate(250)">${pad}</g>`, flor: flower, taboa: reed, cacto: cactus, pedra: stone,
    };
    return Object.entries(list).map(([id, art]) => `<g id="m-${id}">${art}</g>`).join('');
  }

  /** O que cresce num lugar deste terreno: [peça, x, y, tamanho]. */
  const GROWS = {
    R: () => [],
    M: (r) => [[-26, -20, 15], [4, -28, 14], [30, -17, 14], [-34, 9, 13], [-7, 1, 17], [24, 10, 16], [-20, 27, 14], [7, 29, 14]]
      .map(([x, y, R]) => [`copa${Math.floor(r() * 12)}`, x + (r() - 0.5) * 7, y + (r() - 0.5) * 6, (R / 16) * (0.92 + r() * 0.22)]),
    S: (r) => [[-19, 4, 0.92], [17, -2, 1.02], [-4, 30, 1], [30, 28, 0.56]]
      .map(([x, y, k]) => [`pico${Math.floor(r() * 9)}`, x + (r() - 0.5) * 6, y + (r() - 0.5) * 5, k * (0.92 + r() * 0.2)]),
    B: (r) => [
      ...[[-24, -16, 0.92], [15, -24, 0.77], [27, 6, 1], [-9, 18, 1.08], [-34, 12, 0.62]].map(([x, y, k]) => [`folha${Math.floor(r() * 3)}`, x + (r() - 0.5) * 7, y + (r() - 0.5) * 6, k]),
      ['taboa', -4 + r() * 6, -4, 1], ['taboa', 14 + r() * 6, 30, 1], ...(r() < 0.8 ? [['flor', 27 + (r() - 0.5) * 5, 5, 1]] : []),
    ],
    T: (r) => [['cacto', -17 + r() * 8, -6, 0.98], ['cacto', 20 + r() * 6, 15, 0.72], ['pedra', 20, -23 + r() * 5, 0.85], ['pedra', -28 + r() * 6, 25, 1]],
  };
  const CRACKS = (x, y) => `M${n(x + 2)} ${n(y - 12)}l6 6l10 -3M${n(x + 8)} ${n(y - 6)}l-3 9l5 7M${n(x - 36)} ${n(y + 6)}l9 3l4 8M${n(x + 30)} ${n(y - 10)}l6 7`;
  const waves = (x, y, r) => [[-16, -18], [14, -6], [-10, 12], [18, 22]].map(([dx, dy]) => {
    const w = 8 + r() * 7;
    return `<path d="M${n(x + dx + (r() - 0.5) * 10 - w)} ${n(y + dy + (r() - 0.5) * 6)}q${n(w / 2)} ${n(-w * 0.28)} ${n(w)} 0t${n(w)} 0" stroke-opacity="${n(0.45 + r() * 0.5)}"/>`;
  }).join('');

  // ---------------------------------------------------------------- o chão

  const stops = (...list) => list.map(([at_, color, o]) => `<stop offset="${at_}" stop-color="${color}"${o === undefined ? '' : ` stop-opacity="${o}"`}/>`).join('');
  const far = (id, R, ...list) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="250" cy="120" r="${R}">${stops(...list)}</radialGradient>`;

  /** O que não muda durante a partida e fica embaixo de tudo: a paisagem e a grade. */
  function landscape(map) {
    const region = (t) => loops((i) => map.terrain[i] === t).map((l) => wobble(l, 7));
    const path = (list, d) => list.map((p) => smooth(d ? inset(p, d) : p)).join('');
    const edge = loops(() => true).map((l) => smooth(wobble(l, 9))).join('');
    const lay = (d, fill, line = fill, w = 6) => `<path d="${d}" fill="${fill}" stroke="${line}" stroke-width="${w}" stroke-linejoin="round" fill-rule="evenodd"/>`;
    const fill = (d, color) => `<path d="${d}" fill="${color}" fill-rule="evenodd"/>`;
    const [T, B, S, F, R] = ['T', 'B', 'S', 'M', 'R'].map(region);
    const out = [
      `<defs>${far('m-areia', 950, [0, '#F2D8A8'], [0.6, '#E3C38F'], [1, '#CDAA74'])}${far('m-brejo', 950, [0, '#75503B'], [1, '#523426'])}${far('m-agua', 900, [0, '#5CB4E2'], [0.5, '#4A9CCB'], [1, '#3A86B4'])}<radialGradient id="m-luar" cx=".2" cy=".08" r="1.15">${stops([0, '#F2FBFF', 0.24], [0.5, '#BFE0F2', 0.04], [1, '#04121F', 0.2])}</radialGradient>${pieces()}</defs>`,
      `<path d="${edge}" fill="#3A2A14" stroke="#041016" stroke-width="16" stroke-linejoin="round"/>`,
      lay(path(T), 'url(#m-areia)', '#8A7048'),
      lay(path(B), '#2E1B13', '#2E1B13', 9), fill(path(B, 5), 'url(#m-brejo)'),
      lay(path(S), '#75808C', '#46515E'), fill(path(S, 8), '#8F9BA8'),
      lay(path(F), '#0F4C35', '#0F4C35', 8),
      lay(path(R), '#0B2F4E', '#0B2F4E', 10), fill(path(R, 2), '#A9E6F4'), fill(path(R, 5.5), '#58BCE0'), fill(path(R, 12), 'url(#m-agua)'),
    ];
    const things = [];
    const cracks = [];
    const water = [];
    for (let i = 0; i < M.SIZE; i++) {
      const r = rng(i * 7919 + 13);
      const c = at(i);
      const t = map.terrain[i];
      if (t === 'R') water.push(waves(c.x, c.y, r));
      if (t === 'T') cracks.push(CRACKS(c.x, c.y));
      for (const [id, x, y, k] of GROWS[t](r)) things.push([c.y + y, use(`m-${id}`, c.x + x, c.y + y, k)]);
    }
    out.push(`<g fill="none" stroke="#D9F4FA" stroke-width="2.6" stroke-linecap="round">${water.join('')}</g><path d="${cracks.join('')}" fill="none" stroke="#A2875C" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`);
    out.push(things.sort((a, b) => a[0] - b[0]).map((x) => x[1]).join(''));
    // a grade: um fio de orvalho, mais fraco dentro do mesmo terreno
    const lines = { same: [], other: [] };
    for (let i = 0; i < M.SIZE; i++) ACROSS[i].forEach((j, e) => {
      if (j >= 0 && j < i) return;
      const c = at(i);
      const [a, b] = [CORNERS[e], CORNERS[(e + 1) % 6]];
      lines[j >= 0 && map.terrain[j] === map.terrain[i] ? 'same' : 'other'].push(`M${n(c.x + a[0])} ${n(c.y + a[1])}L${n(c.x + b[0])} ${n(c.y + b[1])}`);
    });
    const grid = (d, dark, w, light) => `<path d="${d}" stroke="#03141A" stroke-opacity="${dark}" stroke-width="${w}"/><path d="${d}" stroke="#E8F7EE" stroke-opacity="${light}" stroke-width="1.5"/>`;
    out.push(`<g fill="none" stroke-linecap="round">${grid(lines.same.join(''), 0.4, 3.6, 0.42)}${grid(lines.other.join(''), 0.6, 5, 0.55)}</g><path d="${edge}" fill="url(#m-luar)"/>`);
    return out.join('');
  }

  /** Os territórios, por dentro da beirada: pegadas do Curupira, dentes da Cuca. */
  function lands(map) {
    const out = [];
    for (const who of M.BEINGS) for (const loop of loops((i) => map.land[i] === who)) {
      const p = inset(loop, 9);
      const line = `M${p.map((q) => q.map(n).join(' ')).join('L')}Z`;
      out.push(`<path d="${line}" fill="none" stroke="${LAND[who][0]}" stroke-opacity=".2" stroke-width="20" stroke-linejoin="round"/><path d="${line}" fill="none" stroke="#04141A" stroke-opacity=".75" stroke-width="11" stroke-linejoin="round"/>`);
      const sides = p.map((a, k) => { const b = p[(k + 1) % p.length]; return { a, b, l: Math.hypot(b[0] - a[0], b[1] - a[1]) }; });
      const total = sides.reduce((sum, x) => sum + x.l, 0);
      const count = Math.round(total / (who === 'u' ? 21 : 14));
      for (let k = 0; k < count; k++) {
        let t = (k * total) / count;
        let side = sides[0];
        for (side of sides) { if (t <= side.l) break; t -= side.l; }
        const { a, b, l } = side;
        const turn = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
        out.push(put(a[0] + ((b[0] - a[0]) * t) / l, a[1] + ((b[1] - a[1]) * t) / l, `<use href="#d-${who === 'u' ? `pe${k % 2}` : 'dente'}"/>`, 1, turn));
      }
    }
    return out.join('');
  }
  const FOOT = (dy) => `<g transform="translate(0 ${dy})"><ellipse rx="6" ry="3.7" fill="${LAND.u[0]}"/><g fill="${LAND.u[1]}"><circle cx="-7.6" cy="-2.6" r="1.5"/><circle cx="-8.6" r="1.6"/><circle cx="-7.8" cy="2.6" r="1.5"/></g></g>`;
  const TOOTH = `<path d="M-6.4 -3.6L6.4 -3.6L0 7.5Z" fill="${LAND.c[0]}"/><path d="M-6.4 -3.6L0 -3.6L-1 5.2Z" fill="${LAND.c[1]}"/>`;

  // ---------------------------------------------------------------- ocas, ipês e bichos

  /** Em volta do zero, com uns 60 de largura. */
  function landmark(kind, color) {
    const [mid, light, dark] = COLOR[color];
    if (kind === 'o') return `<ellipse cx="6" cy="21" rx="34" ry="11" fill="#03100F" fill-opacity=".6"/>
      <path d="M-31 20C-31 -4 -17 -24 0 -30C17 -24 31 -4 31 20Q0 29 -31 20Z" fill="${dark}" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>
      <path d="M-29 18C-28 -4 -16 -22 -1 -28C-3 -10 -6 6 -6 23Q-18 22 -29 18Z" fill="${light}"/><path d="M-6 23C-6 6 -3 -10 -1 -28C9 -22 17 -10 20 20Q7 24 -6 23Z" fill="${mid}"/>
      <path d="M-27 6Q0 14 27 6M-21 -8Q0 -1 21 -8" stroke="${dark}" stroke-width="3" fill="none"/><path d="M-10 24V10Q0 -3 10 10V24Q0 26 -10 24Z" fill="${INK}"/><path d="M-6 -27L0 -37L6 -27" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    const r = rng(31);
    const top = 'M-27 5A14.5 14.5 0 0 1 -27 -17A16.5 16.5 0 0 1 -7 -35A17.5 17.5 0 0 1 20 -28A16 16 0 0 1 29 -2A15 15 0 0 1 8 6A17 17 0 0 1 -14 8A15 15 0 0 1 -27 5Z';
    const petals = Array.from({ length: 12 }, () => {
      const a = r() * 6.28;
      const q = 0.45 + r() * 0.55;
      return `<ellipse cx="${n(Math.cos(a) * 30 * q + 1)}" cy="${n(Math.sin(a) * 6.5 * q + 31)}" rx="2.7" ry="1.6" fill="${r() < 0.6 ? light : mid}"/>`;
    }).join('');
    const bloom = [[-18, -14, 5], [-9, -24, 5.4], [4, -27, 5], [-5, -12, 4.6], [13, -19, 4.8], [-21, -4, 4], [7, -9, 4.4], [20, -8, 4], [-9, 0, 3.6]].map(([x, y, q]) => `<circle cx="${x}" cy="${y}" r="${q}"/>`).join('');
    return `<ellipse cx="4" cy="31" rx="27" ry="6.5" fill="#03100F" fill-opacity=".55"/>${petals}
      <path d="M-5 32Q-2.5 20 -3.5 8L-14 -4L-10 -6L-1 2L1 -8H4.5L5 3L15 -6L18 -3L6.5 10Q5.5 22 8.5 32Q1.5 35 -5 32Z" fill="#6B4326" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M-3 30Q-.5 20 -1.5 9" stroke="#A97A4C" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      <path d="${top}" fill="${dark}" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/><path d="${top}" transform="translate(-2.5 -4.5) scale(.86)" fill="${mid}"/><g fill="${light}">${bloom}</g>`;
  }

  /** O sinal de cada bicho: a pegada virada do Curupira e os dentes da Cuca. */
  const being = (who) => `<circle r="16" fill="${INK}" stroke="${LAND[who][0]}" stroke-width="3"/>${who === 'u'
    ? `<g transform="rotate(-90) scale(1.55)"><ellipse cx="1.5" rx="6" ry="3.7" fill="${LAND.u[0]}"/><g fill="${LAND.u[1]}"><circle cx="-6.2" cy="-2.6" r="1.5"/><circle cx="-7.2" r="1.6"/><circle cx="-6.4" cy="2.6" r="1.5"/></g></g>`
    : `<path d="M-11.5 -5H11.5L8 3L5.7 -5L2.8 5L0 -5L-2.8 5L-5.7 -5L-8 3Z" fill="${LAND.c[1]}"/><path d="M-9 9L-6 3L-3 9ZM-3 9L0 3L3 9ZM3 9L6 3L9 9Z" fill="${LAND.c[0]}"/>`}`;

  // ---------------------------------------------------------------- o Saci

  /** O gorro. */
  const CAP = `<path d="M-30 14C-30 -16 -12 -34 14 -34C36 -34 46 -20 42 -8C39 0 30 -3 28 -10C24 -2 30 4 30 14Q0 2 -30 14Z" fill="${RED}"/><path d="M-26 10C-25 -14 -10 -29 10 -31C-2 -22 -10 -10 -11 7Q-20 8 -26 10Z" fill="#FF6A58"/><path d="M-32 19Q0 7 32 19Q34 10 29 8Q0 -3 -29 8Q-34 10 -32 19Z" fill="#FF8370"/>`;
  /** O menino, de gorro, rindo de lado, no redemoinho. */
  const SACI = (() => {
    const band = (y, w, h, o) => `<path d="M${-w} ${y}Q0 ${y + h} ${w} ${y - 4}Q${w + 6} ${y + 5} ${n(w * 0.7)} ${n(y + h * 0.62)}Q0 ${n(y + h * 1.7)} ${n(-w * 0.78)} ${n(y + h * 0.7)}Q${-w - 5} ${y + 5} ${-w} ${y}Z" fill="#EAF6FF" fill-opacity="${o}"/>`;
    const leaf = (x, y, r, c) => put(x, y, `<path d="M-7 0Q0 -5 7 0Q0 5 -7 0Z" fill="${c}"/>`, 1, r);
    return `<path d="M-20 14C-22 26 -14 34 0 34C16 34 24 26 22 14Z" fill="#8C4A2C"/><g class="vento">${band(24, 44, 16, 0.96)}${band(43, 33, 14, 0.86)}${band(61, 22, 11, 0.76)}${band(76, 12, 9, 0.66)}${leaf(-48, 22, 20, '#79CF86')}${leaf(49, 40, -30, '#FFD23C')}${leaf(-30, 66, 50, '#EE4B34')}${leaf(34, 72, 10, '#79CF86')}</g>
      <path d="M-27 -4C-32 -6 -34 4 -27 8ZM27 -4C32 -6 34 4 27 8Z" fill="#7A3F25"/><path d="M-27 -8C-28 14 -16 24 0 24C16 24 28 14 27 -8C22 -26 -22 -26 -27 -8Z" fill="#8C4A2C"/><path d="M-27 -8C-28 14 -16 24 0 24C-10 18 -17 6 -16 -20Q-24 -16 -27 -8Z" fill="#A45C39"/>
      <path d="M-15 -7Q-9 -11 -4 -7M6 -7Q12 -12 18 -8" stroke="#2A130B" stroke-width="2.8" stroke-linecap="round" fill="none"/><ellipse cx="-9" cy="1" rx="3.1" ry="3.9" fill="#1C0D08"/><ellipse cx="12" cy="1" rx="3.1" ry="3.9" fill="#1C0D08"/><circle cx="-8" cy="-.4" r="1.1" fill="#fff"/><circle cx="13" cy="-.4" r="1.1" fill="#fff"/>
      <path d="M-7 12Q3 18 14 9" stroke="#2A130B" stroke-width="2.8" stroke-linecap="round" fill="none"/><g transform="translate(0 -28)">${CAP}</g>`;
  })();

  // ---------------------------------------------------------------- as peças da página

  /** Um lugar de cada terreno, para os ícones: menos coisas, e maiores. */
  const TILE = {
    R: `<g fill="none" stroke="#D9F4FA" stroke-width="6" stroke-linecap="round"><path d="M-30 -16q8 -8 16 0t16 0t16 0"/><path d="M-22 6q8 -8 16 0t16 0t16 0" stroke-opacity=".7"/><path d="M-30 27q8 -8 16 0t16 0t16 0"/></g>`,
    M: () => { const r = rng(77); return [[-21, -14, 1.35], [18, -18, 1.25], [0, 14, 1.6], [30, 14, 0.9]].map(([x, y, k], i) => put(x, y, crown(r, GREENS[i % 3]), k)).join(''); },
    S: () => { const r = rng(12); return put(-17, 14, peak(r), 1.15) + put(16, 20, peak(r), 1.3); },
    B: put(-18, -12, pad, 1.25) + put(18, 16, pad, 1.35) + put(18, 10, flower, 1.5) + put(-20, 26, reed, 1.1),
    T: put(-12, 4, cactus, 1.35) + put(26, 18, cactus, 0.85),
  };
  const tile = (t) => `<polygon points="${hexagon()}" fill="${FLAT[t]}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>${typeof TILE[t] === 'function' ? TILE[t]() : TILE[t]}`;

  /** O que se repete em vários desenhos fica uma vez na página, e cada desenho só aponta para a sua peça. */
  function defs() {
    const glow = (id, color, o, from = 0) => `<radialGradient id="${id}">${stops([from, color, o], [1, color, 0])}</radialGradient>`;
    const pieces_ = {
      ...Object.fromEntries(M.TERRAINS.map((t) => [`chao-${t}`, tile(t)])),
      ...Object.fromEntries(Object.keys(COLOR).flatMap((c) => M.KINDS.map((k) => [`${k}-${c}`, landmark(k, c)]))),
      'bicho-u': being('u'), 'bicho-c': being('c'), pe0: FOOT(-3), pe1: FOOT(3), dente: TOOTH, gorro: CAP, saci: SACI,
    };
    return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
      ${Object.entries(COLOR).map(([c, [mid]]) => glow(`d-halo-${c}`, mid, 0.7)).join('')}${HANDS.map((c, k) => glow(`d-luz${k}`, c.fill, 0.85, 0.3)).join('')}
      <radialGradient id="d-vaga">${stops([0, '#FFF7C2'], [0.25, '#FFE27A', 0.8], [1, GOLD, 0])}</radialGradient>
      ${Object.entries(pieces_).map(([id, art]) => `<g id="d-${id}">${art}</g>`).join('')}</defs></svg>`;
  }

  /** Uma marca. "Pode ser" é uma lanterna redonda e acesa; "não pode" é um toco quadrado. `R` é metade da largura. */
  function token(hand, yes, R, label = '', glow = true) {
    const c = HANDS[hand % HANDS.length];
    const size = R * (label.length > 1 ? 1.02 : 1.28);
    const text = label ? `<text y="${n(size * 0.35)}" text-anchor="middle" font-family="${LETTERS}" font-weight="700" font-size="${n(size)}" fill="${c.text}">${label}</text>` : '';
    if (yes) return `${glow ? `<circle r="${n(R * 2)}" fill="url(#d-luz${hand % HANDS.length})"/>` : ''}<circle cy="${n(R * 0.14)}" r="${n(R * 1.1)}" fill="#04141A"/><circle r="${n(R * 1.02)}" fill="#FFF6D8"/><circle r="${n(R * 0.86)}" fill="${c.fill}"/><path d="M${n(-R * 0.62)} ${n(-R * 0.3)}A${n(R * 0.7)} ${n(R * 0.7)} 0 0 1 ${n(R * 0.1)} ${n(-R * 0.7)}" stroke="#fff" stroke-opacity=".7" stroke-width="${n(R * 0.13)}" stroke-linecap="round" fill="none"/>${text}`;
    const box = (k, dy, fill, r) => `<rect x="${n(-R * k)}" y="${n(-R * k + dy)}" width="${n(2 * R * k)}" height="${n(2 * R * k)}" rx="${n(R * r)}" fill="${fill}"/>`;
    return `${box(1.02, R * 0.22, '#020C10', 0.26)}${box(1.02, 0, c.dark, 0.26)}${box(0.86, -R * 0.06, c.fill, 0.16)}${text}`;
  }

  /** Onde ficam as marcas de um lugar, conforme quantas são: [x, y, metade da largura]. Com oca ou ipê, embaixo. */
  function spread(count, low) {
    if (low) return { 1: [[0, 25, 15]], 2: [[-18, 24, 14], [18, 24, 14]], 3: [[-28, 13, 13], [0, 27, 13], [28, 13, 13]] }[count] || [[-31, 6, 12], [-14, 27, 12], [14, 27, 12], [31, 6, 12], [0, -31, 12]].slice(0, count);
    return { 1: [[0, 0, 20]], 2: [[-19, 0, 17], [19, 0, 17]], 3: [[-19, 13, 15], [19, 13, 15], [0, -18, 15]], 4: [[-28, 0, 13.5], [28, 0, 13.5], [0, -23, 13.5], [0, 23, 13.5]] }[count]
      || [[0, 0, 13], [-29, 0, 13], [29, 0, 13], [0, -27, 13], [0, 27, 13]];
  }
  /** As marcas de um lugar que já saiu: a quadrada, que manda, e as redondas de antes em volta. Contam o mesmo sobre quem as pôs. */
  function outMarks(no, yes, low) {
    if (no.length > 1) return [no.map((_, k) => [(k - (no.length - 1) / 2) * 30, low ? 18 : 6, 13]), yes.map((_, k) => [[-31, -12, 11], [31, -12, 11], [0, -27, 11]][k % 3])];
    if (low) return [[yes.length ? [20, 15, 14.5] : [18, 16, 15]], yes.map((_, k) => [[-12, 25, 12.5], [32, -14, 12], [-35, 4, 12], [10, -31, 12]][k % 4])];
    if (!yes.length) return [[[0, 0, 18.5]], []];
    const round = { 1: [[-19, -9, 14.5]], 2: [[-21, -15, 13.5], [21, -15, 13.5]], 3: [[-29, -7, 12.5], [29, -7, 12.5], [0, -25, 12.5]] }[yes.length] || [[-32, -3, 12], [32, -3, 12], [-14, -26, 12], [14, -26, 12]];
    return [[yes.length === 1 ? [16, 9, 16] : [0, 16, 14.5]], round];
  }

  // ---------------------------------------------------------------- o mapa

  /**
   * O mapa inteiro. Opções:
   *   cubes      { lugar: [mãos] }, os "não pode"
   *   discs      { lugar: [mãos] }, os "pode ser"
   *   labels     a letra de cada mão
   *   only       só as marcas desta mão; o resto do mapa fica apagado
   *   plain      para escolher um lugar no celular: o que já saiu fica escuro, e só aparecem as marcas destas mãos
   *   spot       lugar apontado agora, com o Saci ao lado
   *   sel        lugar escolhido neste aparelho
   *   fixed      lugares com marca corrigida, para a mesa reparar
   *   found      o lugar do Saci, no fim
   *   wrong      lugares com marca que não batia com a dica, no fim
   *   zoom       lugar no centro da tela; aparece só o que está em volta dele, com `span` de largura e altura
   *   pick       os lugares respondem ao toque
   *   name(i)    o nome de cada lugar, para quem ouve a tela
   */
  function board(map, o = {}) {
    const { cubes = {}, discs = {}, labels = [], only = null, plain = null, fixed = [], wrong = [] } = o;
    const shown = (hand) => (only === null || hand === only) && (!plain || plain.includes(hand));
    const outs = Object.keys(cubes).map(Number).filter((i) => cubes[i].length);
    const isMark = new Set(map.marks.map((m) => m.i));
    const place = (i, inner, k) => put(at(i).x, at(i).y, inner, k);
    const veil = (list, o_, k = 1) => (list.length ? `<g fill="#04121A" fill-opacity="${o_}">${list.map((i) => `<polygon transform="translate(${n(at(i).x)} ${n(at(i).y)})" points="${hexagon(k)}"/>`).join('')}</g>` : '');
    const marksOf = (list, i) => (list[i] || []).filter(shown);

    const stand = map.marks.map((m) => {
      const moved = cubes[m.i] && cubes[m.i].length && only === null && !plain; // com o toco no lugar, a oca sobe um pouco
      const c = at(m.i);
      return put(c.x - (moved ? 12 : 0), c.y - (moved ? 9 : 2), `<circle r="46" fill="url(#d-halo-${m.color})"/><use href="#d-${m.kind}-${m.color}"/>`, moved ? 0.82 : 1);
    });
    const top = [];
    for (const i of new Set([...Object.keys(cubes), ...Object.keys(discs)].map(Number))) {
      const [no, yes] = [marksOf(cubes, i), marksOf(discs, i)];
      if (!no.length && !yes.length) continue;
      const low = isMark.has(i);
      const [a, b] = no.length ? outMarks(no, yes, low) : [[], spread(yes.length, low)];
      top.push(place(i, yes.map((k, x) => put(b[x][0], b[x][1], token(k, true, b[x][2], labels[k], !no.length))).join('') + no.map((k, x) => put(a[x][0], a[x][1], token(k, false, a[x][2], labels[k]))).join('')));
    }
    const ring = (i, color, cls = '') => `<g class="${cls}" transform="translate(${n(at(i).x)} ${n(at(i).y)})"><g fill="none" stroke-linejoin="round"><polygon points="${hexagon(1.06)}" stroke="${color}" stroke-opacity=".28" stroke-width="26"/><polygon points="${hexagon(1.04)}" stroke="#04121A" stroke-width="13"/><polygon points="${hexagon(1.04)}" stroke="${color}" stroke-width="7"/></g></g>`;
    for (const i of wrong) top.push(ring(i, '#FF9A3C', 'errada'));
    for (const i of fixed) top.push(ring(i, '#8FE3FF', 'pulsa'));
    if (o.sel != null) top.push(ring(o.sel, '#FFFFFF', 'escolhido'));
    if (o.spot != null) top.push(ring(o.spot, GOLD), beside(o.spot, 'saci-anda'));
    if (o.found != null) top.push(ring(o.found, GOLD, 'pulsa'), place(o.found, '<g class="saci-surge"><use href="#d-saci" transform="translate(0 -14) scale(.78)"/></g>'));
    const hits = o.pick ? Array.from({ length: M.SIZE }, (_, i) => `<polygon class="lugar" data-action="hex" data-i="${i}" role="button" tabindex="${i === (o.sel ?? 0) ? 0 : -1}" aria-label="${o.name ? o.name(i) : ''}" transform="translate(${n(at(i).x)} ${n(at(i).y)})" points="${hexagon()}" fill="#000" fill-opacity="0"/>`).join('') : '';
    let box = [-PAD, -PAD, WIDTH + 2 * PAD, HEIGHT + 2 * PAD];
    if (o.zoom != null) {
      const c = at(o.zoom);
      const [w, h] = o.span || [400, 290];
      // perto da borda, a janela escorrega para dentro do mapa; pouco, porque ela corta as sobras e o lugar tem de aparecer inteiro
      const slide = (mid, len, max, give) => mid - len / 2 + Math.max(-give, Math.min(give, Math.max(-PAD, Math.min(max + PAD - len, mid - len / 2)) - (mid - len / 2)));
      box = [slide(c.x, w, WIDTH, (w - 150) * 0.28), slide(c.y, h, HEIGHT, (h - 150) * 0.22), w, h];
    }
    const rest = only === null ? [] : Array.from({ length: M.SIZE }, (_, i) => i).filter((i) => !marksOf(cubes, i).length && !marksOf(discs, i).length);
    return `<svg class="mapa${o.cls ? ` ${o.cls}` : ''}" viewBox="${box.map(n).join(' ')}" role="group" aria-label="${o.label || 'Mapa'}"${o.fill ? ' preserveAspectRatio="xMidYMid slice"' : ''}>${ground(map)}${veil(only === null ? outs : [], plain ? 0.8 : 0.74)}${lands(map)}${stand.join('')}${veil(rest, 0.45)}${top.join('')}${hits}</svg>`;
  }
  /** O Saci ao lado de um lugar, para dentro do mapa. */
  function beside(i, cls) {
    const c = at(i);
    const left = c.x > WIDTH - 110;
    const below = c.y < 100;
    return `<g class="${cls}"><use href="#d-saci" transform="translate(${n(c.x + (left ? -50 : 50))} ${n(c.y + (below ? 46 : -66))}) scale(.56)"/></g>`;
  }

  /** Um lugar só, grande, com um pedaço dos vizinhos: a lupa. */
  const closeUp = (map, i, o = {}) => board(map, { ...o, zoom: i, span: [150, 150], fill: true, pick: false, cls: 'lupa' });

  // ---------------------------------------------------------------- o chão, pintado uma vez

  const box = `x="-20" y="-20" width="${WIDTH + 40}" height="${n(HEIGHT + 40)}"`;
  const flat = (map) => M.TERRAINS.map((t) => `<path fill="${FLAT[t]}" d="${[...map.terrain].flatMap((x, i) => (x === t ? [`M${CORNERS.map(([a, b]) => `${n(at(i).x + a)} ${n(at(i).y + b)}`).join('L')}Z`] : [])).join('')}"/>`).join('');
  const paper = (map) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 ${WIDTH + 40} ${n(HEIGHT + 40)}" width="${WIDTH + 40}" height="${n(HEIGHT + 40)}">${landscape(map)}</svg>`;
  const painted = new Map(); // mapa -> { flat, href, pool }
  const canPaint = typeof document !== 'undefined' && typeof URL !== 'undefined' && !!URL.createObjectURL && typeof Blob !== 'undefined';
  let current = null;

  /** O chão no HTML: as cores chapadas, e em cima delas o lugar da imagem. Fora do navegador, o desenho inteiro. */
  function ground(map) {
    const key = map.terrain;
    if (!painted.has(key)) {
      if (painted.size > 2) painted.clear();
      painted.set(key, { flat: canPaint ? flat(map) : landscape(map), href: null, pool: [] });
      if (canPaint) paint(map, painted.get(key));
    }
    current = painted.get(key);
    return `${current.flat}<g class="chao"></g>`;
  }
  /** Pinta a paisagem num canvas e guarda como imagem comum. Se o navegador não deixar, fica o próprio SVG. */
  function paint(map, entry) {
    const src = URL.createObjectURL(new Blob([paper(map)], { type: 'image/svg+xml' }));
    const ready = (href) => {
      entry.href = href;
      entry.pool = [];
      plant();
    };
    const img = new Image();
    img.onload = () => {
      try {
        const k = Math.min(2.4, Math.max(1.6, (root.devicePixelRatio || 1) * 1.2));
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [Math.round((WIDTH + 40) * k), Math.round((HEIGHT + 40) * k)];
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => ready(blob ? URL.createObjectURL(blob) : src));
      } catch { ready(src); }
    };
    img.onerror = () => { /* ficam as cores chapadas, e dá para jogar */ };
    img.src = src;
  }
  /** Põe a imagem do chão em cada mapa que está na página. As imagens são sempre as mesmas: não carregam de novo. */
  function plant() {
    if (!canPaint || !current || !current.href) return;
    document.querySelectorAll('.chao').forEach((el, k) => {
      if (!current.pool[k]) {
        const image = document.createElementNS('http://www.w3.org/2000/svg', 'image');
        for (const [name, v] of [['href', current.href], ['x', -20], ['y', -20], ['width', WIDTH + 40], ['height', n(HEIGHT + 40)]]) image.setAttribute(name, v);
        current.pool[k] = image;
      }
      if (current.pool[k].parentNode !== el) el.appendChild(current.pool[k]);
    });
  }

  // ---------------------------------------------------------------- ícones e cena

  const svg = (view, inner, cls = '') => `<svg class="${cls}" viewBox="${view}" aria-hidden="true">${inner}</svg>`;

  /** O desenho de uma dica: o que ela cita e, embaixo, a quantos passos. O contrário leva um risco. */
  function clueIcon(clue, cls = 'icone') {
    const id = M.idOf(clue);
    const piece = (what, x, y, k) => use(`d-${what}`, x, y, k);
    let art;
    if (M.kindOf(id) === 'par') art = piece(`chao-${id[0]}`, -21, -11, 0.52) + piece(`chao-${id[1]}`, 21, 11, 0.52);
    else if (id === '1t') art = piece('bicho-u', -18, -8, 1.05) + piece('bicho-c', 18, -8, 1.05);
    else if (id[0] === '1') art = piece(`chao-${id[1]}`, 0, -8, 0.62);
    else if (id === '2u' || id === '2c') art = piece(`bicho-${id[1]}`, 0, -10, 1.45);
    else if (id[0] === '2') art = piece(`${id[1]}-n`, 0, id[1] === 'o' ? -6 : -8, 0.82);
    else art = piece(`o-${id[1]}`, -19, -7, 0.6) + piece(`i-${id[1]}`, 19, -9, 0.6);
    const steps = M.kindOf(id) === 'par' ? 0 : Number(id[0]);
    const reach = Array.from({ length: steps }, (_, k) => `<circle cx="${(k - (steps - 1) / 2) * 15}" cy="34" r="5"/>`).join('');
    const not = M.isNot(clue) ? `<path d="M-38 34L38 -38" stroke="${MOON}" stroke-width="13" stroke-linecap="round"/><path d="M-38 34L38 -38" stroke="${RED}" stroke-width="7" stroke-linecap="round"/>` : '';
    return svg('-46 -44 92 88', `${art}<g fill="currentColor">${reach}</g>${not}`, cls);
  }

  /** A mata escura em volta de tudo: um azulejo de copas que emenda em si mesmo. Vai no fundo da página. */
  function canopy(size = 608) {
    const r = rng(99);
    const shapes = Array.from({ length: 8 }, (_, k) => `<g id="c${k}">${crown(r, k % 2 ? SHADE : ['#051B1D', '#082628', '#0C3230', '#184A42'])}</g>`).join('');
    const step = 38;
    const items = [];
    for (let y = 0; y < size; y += step) for (let x = 0; x < size; x += step) {
      const [px, py] = [x + (r() - 0.5) * 22, y + (r() - 0.5) * 20];
      const id = `c${Math.floor(r() * 8)}`;
      const k = 1.6 + r() * 0.8;
      for (const dy of [-size, 0, size]) for (const dx of [-size, 0, size]) {
        const [qx, qy] = [px + dx, py + dy];
        if (qx > -45 && qx < size + 45 && qy > -45 && qy < size + 45) items.push([qy, use(id, qx, qy, k)]);
      }
    }
    items.sort((a, b) => a[0] - b[0]);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><defs>${shapes}</defs><rect width="${size}" height="${size}" fill="${NIGHT}"/>${items.map((x) => x[1]).join('')}<rect width="${size}" height="${size}" fill="#04141C" fill-opacity=".35"/></svg>`;
  }

  /** O vento num canto da tela, com folhas. O outro canto é o mesmo, virado. */
  function wind(cls = 'vento-canto') {
    const streak = (d, w, o) => `<path d="${d}" fill="none" stroke="#CFEFFF" stroke-opacity="${o}" stroke-width="${w}" stroke-linecap="round"/>`;
    const leaves = [[30, 210, 0], [118, 160, 1], [210, 26, 2], [62, 96, 3]].map(([x, y, k]) => put(x, y, `<path d="M-9 0Q0 -7 9 0Q0 7 -9 0Z" fill="${['#79CF86', '#FFD23C', '#EE4B34', '#4DB872'][k]}" fill-opacity=".85"/>`, 1.1, k * 47 + 20)).join('');
    return svg('0 0 340 340', `${streak('M-20 330C10 90 130 -10 340 14', 9, 0.1)}${streak('M-10 260C30 90 120 20 260 8', 3, 0.35)}${streak('M20 300C40 180 90 90 170 50', 2, 0.3)}${leaves}`, cls);
  }

  /** Os vaga-lumes: [x, y] em % da tela. */
  const fireflies = (list) => list.map(([x, y], k) => `<i class="vaga" style="left:${x}%;top:${y}%;animation-delay:${-k * 1.3}s">${svg('-16 -16 32 32', '<circle r="16" fill="url(#d-vaga)" fill-opacity=".8"/><circle r="2.4" fill="#FFFBE0"/>')}</i>`).join('');

  const api = {
    INK, NIGHT, MOON, GOLD, RED, HANDS, COLOR, FLAT, LAND, WIDTH, HEIGHT, at,
    defs, board, closeUp, plant, clueIcon, canopy, wind, fireflies, landscape, paper,
    token: (hand, yes, label, cls = 'ficha') => svg('-24 -24 48 50', token(hand, yes, 20, label, false), cls),
    terrain: (t, cls = 'icone') => svg('-54 -48 108 96', use(`d-chao-${t}`, 0, 0), cls),
    landmark: (kind, color, cls = 'icone') => svg('-38 -40 76 80', use(`d-${kind}-${color}`, 0, 0), cls),
    /** Um lugar dentro do território deste bicho, com a beirada que ele tem no mapa. */
    land(who, cls = 'icone') {
      const i = M.SIZE >> 1;
      const c = at(i);
      return svg(`${n(c.x - 56)} ${n(c.y - 50)} 112 100`, use('d-chao-S', c.x, c.y) + lands({ land: Array.from({ length: M.SIZE }, (_, k) => (k === i ? who : '.')) }), cls);
    },
    /** Quantos passos até uma oca: o lugar dela, os vizinhos e os vizinhos deles. */
    steps(cls = 'icone') {
      const ring = [[], CORNERS.map((_, k) => [H * Math.sin((k * Math.PI) / 3), -H * Math.cos((k * Math.PI) / 3)])];
      const two = CORNERS.flatMap((_, k) => { const [a, b] = [ring[1][k], ring[1][(k + 1) % 6]]; return [[a[0] * 2, a[1] * 2], [a[0] + b[0], a[1] + b[1]]]; });
      const hex = (x, y, color, text) => put(x, y, `<polygon points="${hexagon(0.94)}" fill="${color}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>${text ? `<text y="15" text-anchor="middle" font-family="${LETTERS}" font-weight="700" font-size="42" fill="${MOON}">${text}</text>` : ''}`);
      return svg('-212 -220 424 440', two.map(([x, y]) => hex(x, y, '#1C4A50', '2')).join('') + ring[1].map(([x, y]) => hex(x, y, '#2B7468', '1')).join('') + hex(0, 0, '#5FBF9B') + use('d-o-n', 0, 4, 1), cls);
    },
    being: (who, cls = 'icone') => svg('-18 -18 36 36', use(`d-bicho-${who}`, 0, 0), cls),
    cap: (cls = 'icone') => svg('-36 -38 82 60', use('d-gorro', 0, 0), cls),
    saci: (cls = 'saci') => svg('-58 -66 116 158', use('d-saci', 0, 0), cls),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Desenho = api;
})(typeof window !== 'undefined' ? window : globalThis);
