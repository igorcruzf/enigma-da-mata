// Enigma da mata — os desenhos, em SVG: o mapa, as marcas de cada pessoa, os ícones das dicas e o redemoinho do Saci.
//
// A ideia é a capa de um folheto de cordel: tinta preta, papel e poucas cores chapadas. Cada coisa tem forma própria
// além da cor: terreno tem textura, território tem tipo de linha, "não pode" é quadrado e "pode ser" é redondo.
// As cores vão nos próprios elementos, e não no CSS, para o mapa sair igual em qualquer tamanho.
(function (root) {
  'use strict';

  const M = typeof module !== 'undefined' && module.exports ? require('./mapa.js') : root.Mapa;
  const INK = '#1D1410';
  const PAPER = '#FBF1DC';
  const TERRAIN = {
    R: { fill: '#5BB4DB', mark: '#1F6E96' },
    M: { fill: '#4C9A57', mark: '#1D5A31' },
    S: { fill: '#C9C3B8', mark: '#7C7468' },
    B: { fill: '#7B5D86', mark: '#48305A' },
    T: { fill: '#F2C566', mark: '#B77A1E' },
  };
  const COLOR = { a: '#FFD21F', b: '#FFFFFF', x: '#6B2FA0', r: '#FF86B4' };
  const LAND = { u: '#FF5A1F', c: '#C6F24E' };
  /** Uma cor por mão, na ordem da roda. Letra escura ou clara, a que se lê melhor em cima. */
  const HANDS = [
    { fill: '#E5262B', text: '#fff' },
    { fill: '#1F4FD8', text: '#fff' },
    { fill: '#F7F3EA', text: INK },
    { fill: '#17A398', text: '#fff' },
    { fill: '#2A211C', text: '#fff' },
  ];

  // ---------------------------------------------------------------- medidas

  const W = 100; // largura de um lugar; a altura é 86,6
  const H = 86.6;
  const WIDTH = 75 * (M.COLS - 1) + W;
  const HEIGHT = H * M.ROWS + H / 2;
  const PAD = 12; // folga para o anel do lugar escolhido não ser cortado na beirada
  const n = (v) => Math.round(v * 10) / 10;
  const at = (i) => ({ x: 75 * M.colOf(i) + 50, y: H * M.rowOf(i) + H / 2 + (M.colOf(i) & 1 ? H / 2 : 0) });
  const CORNERS = [[50, 0], [25, H / 2], [-25, H / 2], [-50, 0], [-25, -H / 2], [25, -H / 2]];
  const hexagon = (k = 1) => CORNERS.map(([x, y]) => `${n(x * k)} ${n(y * k)}`).join(' ');
  /** O vizinho do outro lado de cada aresta (a aresta e vai do canto e ao canto e + 1), ou -1 na borda. */
  const across = (i) => CORNERS.map((_, e) => {
    const [a, b] = [CORNERS[e], CORNERS[(e + 1) % 6]];
    const c = at(i);
    const [x, y] = [c.x + a[0] + b[0], c.y + a[1] + b[1]];
    const j = M.NEAR[i].find((k) => Math.hypot(at(k).x - x, at(k).y - y) < 5);
    return j === undefined ? -1 : j;
  });

  // ---------------------------------------------------------------- terrenos

  const stroke = (color, w, d, more = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
  const TEXTURE = {
    // ondas
    R: (c) => stroke(c, 4, 'M-30 -23q7.5 -7 15 0t15 0t15 0t15 0M-41 -2q7.5 -7 15 0t15 0t15 0t15 0t15 0M-28 21q7.5 -7 15 0t15 0t15 0t15 0'),
    // copas de árvore
    M: (c) => [[-21, -14, 1], [17, -18, 1], [-2, 14, 1.15], [30, 12, 0.85], [-31, 13, 0.8]]
      .map(([x, y, k]) => `<path transform="translate(${x} ${y}) scale(${k})" d="M-11 6q-5 -8 2 -11q1 -9 9 -9q9 0 9 9q7 3 2 11z M-2 5h4v9h-4z" fill="${c}"/>`).join(''),
    // picos
    S: (c) => stroke(c, 4, 'M-38 -2l12 -19l9 13l8 -12l13 20M-6 25l14 -23l9 13l7 -9l12 19M-30 24l8 -12l8 12') + stroke(c, 3, 'M-24 -12l-3 9M11 10l-3 10'),
    // taboas dentro d'água
    B: (c) => [[-25, -8], [4, -14], [27, 6], [-9, 19]].map(([x, y]) => stroke(c, 3.4, `M${x} ${y + 9}v-17M${x - 6} ${y + 9}q0 -8 -3 -12M${x + 6} ${y + 9}q0 -8 3 -12M${x - 11} ${y + 11}h22`)
      + `<rect x="${x - 2.8}" y="${y - 13}" width="5.6" height="11" rx="2.8" fill="${c}"/>`).join(''),
    // mandacaru e chão rachado
    T: (c) => stroke(c, 5.4, 'M-18 12v-29M-18 0h-8v-8M-18 -3h8v-9') + stroke(c, 5.4, 'M22 22v-20M22 13h7v-6') + stroke(c, 2.8, 'M4 -26l5 6l9 -2M-38 4l7 3M0 28l7 -6l-4 -8M2 -8l6 4'),
  };

  // ---------------------------------------------------------------- ocas, ipês e bichos

  /** Desenhados em volta do zero, com uns 60 de largura. */
  function landmark(kind, color, k = 1) {
    const fill = COLOR[color];
    const inner = kind === 'o'
      ? `<path d="M-29 22C-29 -6 -15 -24 0 -26C15 -24 29 -6 29 22Z" fill="${fill}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
        <path d="M-8 21v-11a8 8 0 0 1 16 0v11z" fill="${INK}"/><path d="M-19 -6h38M-5 -26l5 -9l5 9" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<path d="M-4.5 24L-3 2h6l1.5 22z" fill="${INK}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
        <path d="M-24 6A12.5 12.5 0 0 1 -23 -15A14 14 0 0 1 -5 -30A15 15 0 0 1 19 -22A13 13 0 0 1 24 4A13 13 0 0 1 4 8A14 14 0 0 1 -24 6Z" fill="${fill}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
        <g fill="${INK}"><circle cx="-11" cy="-9" r="2.7"/><circle cx="2" cy="-18" r="2.7"/><circle cx="12" cy="-5" r="2.7"/><circle cx="-2" cy="-2" r="2.7"/></g>`;
    return `<g transform="scale(${k})">${inner}</g>`;
  }

  /** O emblema de cada bicho: a pegada virada do Curupira e o olho da Cuca. */
  function being(who, k = 1) {
    const art = who === 'u'
      ? `<ellipse cx="0" cy="-5" rx="5.2" ry="7.5" fill="${INK}"/><g fill="${INK}"><circle cx="-6" cy="6" r="2.2"/><circle cx="-2.2" cy="8.2" r="2.3"/><circle cx="2" cy="8.4" r="2.4"/><circle cx="6.2" cy="6" r="2.7"/></g>`
      : `<path d="M-11 0Q0 -10 11 0Q0 10 -11 0Z" fill="${INK}"/><ellipse cx="0" cy="0" rx="1.8" ry="4.8" fill="${LAND.c}"/>`;
    return `<g transform="scale(${k})"><circle r="15" fill="${LAND[who]}" stroke="${INK}" stroke-width="4"/>${art}</g>`;
  }

  /** A linha de um território, por dentro da borda dos lugares dele. */
  function border(map, who) {
    const inset = 8;
    const d = [];
    for (let i = 0; i < M.SIZE; i++) {
      if (map.land[i] !== who) continue;
      const out = across(i).map((j) => j < 0 || map.land[j] !== who);
      const c = at(i);
      out.forEach((edge, e) => {
        if (!edge) return;
        const point = (corner, other) => {
          // a aresta do lado também é borda: canto por dentro. Se não é, a linha segue até ela e emenda na do vizinho.
          const k = 1 - inset / (H / 2);
          if (out[other]) return [CORNERS[corner][0] * k, CORNERS[corner][1] * k];
          const far = other === (e + 1) % 6 ? CORNERS[(corner + 1) % 6] : CORNERS[(corner + 5) % 6];
          const t = inset / 0.866 / 50;
          return [CORNERS[corner][0] + (far[0] - CORNERS[corner][0]) * t, CORNERS[corner][1] + (far[1] - CORNERS[corner][1]) * t];
        };
        const [a, b] = [point(e, (e + 5) % 6), point((e + 1) % 6, (e + 1) % 6)];
        d.push(`M${n(c.x + a[0])} ${n(c.y + a[1])}L${n(c.x + b[0])} ${n(c.y + b[1])}`);
      });
    }
    return d.join('');
  }

  /** Um emblema por território, no canto de cima do lugar mais alto dele. */
  function emblems(map) {
    const seen = new Set();
    const out = [];
    for (let i = 0; i < M.SIZE; i++) {
      if (map.land[i] === '.' || seen.has(i)) continue;
      const group = [i];
      seen.add(i);
      for (const j of group) for (const k of M.NEAR[j]) if (!seen.has(k) && map.land[k] === map.land[i]) { seen.add(k); group.push(k); }
      const top = group.reduce((a, b) => (at(b).y < at(a).y ? b : a));
      const c = at(top);
      out.push(`<g transform="translate(${n(c.x)} ${n(Math.max(16, c.y - 36))})">${being(map.land[i])}</g>`);
    }
    return out.join('');
  }

  // ---------------------------------------------------------------- o mapa

  const cache = new Map();
  /** O que não muda durante a partida e fica embaixo de tudo: terrenos e territórios. */
  function ground(map) {
    const key = JSON.stringify(map);
    if (!cache.has(key)) {
      if (cache.size > 4) cache.clear();
      const cells = [];
      for (let i = 0; i < M.SIZE; i++) {
        const c = at(i);
        const t = TERRAIN[map.terrain[i]];
        cells.push(`<g transform="translate(${n(c.x)} ${n(c.y)})"><polygon points="${hexagon()}" fill="${t.fill}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>${TEXTURE[map.terrain[i]](t.mark)}</g>`);
      }
      const edges = []; // onde o terreno muda, a linha é mais grossa
      for (let i = 0; i < M.SIZE; i++) across(i).forEach((j, e) => {
        if (j >= 0 && (j < i || map.terrain[j] === map.terrain[i])) return;
        const c = at(i);
        const [a, b] = [CORNERS[e], CORNERS[(e + 1) % 6]];
        edges.push(`M${n(c.x + a[0])} ${n(c.y + a[1])}L${n(c.x + b[0])} ${n(c.y + b[1])}`);
      });
      const lines = M.BEINGS.map((who) => {
        const d = border(map, who);
        return stroke(INK, 11, d) + stroke(LAND[who], 6, d, who === 'c' ? 'stroke-dasharray="11 10"' : '');
      });
      cache.set(key, `${cells.join('')}${stroke(INK, 6, edges.join(''))}${lines.join('')}${emblems(map)}`);
    }
    return cache.get(key);
  }

  /** Uma marca: quadrada, "não pode"; redonda, "pode ser". `r` é metade da largura. */
  function token(hand, yes, r, label = '') {
    const c = HANDS[hand % HANDS.length];
    const w = n(Math.max(2.6, r * 0.17));
    const shape = yes
      ? `<circle cy="${n(r * 0.16)}" r="${r}" fill="${INK}"/><circle r="${r}" fill="${c.fill}" stroke="${INK}" stroke-width="${w}"/><circle r="${n(r * 0.8)}" fill="none" stroke="${c.text}" stroke-width="${n(w * 0.45)}" stroke-opacity=".55"/>`
      : `<rect x="${-r}" y="${n(-r * 0.84)}" width="${2 * r}" height="${2 * r}" rx="${n(r * 0.2)}" fill="${INK}"/><rect x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="${n(r * 0.2)}" fill="${c.fill}" stroke="${INK}" stroke-width="${w}"/>`;
    const size = label.length > 1 ? r * 1.02 : r * 1.4;
    return `<g>${shape}${label ? `<text y="${n(size * 0.36)}" text-anchor="middle" font-family="'Londrina Solid', 'Arial Narrow', Arial, sans-serif" font-weight="900" font-size="${n(size)}" fill="${c.text}">${label}</text>` : ''}</g>`;
  }

  /** Onde ficam as redondas de um lugar, conforme quantas são. Com oca ou ipê, embaixo, para não tapar. */
  function spread(count, low) {
    if (low) return { 1: [[0, 24, 17]], 2: [[-18, 22, 16], [18, 22, 16]], 3: [[-27, 14, 14.5], [0, 26, 14.5], [27, 14, 14.5]] }[count] || [[-31, 6, 13], [-14, 26, 13], [14, 26, 13], [31, 6, 13], [0, -30, 13]].slice(0, count);
    return { 1: [[0, 0, 22]], 2: [[-20, 0, 19], [20, 0, 19]], 3: [[-19, 13, 17], [19, 13, 17], [0, -18, 17]], 4: [[-28, 0, 15], [28, 0, 15], [0, -23, 15], [0, 23, 15]] }[count]
      || [[0, 0, 14.5], [-29, 0, 14.5], [29, 0, 14.5], [0, -27, 14.5], [0, 27, 14.5]];
  }

  /**
   * O mapa inteiro. Opções:
   *   cubes      { lugar: mão }, os "não pode"
   *   discs      { lugar: [mãos] }, os "pode ser"
   *   labels     a letra de cada mão
   *   only       só as marcas desta mão; o resto do mapa fica apagado
   *   plain      para escolher um lugar no celular: o que já saiu fica escuro, e só aparecem as marcas destas mãos
   *   pawn       lugar que está em jogo agora, com o gorro
   *   sel        lugar escolhido neste celular
   *   glow       lugares que a dica aberta cita
   *   last       a última marca: { i }
   *   found      o lugar do Saci, no fim
   *   wrong      lugares com marca que não batia com a dica, no fim
   *   zoom       lugar no centro da tela; aparece só o que está em volta dele
   *   pick       os lugares respondem ao toque
   *   name(i)    o nome de cada lugar, para quem ouve a tela
   */
  function board(map, o = {}) {
    const { cubes = {}, discs = {}, labels = [], only = null, plain = null, glow = null, wrong = [] } = o;
    const top = [];
    const gone = []; // o que já saiu escurece, mas a oca e o ipê de lá continuam contando: ficam por cima
    const veil = [];
    const stand = map.marks.map((m) => {
      const out = cubes[m.i] !== undefined && only === null && !plain; // com o quadrado no lugar, a oca sobe um pouco
      return `<g transform="translate(${n(at(m.i).x - (out ? 13 : 0))} ${n(at(m.i).y - (out ? 8 : 3))})">${landmark(m.kind, m.color, out ? 0.8 : 0.98)}</g>`;
    });
    const put = (i, html) => top.push(`<g transform="translate(${n(at(i).x)} ${n(at(i).y)})">${html}</g>`);
    const isMark = new Set(map.marks.map((m) => m.i));
    if (glow) for (let i = 0; i < M.SIZE; i++) if (!glow.includes(i)) veil.push(`<polygon transform="translate(${n(at(i).x)} ${n(at(i).y)})" points="${hexagon()}" fill="${PAPER}" fill-opacity=".62"/>`);
    for (const [key, hand] of Object.entries(cubes)) {
      const i = Number(key);
      if (only !== null && hand !== only) continue;
      if (only === null) gone.push(`<polygon transform="translate(${n(at(i).x)} ${n(at(i).y)})" points="${hexagon(0.97)}" fill="${INK}" fill-opacity="${plain ? 0.72 : 0.5}"/>`);
      if (!plain || plain.includes(hand)) put(i, isMark.has(i) ? `<g transform="translate(17 15)">${token(hand, false, 17, labels[hand])}</g>` : token(hand, false, 21, labels[hand]));
    }
    if (only !== null) for (let i = 0; i < M.SIZE; i++) if (cubes[i] !== only && !(discs[i] || []).includes(only)) veil.push(`<polygon transform="translate(${n(at(i).x)} ${n(at(i).y)})" points="${hexagon()}" fill="${PAPER}" fill-opacity=".5"/>`);
    for (const [key, hands] of Object.entries(discs)) {
      const i = Number(key);
      const list = hands.filter((h) => (only === null || h === only) && (!plain || plain.includes(h)));
      if (!list.length) continue;
      if (cubes[i] !== undefined && only === null) { // já saiu: as redondas ficam pequenas, em volta do quadrado
        list.forEach((h, k) => put(i, `<g transform="translate(${[-33, 33, -20, 20][k % 4]} ${[0, 0, 32, 32][k % 4]})">${token(h, true, 11, labels[h])}</g>`));
        continue;
      }
      spread(list.length, isMark.has(i)).forEach(([x, y, r], k) => put(i, `<g transform="translate(${x} ${y})">${token(list[k], true, r, labels[list[k]])}</g>`));
    }
    const ring = (i, color, w, cls = '') => `<g class="${cls}" transform="translate(${n(at(i).x)} ${n(at(i).y)})"><polygon points="${hexagon(1.02)}" fill="none" stroke="${INK}" stroke-width="${w + 7}" stroke-linejoin="round"/><polygon points="${hexagon(1.02)}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round"/></g>`;
    if (o.last != null) top.push(ring(o.last, PAPER, 5, 'pisca'));
    for (const i of wrong) top.push(ring(i, '#FFD21F', 6));
    if (o.sel != null) top.push(ring(o.sel, '#fff', 9, 'escolhido'));
    if (o.pawn != null) top.push(ring(o.pawn, '#E5262B', 9, 'pulsa'), `<g transform="translate(${n(at(o.pawn).x + 27)} ${n(Math.max(20, at(o.pawn).y - 40))})">${cap(0.5)}</g>`);
    if (o.found != null) top.push(ring(o.found, '#E5262B', 11, 'pulsa'), `<g transform="translate(${n(at(o.found).x)} ${n(at(o.found).y - 6)})">${whirl(0.62)}</g>`);
    const hits = o.pick ? Array.from({ length: M.SIZE }, (_, i) => `<polygon class="lugar" data-action="hex" data-i="${i}" role="button" tabindex="${i === (o.sel ?? 0) ? 0 : -1}" aria-label="${o.name ? o.name(i) : ''}" transform="translate(${n(at(i).x)} ${n(at(i).y)})" points="${hexagon()}" fill="#000" fill-opacity="0"/>`).join('') : '';
    let box = [-PAD, -PAD, WIDTH + 2 * PAD, HEIGHT + 2 * PAD];
    if (o.zoom != null) {
      const c = at(o.zoom);
      const [zw, zh] = o.span || [490, 490];
      const clamp = (v, len, max) => (len >= max + 2 * PAD ? (max - len) / 2 : Math.max(-PAD, Math.min(max + PAD - len, v)));
      box = [clamp(c.x - zw / 2, zw, WIDTH), clamp(c.y - zh / 2, zh, HEIGHT), zw, zh];
    }
    return `<svg class="mapa${o.cls ? ` ${o.cls}` : ''}" viewBox="${box.map(n).join(' ')}" role="group" aria-label="${o.label || 'Mapa'}">${ground(map)}${gone.join('')}${stand.join('')}${veil.join('')}${top.join('')}${hits}</svg>`;
  }

  /** Um lugar só, grande, com um pedaço dos vizinhos: a lupa. */
  const closeUp = (map, i, o = {}) => board(map, { ...o, zoom: i, span: [150, 150], pick: false, cls: 'lupa' });

  // ---------------------------------------------------------------- o Saci

  /** O gorro. */
  const cap = (k = 1) => `<g transform="scale(${k})"><path d="M-26 14C-24 -12 -12 -30 10 -32C24 -33 34 -24 33 -13C32 -6 25 -5 22 -11C20 -15 16 -15 15 -10C13 0 22 6 25 14Z" fill="#E5262B" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/><rect x="-31" y="10" width="61" height="13" rx="6.5" fill="#FF5A4F" stroke="${INK}" stroke-width="6"/></g>`;

  /** O redemoinho, com o gorro em cima. */
  const whirl = (k = 1) => `<g transform="scale(${k})">
    <path d="M-34 -6Q0 12 34 -6L25 12Q0 24 -23 12ZM-22 17Q1 28 24 17L16 32Q1 40 -13 32ZM-11 37Q2 43 15 37L5 58Z" fill="${PAPER}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
    <g fill="${INK}"><ellipse cx="-9" cy="9" rx="3.6" ry="4.6"/><ellipse cx="10" cy="9" rx="3.6" ry="4.6"/></g>
    <g transform="translate(0 -22)">${cap(1)}</g></g>`;

  const svg = (box, inner, cls = '') => `<svg class="${cls}" viewBox="${box}" aria-hidden="true">${inner}</svg>`;
  const tile = (t, x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><polygon points="${hexagon()}" fill="${TERRAIN[t].fill}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>${TEXTURE[t](TERRAIN[t].mark)}</g>`;

  /** O desenho de uma dica: o que ela cita e, embaixo, a quantos passos. O contrário leva um risco. */
  function clueIcon(clue, cls = 'icone') {
    const id = M.idOf(clue);
    let art;
    if (M.kindOf(id) === 'par') art = tile(id[0], -21, -11, 0.52) + tile(id[1], 21, 11, 0.52);
    else if (id === '1t') art = `<g transform="translate(-17 -8)">${being('u', 1.12)}</g><g transform="translate(17 -8)">${being('c', 1.12)}</g>`;
    else if (id[0] === '1') art = tile(id[1], 0, -8, 0.62);
    else if (id === '2u' || id === '2c') art = `<g transform="translate(0 -10)">${being(id[1], 1.5)}</g>`;
    else if (id[0] === '2') art = `<g transform="translate(0 -9)">${landmark(id[1], 'b', 0.86)}</g>`;
    else art = `<g transform="translate(-18 -10)">${landmark('o', id[1], 0.62)}</g><g transform="translate(19 -9)">${landmark('i', id[1], 0.66)}</g>`;
    const reach = M.kindOf(id) === 'par' ? '' : `<g transform="translate(0 33)">${Array.from({ length: Number(id[0]) }, (_, k, w = Number(id[0])) => `<circle cx="${(k - (w - 1) / 2) * 15}" r="5" fill="${INK}"/>`).join('')}</g>`;
    const not = M.isNot(clue) ? `<path d="M-38 34L38 -38" stroke="${PAPER}" stroke-width="13" stroke-linecap="round"/><path d="M-38 34L38 -38" stroke="#E5262B" stroke-width="7" stroke-linecap="round"/>` : '';
    return svg('-46 -44 92 88', art + reach + not, cls);
  }

  const api = {
    INK, PAPER, HANDS, COLOR, TERRAIN, LAND, WIDTH, HEIGHT, board, closeUp, clueIcon, at,
    token: (hand, yes, label, cls = 'ficha') => svg('-24 -24 48 50', token(hand, yes, 21, label), cls),
    terrain: (t, cls = 'icone') => svg('-54 -48 108 96', tile(t, 0, 0, 1), cls),
    landmark: (kind, color, cls = 'icone') => svg('-36 -40 72 72', landmark(kind, color), cls),
    being: (who, cls = 'icone') => svg('-18 -18 36 36', being(who), cls),
    cap: (cls = 'icone') => svg('-36 -40 76 68', cap(1), cls),
    whirl: (cls = 'saci') => svg('-46 -64 92 128', whirl(1), cls),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Desenho = api;
})(typeof window !== 'undefined' ? window : globalThis);
