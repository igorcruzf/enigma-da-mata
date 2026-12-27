// Enigma da mata — interface. Desenha o que cada celular pode ver, e a tela do meio da mesa.
// A sala, os toques, o redesenho e as telas iguais em todos os jogos vêm da Igoteca (/base.js).
(() => {
  'use strict';

  const M = Mapa;
  const D = Desenho;
  const F = Falas;
  const R = Enigma;
  const KEY = 'enigma-da-mata:';

  /** O que é só deste aparelho, enquanto a sala está aberta. */
  const own = () => ({
    game: 0, // partida que está na tela
    at: 0, // quantas vezes já tinham apontado, na última vez que esta tela mudou
    clueOpen: false, // a minha dica está à vista
    look: null, // ficha aberta: o id de uma pessoa, ou 'ajuda'
    lookHand: 0, // com duas dicas por pessoa, qual delas
    face: null, // na ficha: 'mapa' ou 'folha'
    inverse: false, // na folha do avançado, as dicas ao contrário
    guide: 'dicas', // qual parte do guia está aberta
    cell: null, // dica tocada na folha, para ler por extenso
    map: false, // o mapa de escolher lugar está aberto neste celular (na tela da mesa, ele fica fechado)
    here: false, // mapa inteiro neste celular, com o jogo na tela da mesa
    wide: false, // no lugar apontado, o mapa todo em vez da janela de perto
    sel: null, // lugar que toquei
    hand: null, // com qual das minhas marcas
    yes: null, // resposta escolhida, antes de confirmar
    pass: -1, // a pergunta que não era comigo (o `at` dela)
    fix: null, // correção em andamento: { hand, hex, to }
    peek: null, // correção de outra pessoa que estou olhando
    fixSeen: 0, // até qual correção já vi
    hintSeen: null,
    rang: '', // o último momento em que este celular chamou a pessoa
    who: false, // na tela da mesa: escolhendo quem procura
    endHand: null, // no fim, só as marcas desta dica
  });

  const { S, h, plural, list, ask, toast, buzz, act, actFor, rest, render, isHost, isLive, trocaBtn, resumeBox, homeForm, endMatch, inviteUrl, tableUrl, tableButton, qr, start } = Base.game({
    game: R.definition(),
    title: NOMES.jogo,
    live: R.LIVE,
    view: (cur, online) => R.viewFor(cur.state, cur.me, cur.roster, online),
    results: R.results,
    own,
    options: () => ({ ...S.create }),
    end: { ask: 'Encerrar a partida agora? Todo mundo vê onde o Saci estava, e ninguém ganha.' },
    leave: (st) => (isLive(st) && st.playing ? 'A sua dica fica aberta para todo mundo, e a partida continua sem você.' : ''),
    note: (id) => (S.onScreen.wins[id] ? plural(S.onScreen.wins[id], 'vitória', 'vitórias') : ''),
    key: (st) => `${isLive(st) ? 'partida' : st.phase}:${st.games}`,
    home: homeView,
    screen: gameView,
    table: tableView,
    notice: noticeView,
    needsMe,
    need: { title: 'É com você' },
    before,
    after,
    anytime: ['clue', 'look', 'close', 'face', 'inverse', 'cell', 'note', 'lookHand', 'here', 'help', 'flat', 'endHand', 'howScreen', 'fixOk', 'wide', 'guide'],
    action: (a, el, st) => (actions[a] ? actions[a](el, st) : act(a)),
  });

  // ---------------------------------------------------------------- guardado neste aparelho

  const read = (k) => { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* aba anônima */ } };

  const saved = read('opcoes') || {};
  S.create = {
    mode: R.MODES.includes(saved.mode) ? saved.mode : R.MODES[0],
    assist: saved.assist === true,
    level: M.LEVELS.includes(saved.level) ? saved.level : M.LEVELS[0],
  };
  S.flat = read('tela') ?? matchMedia('(pointer: coarse)').matches;

  /** As anotações à mão, de uma partida só: { of: 'ABCD:3', hands: { mão: { dica: 'x' | 'v' } } }. */
  const notesOf = (st) => `${st.code}:${st.games}`;
  function notes(st, hand) {
    const all = read('notas');
    return (all && all.of === notesOf(st) && all.hands[hand]) || {};
  }
  function writeNote(st, hand, clue, mark) {
    const all = read('notas');
    const now = all && all.of === notesOf(st) ? all : { of: notesOf(st), hands: {} };
    now.hands[hand] = { ...now.hands[hand], [clue]: mark };
    if (!mark) delete now.hands[hand][clue];
    write('notas', now);
  }

  // ---------------------------------------------------------------- útil

  const nameOf = (st, id) => (id && id === st.me ? 'Você' : h(st.people[id] || 'Alguém'));
  const small = (st, id) => (id === st.me ? 'você' : h(st.people[id] || 'alguém'));
  const handsOf = (st, id) => st.hands.filter((x) => x.who === id);
  const mine = (st) => handsOf(st, st.me);
  const others = (st) => {
    const k = st.order.indexOf(st.me);
    return k < 0 ? st.order : [...st.order.slice(k + 1), ...st.order.slice(0, k)];
  };
  const noAt = (st, i) => st.cubes[i] || [];
  const yesAt = (st, i) => st.discs[i] || [];
  const isOut = (st, i) => noAt(st, i).length > 0;
  const hasMark = (x, i) => x.yes.includes(i) || x.no.includes(i);
  /** As marcas que eu posso corrigir: as minhas, e as de quem sumiu com a dica aberta, porque a mesa marca por ela. */
  const fixable = (st) => (st.playing ? st.hands.filter((x) => (x.who === st.me || (x.open && st.gone[x.who])) && x.yes.length + x.no.length) : []);
  /** De quem são estas mãos, sem repetir. */
  const names = (st, hands) => list([...new Set(hands.map((k) => st.hands[k].who))].map((id) => small(st, id)));
  const missingOnes = (st, hands) => `${new Set(hands.map((k) => st.hands[k].who)).size > 1 ? 'Faltam' : 'Falta'} ${names(st, hands)}`;
  /** O mapa inteiro, com as marcas de todos, mora neste celular? */
  const wholeMap = (st) => st.mode === 'cada' || S.here || !st.playing;

  const NO = '“não pode”';
  const YES = '“pode ser”';
  const tokenOf = (x, yes = true, cls = 'ficha') => D.token(x.k, yes, h(x.label), cls);
  const place = (st, i) => F.place(st.map, i);
  /** O que já disseram de um lugar. */
  function saidOf(st, i) {
    const who = (hands, verb) => (hands.length ? `${names(st, hands).replace(/^./, (c) => c.toUpperCase())} ${new Set(hands.map((k) => st.hands[k].who)).size > 1 ? 'disseram' : 'disse'} que ${verb}.` : '');
    return [who(noAt(st, i), 'não pode'), who(yesAt(st, i), 'pode ser')].filter(Boolean).join(' ').replace('Você disse', 'Você disse');
  }
  const spoken = (st) => (i) => h([place(st, i), saidOf(st, i).replace(/&[^;]*;/g, '')].filter(Boolean).join('. '));

  const board = (st, o = {}) => D.board(st.map, {
    cubes: st.cubes, discs: st.discs, labels: st.hands.map((x) => h(x.label)), name: o.pick ? spoken(st) : null, label: 'Mapa da mata', ...o,
  });

  // ---------------------------------------------------------------- com quem é

  /** As marcas que esta pessoa devia pôr no lugar apontado. Quem pergunta não responde a própria pergunta. */
  function toAnswer(st) {
    if (!st.spot || !st.playing) return [];
    if (st.spot.kind === 'ask' && (st.spot.by === st.me || S.pass === st.at)) return [];
    return st.answer.length ? st.answer : st.proxy;
  }
  function needsMe(st) {
    if (!isLive(st) || !st.playing) return false;
    return st.owes[st.me] > 0 || st.reveal || (!!st.spot && st.spot.kind === 'search' && st.answer.length > 0);
  }

  // ---------------------------------------------------------------- o que está acontecendo, em palavras

  /** Quem respondeu por último no lugar apontado. */
  const answered = (st, yes) => {
    const there = yes ? yesAt(st, st.spot.hex) : noAt(st, st.spot.hex);
    const k = [...st.spot.said].reverse().find((x) => there.includes(x)) ?? there[there.length - 1];
    return st.hands[k].who;
  };

  /** O momento da partida, para quem não tem nada a responder e para a tela da mesa. `far`: é a tela da mesa. */
  function story(st, far = false) {
    if (st.phase === 'begin') {
      const n = st.playing ? st.owes[st.me] : 0;
      const owing = st.order.filter((id) => st.owes[id] && !st.gone[id]);
      if (n) return { title: n === R.FIRST ? `Marque ${R.FIRST === 2 ? 'dois' : R.FIRST} ${NO}` : `Falta mais ${n === 1 ? 'um' : n} ${NO}`, lead: `Escolha ${n === 1 ? 'um lugar' : 'lugares'} onde, pela sua dica, o Saci não está.` };
      const wait = owing.length ? `${owing.length > 1 ? 'Faltam' : 'Falta'} ${list(owing.map((id) => small(st, id)))}.` : '';
      return far ? { title: `Marquem dois ${NO}`, lead: wait } : { title: 'Esperando os outros marcarem', lead: wait };
    }
    const s = st.spot;
    if (!s) {
      return { title: st.at ? 'Podem continuar' : 'Combinem quem começa', lead: far ? 'Toque num lugar, aqui ou no celular, e pergunte para alguém: pode ser aqui?' : 'Aponte um lugar e pergunte para alguém, em voz alta: pode ser aqui?' };
    }
    const where = place(st, s.hex);
    const by = nameOf(st, s.by);
    if (s.state === 'all') return { title: 'Todo mundo disse que pode ser', lead: st.reveal ? 'É com você: abra as dicas.' : `${by} abre as dicas${far ? ' no celular' : ''}.` };
    if (s.state === 'open') {
      if (s.kind === 'search') return { title: s.by === st.me ? 'Você procura o Saci' : `${by} procura o Saci`, lead: far ? `${missingOnes(st, s.waiting)}` : `${where}. ${missingOnes(st, s.waiting)}.` };
      return { title: s.by ? (s.by === st.me ? 'Você apontou' : `${by} pergunta`) : 'Pode ser aqui?', lead: s.by === st.me ? `${where}. Diga em voz alta para quem é a pergunta.` : s.by ? `Pode ser aqui? ${where}.` : where };
    }
    const no = s.state === 'no';
    const debt = !st.owed ? '' : st.owed === st.me ? `Agora marque um ${NO} seu, em outro lugar.` : `${by} marca um ${NO} em outro lugar.`;
    return { title: `${nameOf(st, answered(st, !no))} disse que ${no ? 'não pode' : 'pode ser'}`, lead: debt || `${where}.` };
  }

  /** Uma correção, em uma frase. */
  const fixText = (st, f) => `${place(st, f.hex)}. Antes, ${f.was ? YES : NO}. Agora, ${f.now === null ? 'sem marca' : f.now ? YES : NO}.`;

  // ---------------------------------------------------------------- as pessoas, no alto

  function chips(st) {
    const person = (id) => {
      const state = st.gone[id] === 'left' ? 'saiu' : st.gone[id] ? 'ausente' : '';
      return `<button class="chip${st.gone[id] ? ' fora' : ''}" data-action="look" data-player="${h(id)}" aria-expanded="${S.look === id}" aria-label="${h(st.people[id])}${state ? `, ${state}` : ''}. Ver o que já disse">
        <span class="fichas">${handsOf(st, id).map((x) => tokenOf(x)).join('')}</span><span class="nome">${h(st.people[id])}</span></button>`;
    };
    const me = st.playing ? `<button class="chip minha" data-action="clue" aria-pressed="${S.clueOpen}">
        <span class="fichas">${mine(st).map((x) => tokenOf(x)).join('')}</span><span class="nome">${S.clueOpen ? 'Esconder' : mine(st).length > 1 ? 'Minhas dicas' : 'Minha dica'}</span></button>` : '';
    return `<nav class="roda" aria-label="Pessoas">${me}${others(st).map(person).join('')}
      <button class="chip ajuda" data-action="help" aria-expanded="${S.look === 'ajuda'}" aria-label="Ajuda: dicas possíveis, mapa e regras"><span class="sinal">?</span><span class="nome">Ajuda</span></button></nav>`;
  }

  const speech = ({ title, lead }) => `<div class="fala"><h2>${title}</h2>${lead ? `<p class="lead">${lead}</p>` : ''}</div>`;

  /** Uma tela da partida: quem está na mesa, o que se lê, a peça e os botões. */
  const play = (st, { text, piece, buttons, cls = '' }) => `
    <section class="painel">${chips(st)}${speech(text)}</section>
    <section class="palco ${cls}">${piece}</section>
    <footer class="dock">${buttons}</footer>`;

  /** O mapa de perto, em volta de um lugar, na janela. */
  const windowOn = (st, i, o = {}) => `<div class="janela">${board(st, { zoom: i, fill: true, ...o })}</div>`;

  /** A minha dica numa tira, embaixo do mapa: fechada, até eu tocar. */
  function clueStrip(st, hands = mine(st)) {
    const open = S.clueOpen || hands.some((x) => x.who !== st.me);
    if (!open) return `<button class="tira fechada" data-action="clue" aria-pressed="false" data-id="tira">${hands.length > 1 ? 'Ver as minhas dicas' : 'Ver a minha dica'}</button>`;
    return hands.map((x) => `<button class="tira" data-action="clue" aria-pressed="true" data-id="tira${x.k}">${D.clueIcon(x.clue, 'tira-icone')}<span><small>${x.who === st.me ? (hands.length > 1 ? `Dica ${h(x.label)}` : 'Sua dica') : `Dica de ${h(st.people[x.who])}`}</small><b>${h(F.clue(x.clue))}</b></span></button>`).join('');
  }

  // ---------------------------------------------------------------- a folha de dicas

  /**
   * Todas as dicas que existem no jogo, em grade. `state(clue)` diz como está cada uma: 'ok' (ainda pode ser), 'out'
   * (já não pode), 'x' e 'v' (anotado à mão) ou ''. No avançado, a chave mostra as contrárias.
   */
  function sheet(st, state, action) {
    const groups = M.groups(st.level);
    const not = st.level === 'avancado' && S.inverse;
    const cell = (id) => {
      const clue = not ? `-${id}` : id;
      const s = state(clue);
      const say = { ok: 'ainda pode ser', out: 'já não pode', x: 'riscada por você', v: 'marcada por você' }[s] || '';
      return `<button class="dica ${s}" data-action="${action}" data-id="${clue}" aria-label="${h(F.clue(clue))}${say ? ` ${say}` : ''}">${D.clueIcon(clue)}${s === 'x' ? '<b class="risco">✕</b>' : s === 'v' ? '<b class="certo">✓</b>' : ''}</button>`;
    };
    const part = (g) => `<div class="grupo g${g.id}"><p>${(not ? F.groupNot : F.group)[g.id]}</p><div class="celas" style="--n:${g.clues.length}">${g.clues.map(cell).join('')}</div></div>`;
    return `<div class="folha${st.level === 'avancado' ? ' mais' : ''}">${groups.map(part).join('')}</div>`;
  }
  const inverseSwitch = (st) => (st.level === 'avancado' ? `<button class="btn btn-line fino" data-action="inverse">${S.inverse ? 'Ver as normais' : 'Ver as contrárias'}</button>` : '');

  /** O que se sabe de uma pessoa: as marcas dela no mapa e as dicas que ainda podem ser a dela. Só as marcas dela. */
  function personView(st) {
    const id = S.look;
    const hands = handsOf(st, id);
    const x = hands[Math.min(S.lookHand, hands.length - 1)];
    const name = h(st.people[id]);
    const face = S.face || (st.assist ? 'folha' : 'mapa');
    const said = x.yes.length + x.no.length ? `Marcou ${[x.yes.length ? `${x.yes.length} ${YES}` : '', x.no.length ? `${x.no.length} ${NO}` : ''].filter(Boolean).join(' e ')}` : 'Ainda não marcou nada';
    const cellText = S.cell && face === 'folha' ? h(F.clue(S.cell)) : '';
    let text;
    let piece;
    if (x.clue) {
      text = { title: `A dica de ${name} está aberta`, lead: h(F.clue(x.clue)) };
      piece = board(st, { only: x.k });
    } else if (face === 'mapa') {
      text = { title: `O que ${name} já disse`, lead: `${said}.` };
      piece = board(st, { only: x.k });
    } else if (st.assist) {
      const can = new Set(M.possible(st.map, st.level, x, st.hint));
      text = { title: `${plural(can.size, 'dica ainda pode', 'dicas ainda podem')} ser de ${name}`, lead: cellText || `${said}. Toque numa dica para ler.` };
      piece = sheet(st, (clue) => (can.has(clue) ? 'ok' : 'out'), 'cell');
    } else {
      const mark = notes(st, x.k);
      text = { title: `Suas anotações sobre ${name}`, lead: cellText || 'Toque numa dica para riscar, e de novo para marcar. Só você vê.' };
      piece = sheet(st, (clue) => mark[clue] || '', 'note');
    }
    const tab = (k, label) => `<button class="aba-ficha" role="radio" aria-checked="${face === k}" data-action="face" data-id="${k}">${label}</button>`;
    return play(st, {
      text,
      piece,
      cls: face === 'mapa' || x.clue ? 'com-mapa' : 'com-folha',
      buttons: `
        ${hands.length > 1 ? `<div class="escolha" role="radiogroup" aria-label="Qual das dicas">${hands.map((y, k) => `<button class="opcao" role="radio" aria-checked="${y === x}" data-action="lookHand" data-n="${k}">${tokenOf(y)}<span>${k + 1}ª dica</span></button>`).join('')}</div>` : ''}
        <div class="linha-dock">
          ${x.clue ? '' : `<div class="abas" role="radiogroup" aria-label="O que ver">${tab('mapa', 'No mapa')}${tab('folha', st.assist ? 'Dicas' : 'Anotar')}</div>`}
          ${face === 'folha' && !x.clue ? inverseSwitch(st) : ''}
          ${closeBtn(st)}
        </div>`,
    });
  }

  const closeBtn = (st) => {
    const call = needsMe(st);
    return `<button class="btn ${call ? 'btn-go' : 'btn-line'} fino" data-action="close">${call ? 'É com você' : 'Fechar'}</button>`;
  };

  /**
   * O guia que cada um abre no próprio celular, de qualquer momento da partida: todas as dicas por escrito, o que tem no
   * mapa e o que se faz na vez. É igual para todo mundo, e não sabe nada da dica de ninguém.
   */
  const GUIDE = { dicas: 'Dicas', mapa: 'Mapa', vez: 'Regras' };
  const guideList = (items, cls) => `<ul class="${cls}">${items.map(([art, text, out]) => `<li${out ? ' class="out"' : ''}>${art}<span>${text}</span></li>`).join('')}</ul>`;
  const guidePart = (title, inner) => `<section><h3>${title}</h3>${inner}</section>`;

  function guideClues(st) {
    const not = st.level === 'avancado' && S.inverse;
    return M.groups(st.level).map((g) => guidePart((not ? F.headNot : F.head)[g.id], guideList(g.clues.map((id) => {
      const clue = not ? `-${id}` : id;
      return [D.clueIcon(clue), h(F.tail(clue)), st.hint && M.about(clue, st.hint)];
    }), 'guia-dicas'))).join('');
  }
  function guideMap(st) {
    const { terrenos, bichos, marcos, cores } = NOMES;
    const colors = M.COLORS.slice(0, st.level === 'avancado' ? 4 : 3);
    const row = (kind) => colors.map((c) => [D.landmark(kind, c), h(`${marcos[kind].nome} ${kind === 'o' ? cores[c].oca : cores[c].ipe}`)]);
    return [
      guidePart('Biomas', guideList(M.TERRAINS.map((t) => [D.terrain(t), h(terrenos[t].nome)]), 'guia-pecas cinco')),
      guidePart('Territórios', guideList([
        [D.land('u'), `<b>${h(bichos.u.nome)}</b> A beirada é de pegadas.`],
        [D.land('c'), `<b>${h(bichos.c.nome)}</b> A beirada é de dentes.`],
      ], 'guia-dicas altas')),
      guidePart('Ocas e ipês, um de cada cor', guideList([...row('o'), ...row('i')], `guia-pecas ${colors.length > 3 ? 'quatro' : 'tres'}`)),
      guidePart('Marcas', guideList([
        [D.token(0, false, ''), '<b>Não pode</b> Pela dica de quem marcou, o Saci não está ali.'],
        [D.token(0, true, ''), '<b>Pode ser</b> Pela dica de quem marcou, o Saci pode estar ali.'],
      ], 'guia-dicas altas')),
      guidePart('Passos', `<div class="guia-passos">${D.steps()}<p>Cada passo leva a um lugar vizinho. “A até 2 passos de uma oca” vale no lugar da oca, nos vizinhos dela (1) e nos vizinhos deles (2).</p></div>`),
    ].join('');
  }
  const guideTurn = (st) => F.turn.map(([title, lines]) => guidePart(title, `<ul class="guia-regras">${lines.map((x) => `<li>${h(x)}</li>`).join('')}</ul>`)).join('')
    + (st.hands.length > st.order.length ? guidePart('Com 2 pessoas', '<ul class="guia-regras"><li>Cada uma tem duas dicas. Diga sobre qual delas é a pergunta.</li></ul>') : '');

  function helpView(st) {
    const more = st.level === 'avancado';
    const [title, lead, inner] = {
      dicas: [
        `${M.pool(st.level).length} dicas possíveis`,
        st.hint ? h(F.hint(st.hint)) : more ? (S.inverse ? 'Estas são as contrárias. As normais também valem.' : 'Vale uma destas ou o contrário de uma delas.') : 'A dica de cada um é uma destas.',
        guideClues,
      ],
      mapa: ['O que tem no mapa', 'Cada lugar é um bioma. Alguns têm território, oca ou ipê.', guideMap],
      vez: ['Como se joga', 'Quem controla a vez são vocês, na mesa.', guideTurn],
    }[S.guide];
    return play(st, {
      text: { title, lead },
      piece: `<div class="guia">${inner(st)}</div>`,
      cls: 'com-guia',
      buttons: `
        <div class="abas" role="radiogroup" aria-label="Partes do guia">${Object.entries(GUIDE).map(([k, name]) => `<button class="aba-ficha" role="radio" aria-checked="${S.guide === k}" data-action="guide" data-id="${k}">${name}</button>`).join('')}</div>
        <div class="linha-dock">
          ${S.guide === 'dicas' && st.playing && !st.hint ? '<button class="btn btn-line fino" data-action="hint">Pedir ajuda</button>' : ''}
          ${S.guide === 'dicas' ? inverseSwitch(st) : ''}
          ${closeBtn(st)}
        </div>`,
    });
  }

  // ---------------------------------------------------------------- escolher um lugar

  const lens = (st, i) => `<div class="lupa-caixa" aria-hidden="true">${i === null ? D.saci('lupa-vazia') : D.closeUp(st.map, i, { ...(wholeMap(st) ? { cubes: st.cubes, discs: st.discs } : markOnly(st, i)), labels: st.hands.map((x) => h(x.label)), sel: i })}</div>`;
  /** Na lupa do celular sem mapa, as marcas do lugar tocado aparecem: é o que se veria chegando perto da tela da mesa. */
  const markOnly = (st, i) => ({ cubes: isOut(st, i) ? { [i]: st.cubes[i] } : {}, discs: yesAt(st, i).length ? { [i]: st.discs[i] } : {} });

  /** Quem joga com duas dicas escolhe com qual marca. O desenho da dica só aparece com a dica aberta. */
  function handPicker(st, hands, now, action = 'hand') {
    if (hands.length < 2) return '';
    return `<div class="escolha" role="radiogroup" aria-label="Qual das marcas">${hands.map((x) => `
      <button class="opcao" role="radio" aria-checked="${now === x.k}" data-action="${action}" data-n="${x.k}">${tokenOf(x)}${S.clueOpen && x.clue ? D.clueIcon(x.clue, 'mini') : `<span>Dica ${h(x.label)}</span>`}</button>`).join('')}</div>`;
  }

  /** Os botões de quem está com o mapa na mão. */
  function pickButtons(st) {
    const i = S.sel;
    const back = st.mode === 'tela' && !S.here ? '<button class="link" data-action="mapOff">Voltar</button>' : '';
    const foot = `<div class="linha-dock links">${back}${links(st, { map: !back })}</div>`;
    const wrap = (inner) => `<div class="vez-dock">${lens(st, i)}<div class="vez-botoes">${inner}</div></div>${foot}`;
    if (st.phase === 'begin' && !st.owes[st.me]) return foot;
    if (i === null) return wrap('<p class="nota-dock">Toque num lugar do mapa.</p>');
    const there = mine(st).filter((x) => hasMark(x, i));
    const fix = there.length ? `<button class="btn btn-line fino" data-action="fixHere">Corrigir a minha marca</button>` : '';
    if (isOut(st, i)) return wrap(`<p class="nota-dock">Esse lugar já foi descartado.</p>${fix}`);
    const free = mine(st).filter((x) => !hasMark(x, i));
    const now = free.find((x) => x.k === S.hand) || free[0];
    const mark = (yes) => `<button class="btn btn-line fino marcar" data-action="put" data-id="${yes ? 'sim' : 'nao'}">${tokenOf(now, yes)}<span>${yes ? 'Pode ser' : 'Não pode'}</span></button>`;
    if (st.phase === 'begin') return wrap(`${handPicker(st, free, now && now.k)}${now ? `<button class="btn btn-go" data-action="put" data-id="nao">${tokenOf(now, false)}<span>Marcar ${NO}</span></button>` : fix}`);
    return wrap(`
      <div class="linha-dock"><button class="btn btn-go fino" data-action="point" data-id="ask">Perguntar</button><button class="btn btn-go fino" data-action="point" data-id="search">Procurar</button></div>
      ${handPicker(st, free, now && now.k)}
      ${now ? `<div class="linha-dock so-marcar"><span>ou só marcar</span>${mark(false)}${mark(true)}</div>` : fix}`);
  }

  /** O que cabe fazer a qualquer hora, em letra pequena. */
  function links(st, { map = true } = {}) {
    const last = st.last && mine(st).some((x) => x.k === st.last.hand);
    return [
      st.spot && st.spot.kind === 'ask' && st.spot.state === 'open' && S.pass === st.at && st.answer.length ? '<button class="link" data-action="unpass">Responder a pergunta</button>' : '',
      last ? '<button class="link" data-action="undo">Desfazer</button>' : '',
      fixable(st).length ? '<button class="link" data-action="fixOn">Corrigir uma marca</button>' : '',
      map && st.mode === 'tela' && st.playing ? `<button class="link" data-action="here">${S.here ? 'Fechar o mapa' : 'Mapa neste celular'}</button>` : '',
    ].filter(Boolean).join('');
  }

  function pickView(st) {
    const whole = wholeMap(st);
    const i = S.sel;
    const free = i !== null;
    const text = S.clueOpen ? clueText(st) : free ? { title: place(st, i), lead: saidOf(st, i) || 'Ninguém marcou nada aqui.' } : story(st);
    return play(st, {
      text,
      piece: board(st, { pick: true, sel: i, ...(whole ? { spot: st.spot && st.spot.hex } : { plain: mine(st).map((x) => x.k) }) }),
      cls: 'com-mapa',
      buttons: pickButtons(st),
    });
  }

  /** A minha dica por extenso, no lugar da frase da vez. */
  function clueText(st) {
    const l = mine(st);
    if (l.length > 1) return { title: l.map((x) => `<span class="linha">${tokenOf(x)} ${h(F.clue(x.clue))}</span>`).join(''), lead: '' };
    return { title: h(F.clue(l[0].clue)), lead: h(F.detail(l[0].clue)) };
  }

  /** Sem mapa neste celular: a dica, como uma carta na mão, e o botão de escolher um lugar. */
  function cardView(st) {
    const cards = `<div class="cartas n${mine(st).length}">${mine(st).map((x) => (S.clueOpen
      ? `<button class="carta aberta" data-action="clue" aria-pressed="true" data-id="carta${x.k}">${D.clueIcon(x.clue, 'arte')}<b>${h(F.clue(x.clue))}</b><small>${h(F.detail(x.clue))}</small></button>`
      : `<button class="carta fechada" data-action="clue" aria-pressed="false" data-id="carta${x.k}">${D.saci('arte')}<b>${mine(st).length > 1 ? `Dica ${h(x.label)}` : 'Minha dica'}</b><small>Toque para ver</small></button>`)).join('')}</div>`;
    const wait = st.phase === 'begin' && !st.owes[st.me];
    const debt = st.owed === st.me;
    return play(st, {
      text: story(st),
      piece: cards,
      cls: 'com-carta',
      buttons: `
        ${wait ? '' : `<button class="btn ${st.owes[st.me] || debt || !st.spot ? 'btn-go' : 'btn-line'}" data-action="mapOn">${st.owes[st.me] || debt ? 'Escolher onde marcar' : 'Apontar um lugar'}</button>`}
        <div class="linha-dock links">${links(st) || '<span class="nota-dock">Fique de olho nas marcas dos outros.</span>'}</div>`,
    });
  }

  // ---------------------------------------------------------------- o lugar apontado

  /** Alguém apontou, e eu posso responder. O jogo não sabe de quem é a pergunta: quem não for, dispensa. */
  function answerView(st, hands) {
    const s = st.spot;
    const list_ = hands.map((k) => st.hands[k]);
    const now = list_.find((x) => x.k === S.hand) || list_[0];
    const forOther = now.who !== st.me;
    const self = s.by === st.me;
    const verb = s.kind === 'ask' ? 'pergunta' : 'procura o Saci';
    const text = forOther
      ? { title: `Marquem por ${h(st.people[now.who])}`, lead: `Olhem a dica e decidam juntos. ${place(st, s.hex)}.` }
      : { title: 'Pode ser aqui?', lead: self ? `Você procura o Saci: ${place(st, s.hex)}` : `<b>${nameOf(st, s.by)}</b> ${verb}: ${place(st, s.hex)}` };
    const big = (yes) => `<button class="resposta ${yes ? 'sim' : 'nao'}" data-action="say" data-id="${yes ? 'sim' : 'nao'}">${tokenOf(now, yes)}<span>${yes ? 'Pode ser' : 'Não pode'}</span></button>`;
    const buttons = S.yes === null
      ? `<div class="respostas">${big(false)}${big(true)}</div>`
      : `<div class="respostas certeza"><button class="btn btn-line" data-action="unsay">Voltar</button><button class="btn btn-go" data-action="answer">${tokenOf(now, S.yes)}<span>Marcar ${S.yes ? YES : NO}</span></button></div>`;
    const foot = s.kind === 'ask' ? '<button class="link" data-action="pass">A pergunta não é para mim</button>' : `<span class="nota-dock">Diga em voz alta e marque.${s.waiting.length > hands.length ? ` ${missingOnes(st, s.waiting.filter((k) => st.hands[k].who !== st.me))} também.` : ''}</span>`;
    return play(st, {
      text,
      ...spotPiece(st),
      buttons: `${handPicker(st, list_, now.k)}${clueStrip(st, forOther ? [now] : list_.length > 1 ? [now] : mine(st))}${buttons}<div class="linha-dock links">${foot}${wideBtn()}</div>`,
    });
  }

  /** O lugar apontado: de perto, para ver o que tem ali, ou no mapa todo, para contar os passos. */
  const spotPiece = (st) => (S.wide ? { piece: board(st, { spot: st.spot.hex }), cls: 'com-mapa' } : { piece: windowOn(st, st.spot.hex, { spot: st.spot.hex }), cls: 'com-janela' });
  const wideBtn = () => `<button class="link" data-action="wide">${S.wide ? 'Ver de perto' : 'Ver o mapa todo'}</button>`;

  /** O lugar apontado, para quem já respondeu, para quem apontou e para a hora de abrir as dicas. */
  function spotView(st) {
    const s = st.spot;
    const own_ = s.by === st.me;
    const text = S.clueOpen ? clueText(st) : story(st);
    const undo = s.state === 'open' && !s.said.length && (own_ || !s.by) ? '<button class="link" data-action="unpoint">Apontei o lugar errado</button>' : '';
    return play(st, {
      text,
      ...spotPiece(st),
      buttons: `
        ${st.reveal ? '<button class="btn btn-go" data-action="reveal">Abrir as dicas</button>' : ''}
        <div class="linha-dock links">${undo}${wideBtn()}${links(st, { map: false })}</div>`,
    });
  }

  /** O que outra pessoa corrigiu. */
  function peekView(st) {
    const f = st.fixes.find((x) => x.n === S.peek);
    return play(st, {
      text: { title: `${nameOf(st, f.who)} corrigiu uma marca`, lead: fixText(st, f) },
      piece: windowOn(st, f.hex, { fixed: [f.hex] }),
      cls: 'com-janela',
      buttons: '<button class="btn btn-go" data-action="fixOk">Entendi</button>',
    });
  }

  // ---------------------------------------------------------------- corrigir uma marca

  function fixView(st) {
    const hands = fixable(st);
    const x = hands.find((y) => y.k === S.fix.hand) || hands[0];
    const { hex, to } = S.fix;
    if (hex === null) {
      return play(st, {
        text: { title: 'Qual marca você quer corrigir?', lead: 'Toque nela no mapa. Pode ser uma antiga.' },
        piece: board(st, { only: x.k, pick: true }),
        cls: 'com-mapa',
        buttons: `${handPicker(st, hands, x.k, 'fixHand')}<button class="btn btn-line" data-action="fixOff">Desistir</button>`,
      });
    }
    const was = x.yes.includes(hex);
    const option = (id, inner) => `<button class="opcao larga" role="radio" aria-checked="${to === id}" data-action="fixTo" data-id="${id}">${inner}</button>`;
    return play(st, {
      text: { title: place(st, hex), lead: `Está marcado ${was ? YES : NO}. O que muda?` },
      piece: windowOn(st, hex, { sel: hex }),
      cls: 'com-janela',
      buttons: `
        <div class="escolha" role="radiogroup" aria-label="O que muda">
          ${st.phase === 'begin' ? '' : option('troca', `${tokenOf(x, !was)}<span>Vira ${was ? NO : YES}</span>`)}
          ${option('tira', '<span>Tirar a marca</span>')}
        </div>
        <div class="linha-dock">
          <button class="btn btn-line" data-action="fixOff">Desistir</button>
          <button class="btn btn-go" data-action="fix" ${to ? '' : 'disabled'}>Corrigir</button>
        </div>
        <p class="nota-dock">Todo mundo vê o que mudou.</p>`,
    });
  }

  // ---------------------------------------------------------------- qual das telas

  function matchView(st) {
    if (S.look === 'ajuda') return helpView(st);
    if (S.look && st.order.includes(S.look)) return personView(st);
    if (!st.playing) return play(st, { text: { title: story(st).title, lead: 'Você chegou com a partida rolando. Entra na próxima.' }, piece: board(st, { spot: st.spot && st.spot.hex }), cls: 'com-mapa', buttons: '<div class="linha-dock links"><span class="nota-dock">Acompanhe pelo mapa.</span></div>' });
    if (S.fix && fixable(st).length) return fixView(st);
    if (S.peek && st.fixes.some((f) => f.n === S.peek)) return peekView(st);
    const hands = toAnswer(st);
    if (hands.length) return answerView(st, hands);
    const s = st.spot;
    if (s && !S.map && (s.state === 'all' || (s.state === 'open' && (s.kind === 'search' || s.by === st.me)))) return spotView(st);
    if (S.map || wholeMap(st)) return pickView(st);
    return cardView(st);
  }

  function noticeView(st) {
    if (!isLive(st)) return '';
    const banner = (text, ...buttons) => `<div class="banner"><span>${text}</span>${buttons.map(([a, label, more = '']) => ` <button class="link" data-action="${a}" ${more}>${label}</button>`).join('')}</div>`;
    if (st.stuck) return banner(`Só sobrou ${st.gone[st.me] === '' ? 'você' : 'uma pessoa'} na partida.`, ...(isHost(st) ? [['endNow', 'Encerrar']] : []));
    if (st.missing.length && st.playing) return banner(`${h(st.people[st.missing[0]])} está sem sinal.`, ['open', 'Abrir a dica', `data-player="${h(st.missing[0])}"`]);
    const f = st.fixes.filter((x) => x.n > S.fixSeen && x.who !== st.me).at(-1);
    if (f && !S.peek) return banner(`${h(st.people[f.who])} corrigiu uma marca.`, ['fixPeek', 'Ver', `data-n="${f.n}"`], ['fixOk', 'Ok']);
    if (st.mode === 'tela' && !st.hasScreen && !S.here && st.playing) return banner('A tela da mesa está desligada.', ['howScreen', 'Ligar']);
    return '';
  }

  // ---------------------------------------------------------------- começo, espera e fim

  const MODE = {
    tela: { name: 'Tela na mesa', desc: 'O mapa fica à vista de todo mundo, num tablet, na TV ou num celular que sobrar. No seu, ficam a sua dica e as suas marcas.' },
    cada: { name: 'Cada um no seu', desc: 'O mapa inteiro aparece em todos os celulares.' },
  };
  const LEVEL = { normal: { name: 'Normal', desc: 'São 23 dicas possíveis.' }, avancado: { name: 'Avançado', desc: 'Com a oca e o ipê rosa, são 24 dicas. O contrário de cada uma também vale, e aí são 48.' } };
  const ASSIST = {
    false: { name: 'Clássica', desc: 'Cada um guarda de cabeça ou anota do seu jeito.' },
    true: { name: 'Assistida', desc: 'Toque numa pessoa e veja quais dicas ainda podem ser a dela.' },
  };

  /** Uma escolha entre dois jeitos, com a explicação só do que está escolhido. */
  const seg = (label, options, now, action, attr) => `<div class="field"><span id="${action}">${label}</span><div class="seg" role="radiogroup" aria-labelledby="${action}">${Object.entries(options)
    .map(([k, o]) => `<button type="button" class="seg-opt" role="radio" aria-checked="${String(now) === k}" data-action="${action}" data-${attr}="${k}">${o.name}</button>`).join('')}</div><p class="explica">${options[now].desc}</p></div>`;
  const optionsForm = (o, prefix) => `
    ${seg('Onde fica o mapa', MODE, o.mode, `${prefix}Mode`, 'mode')}
    ${seg('Anotações', ASSIST, o.assist, `${prefix}Assist`, 'id')}
    ${seg('Nível', LEVEL, o.level, `${prefix}Level`, 'id')}`;

  const HERO = `<div class="hero-arte" aria-hidden="true">${['R', 'M', 'T', 'B', 'S'].map((t) => D.terrain(t, 'hero-lugar')).join('')}${D.landmark('i', 'a', 'hero-ipe')}${D.landmark('o', 'x', 'hero-oca')}${D.saci('hero-saci')}</div>`;

  function homeView() {
    return `
      <header class="hero">
        <h1 class="logo">Enigma <span>da mata</span></h1>
        ${HERO}
        <p class="tagline">O Saci se escondeu na mata, e cada um tem uma <b>dica secreta</b> de onde ele está. Faça perguntas, junte as pistas e encontre o Saci antes dos outros.</p>
      </header>
      ${resumeBox()}
      ${homeForm(optionsForm(S.create, 'create'))}
      ${S.table ? '' : `<div class="bloco">${tableButton('btn btn-line cheio')}</div>`}
      ${howTo()}
      <a class="igoteca-link" href="https://igorcruzf.github.io/">Mais jogos na <b>Igoteca</b></a>`;
  }

  const howTo = () => `
    <details class="howto">
      <summary>Como se joga</summary>
      <ol class="steps">
        <li>Cada pessoa recebe uma dica secreta, como “a até 2 passos de uma oca”. Juntando todas as dicas, só sobra um lugar no mapa: é lá que o Saci está.</li>
        <li>Cada passo leva a um lugar vizinho, e o ponto de partida também vale: “a até 2 passos de uma oca” inclui o lugar da oca.</li>
        <li>Para começar, cada um olha a própria dica e marca dois lugares onde o Saci não está.</li>
        <li>Combinem quem começa. Quem controla a vez são vocês, na mesa. Na sua, aponte um lugar e pergunte para alguém, em voz alta: “pode ser aqui?”. A pessoa olha a dica dela e marca no próprio celular. A ficha redonda é “pode ser”, e a quadrada é “não pode”.</li>
        <li>Se a resposta for “não pode”, você também marca um “não pode” seu, em outro lugar. Ou seja, toda pergunta pode entregar um pouco da sua dica.</li>
        <li>Acha que descobriu? Na sua vez, em vez de perguntar, procure o Saci ali. Se você já tinha marcado aquele lugar, ponha antes um “pode ser” em outro. Os outros respondem um por um, seguindo a roda, até alguém dizer que não pode. Se ninguém disser, abram as dicas.</li>
        <li>Lugar com ficha quadrada está descartado: ninguém pergunta nem procura mais ali.</li>
        <li>O jogo não avisa quando alguém marca errado: é o risco. Percebeu um erro seu? Dá para corrigir, e todo mundo fica sabendo.</li>
      </ol>
      <p class="nota">Com 2 pessoas, cada uma joga com duas dicas, e a pergunta é sobre uma delas. Travou? Uma vez por partida, vocês podem pedir ajuda, e o jogo conta uma coisa que não está em nenhuma dica.</p>
    </details>`;

  /** Como ligar a tela do meio da mesa, para quem está com o celular na mão. */
  const screenBox = (st) => `
    <section class="panel tela-caixa${st.hasScreen ? ' ligada' : ''}">
      ${st.hasScreen
        ? '<p class="tela-ok"><b>Tela da mesa ligada.</b> O mapa aparece nela.</p>'
        : `<h3>Ligue a tela da mesa</h3>
          <div class="tela-como">${qr(tableUrl(st.code), 'QR code da tela da mesa')}
            <p>Aponte a câmera do <b>tablet ou do celular que vai ficar na mesa</b> para este código. Na TV ou no computador, abra o jogo, toque em “Usar este aparelho como tela da mesa” e digite <b>${h(st.code)}</b>.</p></div>`}
    </section>`;

  const codeTiles = (code) => `<div class="code-tiles" role="img" aria-label="Código da sala: ${h(code.split('').join(' '))}">${code.split('').map((c) => `<span>${h(c)}</span>`).join('')}</div>`;

  const peopleList = (st) => `<ul class="people">${st.players.map((p) => `<li data-pessoa="${h(p.id)}" class="${p.online && !p.away ? '' : 'off'}">${h(p.name)}<span class="meta">${[
    p.id === st.me ? 'você' : '', p.id === st.hostId ? 'organiza' : '', p.away ? 'ausente' : p.online ? '' : 'sem conexão', st.wins[p.id] ? plural(st.wins[p.id], 'vitória', 'vitórias') : '',
  ].filter(Boolean).join(', ')}</span></li>`).join('')}</ul>`;

  function startButton(st, text) {
    const here = st.players.filter((p) => !p.away).length;
    const missing = Math.max(0, R.MIN_PLAYERS - here);
    if (!isHost(st)) return `<p class="espera-texto">Esperando ${h(st.people[st.hostId])} começar<span class="dots" aria-hidden="true"></span></p>`;
    return `<button class="btn btn-go" data-action="start" ${missing ? 'disabled' : ''}>${missing ? 'Falta 1 pessoa para começar' : text}</button>`;
  }

  function lobbyView(st) {
    const now = [MODE[st.mode], ASSIST[st.assist], LEVEL[st.level]].map((o) => `<p class="mode-line"><b>${o.name}.</b> ${o.desc}</p>`).join('');
    return `
      <section class="stage">
        <h2>Chame a turma</h2>
        <p class="lead">De ${R.MIN_PLAYERS} a ${R.MAX_PLAYERS} pessoas, cada uma no seu celular. É só abrir o convite ou digitar o código.</p>
        ${codeTiles(st.code)}
        <div class="bloco convite"><button class="btn btn-line" data-action="share">Convidar</button>${trocaBtn('btn btn-line')}</div>
        ${st.mode === 'tela' ? `<div class="bloco">${screenBox(st)}</div>` : ''}
        <div class="bloco">
          <p class="section-title">${plural(st.players.length, 'pessoa', 'pessoas')} na sala</p>
          ${peopleList(st)}
        </div>
        <div class="bloco opcoes">${isHost(st) ? optionsForm(st, 'set') : now}</div>
      </section>
      <footer class="dock">${startButton(st, 'Começar a partida')}</footer>`;
  }

  /** O que aconteceu, no fim: título e frase. */
  function verdict(st) {
    const { why, winner, by, hex } = st.result;
    const spot = place(st, st.target);
    if (why === 'achou') return { title: winner === st.me ? 'Você achou o Saci!' : `${nameOf(st, winner)} achou o Saci!`, lead: `Ele estava aqui: ${spot}.` };
    if (why === 'engano') return { title: 'O Saci escapou', lead: `${nameOf(st, by)} procurou no lugar errado (${place(st, hex)}), e todo mundo disse que podia ser. Ele estava aqui: ${spot}.` };
    return { title: 'Partida encerrada', lead: `O Saci estava aqui: ${spot}.` };
  }

  /** A dica de cada um, e quantas marcas não batiam com ela. */
  function clueList(st, tag = 'button') {
    return `<ul class="dicas-fim">${st.hands.map((x) => {
      const wrong = st.result.wrong.filter((w) => w.hand === x.k);
      const body = `${tokenOf(x)}${D.clueIcon(x.clue)}<span class="quem"><b>${nameOf(st, x.who)}</b>${h(F.clue(x.clue))}${wrong.length ? `<em>${plural(wrong.length, 'marca não batia', 'marcas não batiam')}</em>` : ''}</span>`;
      return `<li>${tag === 'button' ? `<button class="dica-fim" data-action="endHand" data-n="${x.k}" aria-pressed="${S.endHand === x.k}">${body}</button>` : `<div class="dica-fim">${body}</div>`}</li>`;
    }).join('')}</ul>`;
  }
  const endBoard = (st, hand = null) => board(st, {
    only: hand, found: st.target, spot: st.result.why === 'engano' ? st.result.hex : null,
    wrong: st.result.wrong.filter((w) => hand === null || w.hand === hand).map((w) => w.i),
  });

  function endView(st) {
    const { title, lead } = verdict(st);
    const wrong = st.result.wrong.length;
    return `
      <section class="stage final">
        <h2>${title}</h2>
        <p class="lead">${lead}</p>
        <div class="mapa-fim">${endBoard(st, S.endHand)}</div>
        ${wrong ? `<p class="nota">${plural(wrong, 'marca', 'marcas')} em laranja no mapa não ${wrong === 1 ? 'batia' : 'batiam'} com a dica de quem marcou.</p>` : ''}
        <p class="section-title">As dicas de todo mundo</p>
        ${clueList(st)}
        <p class="nota">Toque numa dica para ver só as marcas dela.</p>
        ${Object.keys(st.wins).length ? `<p class="section-title">Placar da sala</p>${peopleList({ ...st, players: [...st.players].sort((a, b) => (st.wins[b.id] || 0) - (st.wins[a.id] || 0)) })}` : ''}
        <div class="bloco">${trocaBtn('btn btn-line cheio')}</div>
      </section>
      <footer class="dock">${startButton(st, 'Jogar de novo')}${isHost(st) ? '<button class="link" data-action="lobby">Mudar as opções</button>' : ''}</footer>`;
  }

  function gameView(st) {
    if (st.phase === 'lobby') return lobbyView(st);
    if (st.phase === 'end') return endView(st);
    return matchView(st);
  }

  // ---------------------------------------------------------------- a tela do meio da mesa

  /*
   * Todo mundo olha para ela, de longe e de todos os lados, e ninguém é dono dela: só mostra o que a mesa inteira pode
   * ver. Em pé (TV, computador), o mapa fica de um lado e o texto do outro. Deitada na mesa, o texto vai para as duas
   * pontas, cada uma virada para quem está sentado ali. Tocar num lugar mostra dois botões, perguntar e procurar: nada
   * vai para a partida só com o toque, porque muita mão encosta nela. Marcar é sempre no celular de cada um.
   */
  const menu = () => `
    <details class="tm-menu"><summary aria-label="Opções desta tela">⋯</summary>
      <div><button class="btn btn-line fino" data-action="flat">${S.flat ? 'Pôr em pé' : 'Pôr deitada'}</button>
      ${document.fullscreenEnabled ? '<button class="btn btn-line fino" data-action="tableFull">Tela cheia</button>' : ''}
      <button class="btn btn-line fino" data-action="tableOff">Desligar</button></div>
    </details>`;

  const scenery = () => `<div class="tm-cena" aria-hidden="true">${D.wind('vento-canto a')}${D.wind('vento-canto b')}${D.fireflies([[5, 11], [11, 84], [93, 16], [96, 85], [3, 51], [97, 51], [28, 3], [64, 97]])}</div>`;

  function tableLobby(st) {
    return `
      <div class="tm tm-espera">${scenery()}
        <div class="tm-convite">
          <h1 class="logo">Enigma <span>da mata</span></h1>
          ${qr(inviteUrl(st.code))}
          <p>Entrem com a câmera do celular, ou pelo código:</p>
          ${codeTiles(st.code)}
        </div>
        <div class="tm-gente">
          <h2>${st.players.length ? plural(st.players.length, 'pessoa', 'pessoas') : 'Ninguém entrou ainda'}</h2>
          ${peopleList(st)}
          <p>${st.players.length ? `${h(st.people[st.hostId])} começa a partida pelo celular.` : 'Quem entrar primeiro organiza a sala.'}</p>
          <p class="mode-line"><b>${ASSIST[st.assist].name}, nível ${LEVEL[st.level].name.toLowerCase()}.</b>${st.mode === 'cada' ? ' O mapa também aparece nos celulares.' : ''}</p>
        </div>
        ${menu()}
      </div>`;
  }

  const legend = (st) => `<ul class="tm-roda">${st.order.map((id) => `<li class="${st.gone[id] ? 'fora' : ''}">${handsOf(st, id).map((x) => tokenOf(x)).join('')}<span>${h(st.people[id])}</span></li>`).join('')}</ul>`;

  /** O texto da tela da mesa: o momento da partida, ou o lugar que acabaram de tocar nela. */
  function tableText(st) {
    if (S.sel === null) return { ...story(st, true), buttons: '' };
    const close = '<button class="btn btn-line fino" data-action="unselect" aria-label="Fechar">✕</button>';
    if (S.who) return { title: 'Quem procura?', lead: '', buttons: `${st.order.filter((id) => !st.gone[id]).map((id) => `<button class="btn btn-go fino" data-action="tableSearch" data-player="${h(id)}">${h(st.people[id])}</button>`).join('')}${close}` };
    const out = isOut(st, S.sel);
    return { title: place(st, S.sel), lead: out ? 'Esse lugar já foi descartado.' : '', buttons: `${out ? '' : '<button class="btn btn-go fino" data-action="tableAsk">Perguntar</button><button class="btn btn-go fino" data-action="tableWho">Procurar</button>'}${close}` };
  }

  function tableMatch(st) {
    const { title, lead, buttons } = tableText(st);
    const f = st.fixes.at(-1);
    const fresh = f && f.at === st.at ? f : null; // some quando apontarem o próximo lugar
    const map = `<div class="tm-mapa">${board(st, { pick: st.phase === 'play', sel: S.sel, spot: st.spot && st.spot.hex, fixed: fresh ? [fresh.hex] : [] })}</div>`;
    const more = S.sel !== null ? '' : [ // com botões na tela, só eles
      fresh ? `${h(st.people[fresh.who])} corrigiu: ${fixText(st, fresh)}` : '',
      st.missing.length ? `${h(st.people[st.missing[0]])} está sem sinal. Dá para abrir a dica pelo celular.` : '',
      st.hint ? h(F.hint(st.hint)) : '',
      ...st.hands.filter((x) => x.open).map((x) => `Dica de ${h(st.people[x.who])}: ${h(F.clue(x.clue))}`),
    ].filter(Boolean).map((t) => `<p class="tm-mais">${t}</p>`).join('');
    const text = `<div class="tm-texto"><h2>${title}</h2>${lead ? `<p>${lead}</p>` : ''}</div>${buttons ? `<div class="tm-acao">${buttons}</div>` : ''}`;
    if (S.flat) {
      const strip = (cls) => `<aside class="tm-faixa ${cls}"><div class="tm-dentro">${text}${more}</div></aside>`;
      return `<div class="tm deitada">${scenery()}${strip('a')}${map}${strip('b')}${D.saci('tm-saci')}${menu()}</div>`;
    }
    return `
      <div class="tm parede">${scenery()}${map}
        <aside class="tm-lado">${text}${more}${legend(st)}
          <p class="tm-sala">Sala <b>${h(st.code)}</b></p>${D.saci('tm-saci')}</aside>${menu()}
      </div>`;
  }

  function tableEnd(st) {
    const { title, lead } = verdict(st);
    return `
      <div class="tm parede fim">${scenery()}<div class="tm-mapa">${endBoard(st)}</div>
        <aside class="tm-lado"><div class="tm-texto"><h2>${title}</h2><p>${lead}</p></div>${clueList(st, 'div')}
          ${st.result.wrong.length ? '<p class="tm-mais">Em laranja, as marcas que não batiam com a dica.</p>' : ''}</aside>${menu()}
      </div>`;
  }

  function tableView(st) {
    if (st.wentTo && st.wentTo.game) {
      return `<div class="tm tm-espera">${scenery()}<div class="tm-convite"><h1 class="logo">Enigma <span>da mata</span></h1><h2>A mesa foi para outro jogo</h2><p>Quando voltarem, abram uma sala nova por aqui.</p>
        <button class="btn btn-go" data-action="tableNew">Abrir uma sala nova</button></div>${menu()}</div>`;
    }
    if (st.phase === 'lobby') return tableLobby(st);
    if (st.phase === 'end') return tableEnd(st);
    return tableMatch(st);
  }

  // ---------------------------------------------------------------- redesenho

  /** Chegou uma novidade: some o que era do momento de antes. */
  function before(st) {
    if (S.game !== st.games || !isLive(st)) {
      const { endHand, hintSeen } = S;
      const same = S.game === st.games;
      Object.assign(S, own(), { game: st.games, at: st.at, fixSeen: st.fixed }, same && { endHand, hintSeen });
    }
    if (!isLive(st)) return;
    if (S.at !== st.at) { // apontaram outro lugar: os botões mudam embaixo do dedo
      Object.assign(S, { at: st.at, yes: null, hand: null, peek: null, wide: false, ...(S.table && { sel: null, who: false }) });
      rest();
    }
    if (S.yes !== null && !toAnswer(st).length) S.yes = null;
    if (S.fix && S.fix.hex !== null && !fixable(st).some((x) => x.k === S.fix.hand && hasMark(x, S.fix.hex))) S.fix = null;
  }

  function after(st, { moved }) {
    D.plant();
    if (S.table || !isLive(st)) return;
    if (st.hint && S.hintSeen !== st.hint) {
      if (S.watching) toast(F.hint(st.hint));
      S.hintSeen = st.hint;
    }
    // o /base.js vibra quando a partida muda de fase; aqui, quando apontam outro lugar e é com esta pessoa
    const now = needsMe(st) ? `${st.phase}:${st.at}:${st.reveal}` : '';
    if (now && now !== S.rang && !moved) buzz(35);
    if (now) S.rang = now;
  }

  // ---------------------------------------------------------------- toques

  /** Mexe só neste celular e redesenha. */
  const local = (change) => { Object.assign(S, change); render(); };
  const keep = (change) => { Object.assign(S.create, change); write('opcoes', S.create); render(); };
  /** Depois de agir, o celular volta para o começo: a dica na mão ou o mapa, sem lugar escolhido. */
  const done = () => local({ sel: null, hand: null, yes: null, map: false, clueOpen: false });
  const myHand = (st, free) => (free.find((x) => x.k === S.hand) || free[0] || {}).k;

  const actions = {
    createMode: (el) => keep({ mode: el.dataset.mode }),
    createAssist: (el) => keep({ assist: el.dataset.id === 'true' }),
    createLevel: (el) => keep({ level: el.dataset.id }),
    setMode: (el) => act('setMode', { mode: el.dataset.mode }),
    setAssist: (el) => act('setAssist', { on: el.dataset.id === 'true' }),
    setLevel: (el) => act('setLevel', { level: el.dataset.id }),

    clue: () => local({ clueOpen: !S.clueOpen, look: null }),
    wide: () => local({ wide: !S.wide }),
    look: (el) => local({ look: S.look === el.dataset.player ? null : el.dataset.player, cell: null, lookHand: 0 }),
    help: () => local({ look: S.look === 'ajuda' ? null : 'ajuda', cell: null }),
    guide(el) {
      local({ guide: el.dataset.id });
      document.querySelector('#app .palco').scrollTop = 0; // cada parte começa do alto
    },
    close: () => local({ look: null, cell: null }),
    face: (el) => local({ face: el.dataset.id, cell: null }),
    lookHand: (el) => local({ lookHand: Number(el.dataset.n), cell: null }),
    inverse: () => local({ inverse: !S.inverse, cell: null }),
    cell: (el) => local({ cell: S.cell === el.dataset.id ? null : el.dataset.id }),
    note(el, st) {
      const hands = handsOf(st, S.look);
      const x = hands[Math.min(S.lookHand, hands.length - 1)];
      const clue = el.dataset.id;
      writeNote(st, x.k, clue, { undefined: 'x', x: 'v' }[notes(st, x.k)[clue]]);
      local({ cell: clue });
    },
    here: () => local({ here: !S.here, map: false, sel: null }),
    howScreen(el, st) {
      ask(`No tablet ou na TV, abra o jogo, toque em “Usar este aparelho como tela da mesa” e digite ${st.code}. Ou veja o mapa neste celular mesmo.`, 'Ver neste celular', { anyPhase: true }).then((yes) => { if (yes) local({ here: true }); });
    },

    mapOn: () => local({ map: true, sel: null, clueOpen: false }),
    mapOff: () => local({ map: false, sel: null }),
    hex(el, st) {
      const i = Number(el.dataset.i);
      if (S.fix) return fixHex(st, i);
      return local({ sel: S.sel === i ? null : i, who: false, clueOpen: false });
    },
    hand: (el) => local({ hand: Number(el.dataset.n) }),
    point(el, st) {
      if (act('point', { hex: S.sel, kind: el.dataset.id, at: st.at })) done();
    },
    unpoint(el, st) { act('unpoint', { at: st.at }); },
    put(el, st) {
      const i = S.sel;
      const free = mine(st).filter((x) => !hasMark(x, i));
      if (act('mark', { hex: i, hand: myHand(st, free), yes: el.dataset.id === 'sim' })) {
        // no começo, o mapa fica aberto até a pessoa pôr as duas
        if (S.state.phase === 'begin' && S.state.owes[S.state.me]) local({ sel: null, hand: null });
        else done();
      }
    },
    say: (el) => local({ yes: el.dataset.id === 'sim' }),
    unsay: () => local({ yes: null }),
    answer(el, st) {
      const hands = toAnswer(st).map((k) => st.hands[k]);
      if (act('mark', { hex: st.spot.hex, hand: myHand(st, hands), yes: S.yes })) local({ yes: null, hand: null, clueOpen: false });
    },
    pass: (el, st) => local({ pass: st.at, yes: null }),
    unpass: () => local({ pass: -1 }),
    reveal: () => act('reveal'),
    async undo(el, st) {
      const { i, hand } = st.last;
      if (await ask(`Tirar a sua última marca (${place(st, i)})? Todo mundo fica sabendo.`, 'Tirar')) act('fix', { hex: i, hand, to: null });
    },

    fixOn: (el, st) => local({ fix: { hand: fixable(st)[0].k, hex: null, to: null }, look: null, sel: null, clueOpen: false }),
    fixHere(el, st) {
      const x = mine(st).find((y) => hasMark(y, S.sel));
      local({ fix: { hand: x.k, hex: S.sel, to: st.phase === 'begin' ? 'tira' : null }, clueOpen: false });
    },
    fixHand: (el) => local({ fix: { ...S.fix, hand: Number(el.dataset.n) } }),
    fixTo: (el) => local({ fix: { ...S.fix, to: el.dataset.id } }),
    fixOff: () => local({ fix: null }),
    fix(el, st) {
      const { hand, hex, to } = S.fix;
      const was = st.hands[hand].yes.includes(hex);
      if (act('fix', { hand, hex, to: to === 'tira' ? null : !was })) { S.fix = null; done(); }
    },
    fixPeek: (el) => local({ peek: Number(el.dataset.n), look: null }),
    fixOk: (el, st) => local({ peek: null, fixSeen: st.fixed }),

    async hint() {
      if (await ask('Todo mundo topa pedir ajuda? O jogo conta uma coisa que não está em nenhuma dica. Só dá para pedir uma vez por partida.', 'Pedir ajuda')) act('hint');
    },
    async open(el, st) {
      const id = el.dataset.player;
      if (await ask(`Abrir a dica de ${st.people[id]}? Todo mundo vai ver, e vocês marcam por essa pessoa até ela voltar.`, 'Abrir a dica')) act('open', { player: id });
    },
    endNow: endMatch,
    endHand: (el) => local({ endHand: S.endHand === Number(el.dataset.n) ? null : Number(el.dataset.n) }),

    // só na tela da mesa
    flat() { write('tela', !S.flat); local({ flat: !S.flat }); },
    unselect: () => local({ sel: null, who: false }),
    tableWho: () => local({ who: true }),
    tableSearch(el, st) { actFor(el.dataset.player, 'point', { hex: S.sel, kind: 'search', at: st.at, table: true }); },
    tableAsk(el, st) { actFor(st.order.find((id) => !st.gone[id]), 'point', { hex: S.sel, kind: 'ask', at: st.at, table: true }); },
  };

  function fixHex(st, i) {
    const x = fixable(st).find((y) => y.k === S.fix.hand) || fixable(st)[0];
    if (!hasMark(x, i)) return toast('Toque numa marca sua.');
    return local({ fix: { hand: x.k, hex: i, to: st.phase === 'begin' ? 'tira' : null } });
  }

  // Ninguém escolheu nada: o lugar tocado na tela da mesa se solta sozinho, porque muita mão encosta nela.
  let release = null;
  document.addEventListener('click', () => {
    clearTimeout(release);
    if (S.table) release = setTimeout(() => { if (S.sel !== null) local({ sel: null, who: false }); }, 20000);
  });

  // No teclado, as setas andam pelo mapa e o Enter escolhe.
  document.addEventListener('keydown', (e) => {
    const el = e.target.closest && e.target.closest('.lugar');
    if (!el) return;
    const i = Number(el.dataset.i);
    const col = M.colOf(i);
    const to = { ArrowUp: i - M.COLS, ArrowDown: i + M.COLS, ArrowLeft: col ? i - 1 : -1, ArrowRight: col < M.COLS - 1 ? i + 1 : -1 }[e.key];
    if (e.key === 'Enter' || e.key === ' ') el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    else if (to === undefined) return;
    else if (to >= 0 && to < M.SIZE) document.querySelector(`#app .lugar[data-i="${to}"]`).focus();
    e.preventDefault();
  });

  // As peças dos desenhos e a mata do fundo entram uma vez só na página.
  document.body.insertAdjacentHTML('afterbegin', D.defs());
  document.documentElement.style.setProperty('--copas', `url("data:image/svg+xml,${encodeURIComponent(D.canopy())}")`);

  start();
})();
