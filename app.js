// Enigma da mata — interface. Desenha o que cada celular pode ver, e a tela do meio da mesa.
// A sala, os toques, o redesenho e as telas iguais em todos os jogos vêm da Igoteca (/base.js).
(() => {
  'use strict';

  const M = Mapa;
  const D = Desenho;
  const F = Falas;
  const R = Enigma;
  const KEY = 'enigma-da-mata:';

  /** O que é só deste celular, enquanto a sala está aberta. */
  const own = () => ({
    game: 0, // partida que está na tela
    clueOpen: false, // a minha dica está à vista
    look: null, // ficha aberta: o id de uma pessoa, ou 'ajuda'
    lookHand: 0, // com duas dicas por pessoa, qual delas
    face: null, // na ficha: 'mapa' ou 'folha'
    inverse: false, // na folha do avançado, as dicas ao contrário
    cell: null, // dica tocada na folha, para ler por extenso
    sel: null, // lugar que toquei
    to: null, // para quem vou perguntar, ou 'saci'
    yes: null, // resposta escolhida, antes de confirmar
    hand: null, // com qual das minhas marcas
    fix: null, // correção em andamento: { hand, hex, to }
    here: false, // mapa inteiro neste celular, com o jogo na tela da mesa
    acted: false, // no momento de antes, a partida esperava por mim
    pointSeen: '',
    hintSeen: null,
    endHand: null, // no fim, só as marcas desta dica
  });

  const { S, h, plural, list, ask, toast, act, actFor, render, isHost, isLive, trocaBtn, resumeBox, homeForm, endMatch, inviteUrl, tableUrl, tableButton, qr, start } = Base.game({
    game: R.definition(),
    title: NOMES.jogo,
    live: R.LIVE,
    view: (cur, online) => R.viewFor(cur.state, cur.me, cur.roster, online),
    own,
    options: () => ({ ...S.create }),
    end: { ask: 'Encerrar a partida agora? Todo mundo vê onde o Saci estava, e ninguém ganha.' },
    leave: (st) => (isLive(st) && st.playing ? 'A sua dica se abre para a mesa, e a partida continua sem você.' : ''),
    note: (id) => (S.onScreen.wins[id] ? plural(S.onScreen.wins[id], 'vitória', 'vitórias') : ''),
    key: (st) => `${isLive(st) ? 'partida' : st.phase}:${st.games}`,
    home: homeView,
    screen: gameView,
    table: tableView,
    notice: noticeView,
    needsMe: (st) => st.acting || st.proxy,
    before,
    after,
    anytime: ['clue', 'look', 'close', 'face', 'inverse', 'cell', 'note', 'lookHand', 'here', 'help', 'flat', 'endHand', 'howScreen'],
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

  const nameOf = (st, id) => (id === st.me ? 'Você' : h(st.people[id] || 'Alguém'));
  const handsOf = (st, id) => st.hands.filter((x) => x.who === id);
  const mine = (st) => handsOf(st, st.me);
  const others = (st) => {
    const k = st.order.indexOf(st.me);
    return k < 0 ? st.order : [...st.order.slice(k + 1), ...st.order.slice(0, k)];
  };
  const isOut = (st, i) => st.cubes[i] !== undefined;
  const silentAt = (st, i, id) => handsOf(st, id).filter((x) => !x.yes.includes(i) && !x.no.includes(i));
  const canAsk = (st, id) => id !== st.me && !st.gone[id] && !handsOf(st, id).some((x) => x.open);
  const PICK = ['place', 'turn', 'extra', 'pay'];
  const picking = (st) => st.acting && PICK.includes(st.phase);
  const answering = (st) => st.phase === 'answer' && (st.acting || st.proxy);
  /** O mapa inteiro mora neste celular? */
  const wholeMap = (st) => st.mode === 'cada' || S.here || !st.playing;

  const NO = '“não pode”';
  const YES = '“pode ser”';
  const tokenOf = (x, yes = true, cls = 'ficha') => D.token(x.k, yes, x.label, cls);
  const place = (st, i) => F.place(st.map, i);
  /** O lugar e o que já disseram dele, para quem ouve a tela. */
  const spoken = (st) => (i) => h([
    place(st, i),
    isOut(st, i) ? `não pode, disse ${st.people[st.hands[st.cubes[i]].who]}` : '',
    (st.discs[i] || []).length ? `pode ser, disse ${list(st.discs[i].map((k) => st.people[st.hands[k].who]))}` : '',
  ].filter(Boolean).join('. '));

  const board = (st, o = {}) => D.board(st.map, {
    cubes: st.cubes, discs: st.discs, labels: st.hands.map((x) => h(x.label)), name: o.pick ? spoken(st) : null, label: 'Mapa da mata', ...o,
  });

  // ---------------------------------------------------------------- o que está acontecendo, em palavras

  /** O último lance, em uma frase. */
  function newsOf(st) {
    const n = st.news;
    if (!n) return '';
    const who = nameOf(st, n.who);
    const you = n.who === st.me;
    const spot = place(st, n.hex);
    switch (n.how) {
      case 'yes': return `${who} disse que pode ser: ${spot}.`;
      case 'no': return `${who} disse que não pode: ${spot}.`;
      case 'place': return `${who} ${you ? 'marcou' : 'marcou'} um ${NO}: ${spot}.`;
      case 'extra': return `${who} marcou mais um ${YES}: ${spot}.`;
      case 'fix': return `${who} corrigiu uma marca: ${spot}.`;
      default: return '';
    }
  }

  /** O título e a frase da tela, para quem está esperando e para a tela da mesa. */
  function watching(st) {
    const turn = nameOf(st, st.turn);
    if (st.phase === 'place') return { title: `Vez de ${turn}`, lead: `Cada pessoa marca ${plural(R.ROUNDS, 'lugar', 'lugares')} em que o Saci não pode estar.` };
    if (st.phase === 'turn') return { title: st.turn === st.me ? 'Sua vez' : `Vez de ${turn}`, lead: newsOf(st) };
    if (st.phase === 'extra') return { title: `${turn} procura o Saci`, lead: `Antes, marca mais um ${YES} em outro lugar.` };
    const { by, kind, hex, queue } = st.pawn;
    if (st.phase === 'answer') {
      const who = st.people[queue[0]];
      const you = by === st.me;
      const to = queue[0] === st.me ? 'você' : h(who);
      return kind === 'ask'
        ? { title: `${you ? 'Você perguntou' : `${nameOf(st, by)} pergunta`} para ${to}`, lead: `Pode ser aqui? ${place(st, hex)}.` }
        : { title: you ? 'Você procura o Saci' : `${nameOf(st, by)} procura o Saci`, lead: `${place(st, hex)}. ${queue[0] === st.me ? 'Você responde' : `${h(who)} responde`} agora.` };
    }
    return { title: `${turn} vai marcar um ${NO}`, lead: `${nameOf(st, st.news.who)} disse que não pode: ${place(st, hex)}.` };
  }

  /** O mesmo, para quem tem de fazer algo agora. */
  function doing(st) {
    if (answering(st)) {
      const { by, kind, hex, queue } = st.pawn;
      if (st.proxy) {
        const [x] = silentAt(st, hex, queue[0]);
        return { title: `${h(st.people[queue[0]])} não está. Marquem juntos`, lead: h(F.clue(x.clue)) };
      }
      return { title: 'Pode ser aqui?', lead: `${place(st, hex)}. ${nameOf(st, by)} ${kind === 'ask' ? 'perguntou para você' : 'está procurando o Saci'}.` };
    }
    if (S.sel !== null) {
      const there = [isOut(st, S.sel) ? 'Já saiu.' : '', (st.discs[S.sel] || []).length ? `Já ${st.discs[S.sel].length === 1 ? 'disse' : 'disseram'} que pode: ${h(list([...new Set(st.discs[S.sel].map((k) => (st.hands[k].who === st.me ? 'você' : st.people[st.hands[k].who])))]))}.` : ''].filter(Boolean).join(' ');
      return { title: place(st, S.sel), lead: there || { turn: 'Pergunte para alguém, ou procure o Saci aqui.', place: 'A sua dica diz que não pode ser aqui?', pay: 'A sua dica diz que não pode ser aqui?', extra: 'A sua dica deixa ser aqui?' }[st.phase] };
    }
    const where = wholeMap(st) ? '' : ', aqui ou na tela da mesa';
    if (st.phase === 'turn') return { title: 'Sua vez', lead: `Toque num lugar${where}. Depois, pergunte ou procure o Saci.` };
    if (st.phase === 'extra') return { title: `Marque mais um ${YES}`, lead: 'Você já tem marca onde quer procurar. Escolha outro lugar que a sua dica deixa.' };
    if (st.phase === 'pay') return { title: `Agora marque um ${NO}`, lead: `${nameOf(st, st.news.who)} disse que não pode. Mostre também um lugar que a sua dica não deixa.` };
    return { title: `Marque um ${NO}`, lead: `Toque num lugar que a sua dica não deixa${where}.` };
  }

  // ---------------------------------------------------------------- as pessoas, no alto

  function chips(st) {
    const person = (id) => {
      const on = S.look === id;
      const state = st.actor === id ? 'na vez' : st.gone[id] === 'left' ? 'saiu' : st.gone[id] ? 'ausente' : '';
      return `<button class="chip${st.actor === id ? ' vez' : ''}${st.gone[id] ? ' fora' : ''}" data-action="look" data-player="${h(id)}" aria-expanded="${on}" aria-label="${h(st.people[id])}${state ? `, ${state}` : ''}. Ver o que já disse">
        <span class="fichas">${handsOf(st, id).map((x) => tokenOf(x)).join('')}</span><span class="nome">${h(st.people[id])}</span></button>`;
    };
    const me = st.playing ? `<button class="chip minha${st.actor === st.me ? ' vez' : ''}" data-action="clue" aria-pressed="${S.clueOpen}">
        <span class="fichas">${mine(st).map((x) => tokenOf(x)).join('')}</span><span class="nome">${S.clueOpen ? 'Esconder' : mine(st).length > 1 ? 'Minhas dicas' : 'Minha dica'}</span></button>` : '';
    return `<nav class="roda" aria-label="Pessoas">${me}${others(st).map(person).join('')}
      <button class="chip ajuda" data-action="help" aria-expanded="${S.look === 'ajuda'}" aria-label="Ajuda: marcas e dicas do jogo"><span class="sinal">?</span><span class="nome">Ajuda</span></button></nav>`;
  }

  const speech = ({ title, lead, art = '' }) => `<div class="fala${art ? ' com-arte' : ''}">${art}<div><h2>${title}</h2>${lead ? `<p class="lead">${lead}</p>` : ''}</div></div>`;

  /** Uma tela da partida: quem está na mesa, o que se lê, a peça e os botões. */
  const play = (st, { text, piece, buttons, cls = '' }) => `
    <section class="painel">${chips(st)}${speech(text)}</section>
    <section class="palco ${cls}">${piece}</section>
    <footer class="dock">${buttons}</footer>`;

  /** A minha dica por extenso, no lugar da frase da vez. */
  function clueSpeech(st) {
    const list = mine(st);
    if (list.length > 1) return { title: list.map((x) => `<span class="linha">${tokenOf(x)} ${h(F.clue(x.clue))}</span>`).join(''), lead: '' };
    const [{ clue }] = list;
    return { title: h(F.clue(clue)), lead: h(F.detail(clue)), art: D.clueIcon(clue, 'dica-icone') };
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

  /** O que se sabe de uma pessoa: as marcas dela no mapa e as dicas que ainda podem ser a dela. */
  function personView(st) {
    const id = S.look;
    const hands = handsOf(st, id);
    const x = hands[Math.min(S.lookHand, hands.length - 1)];
    const name = h(st.people[id]);
    const face = S.face || (st.assist ? 'folha' : 'mapa');
    const said = x.yes.length + x.no.length ? `Marcou ${[x.yes.length ? `${x.yes.length} ${YES}` : '', x.no.length ? `${x.no.length} ${NO}` : ''].filter(Boolean).join(' e ')}` : 'Ainda não marcou nada';
    const cellText = S.cell && face === 'folha' ? F.clue(S.cell) : '';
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
      const n = can.size;
      text = {
        title: n === 1 ? `Só uma dica combina com ${name}` : n ? `${n} dicas ainda podem ser de ${name}` : `Nenhuma dica combina com as marcas de ${name}`,
        lead: cellText ? h(cellText) : `${said}. Toque numa dica para ler.`,
      };
      piece = sheet(st, (clue) => (can.has(clue) ? 'ok' : 'out'), 'cell');
    } else {
      const mark = notes(st, x.k);
      text = { title: `Suas anotações sobre ${name}`, lead: cellText ? h(cellText) : 'Toque numa dica para riscar, tocar de novo para marcar. Só você vê.' };
      piece = sheet(st, (clue) => mark[clue] || '', 'note');
    }
    const tab = (k, label) => `<button class="aba-ficha" role="radio" aria-checked="${face === k}" data-action="face" data-id="${k}">${label}</button>`;
    return play(st, {
      text,
      piece,
      cls: face === 'mapa' || x.clue ? 'com-mapa' : 'com-folha',
      buttons: `
        ${hands.length > 1 ? `<div class="escolha" role="radiogroup" aria-label="Qual das dicas">${hands.map((y, k) => `<button class="opcao lado" role="radio" aria-checked="${y === x}" data-action="lookHand" data-n="${k}">${tokenOf(y)}<span>${k + 1}ª dica</span></button>`).join('')}</div>` : ''}
        <div class="linha-dock">
          ${x.clue ? '' : `<div class="abas" role="radiogroup" aria-label="O que ver">${tab('mapa', 'No mapa')}${tab('folha', st.assist ? 'Dicas' : 'Anotar')}</div>`}
          ${face === 'folha' && !x.clue ? inverseSwitch(st) : ''}
          ${closeBtn(st)}
        </div>`,
    });
  }

  const closeBtn = (st) => `<button class="btn ${st.acting ? 'btn-go' : 'btn-line'} fino" data-action="close">${st.acting ? 'É a sua vez' : 'Fechar'}</button>`;

  function helpView(st) {
    const out = (clue) => (st.hint && M.about(clue, st.hint) ? 'out' : '');
    const [x] = st.hands;
    const lead = S.cell ? h(F.clue(S.cell)) : st.hint ? h(F.hint(st.hint)) : 'A dica de cada pessoa é uma destas. Toque para ler.';
    return play(st, {
      text: { title: `<span class="legenda">${D.token(x.k, false, '')} não pode <i></i> ${D.token(x.k, true, '')} pode ser</span>`, lead },
      piece: sheet(st, out, 'cell'),
      cls: 'com-folha',
      buttons: `
        <div class="linha-dock">
          ${st.playing && !st.hint ? '<button class="btn btn-line fino" data-action="hint">Pedir ajuda</button>' : ''}
          ${inverseSwitch(st)}
          ${closeBtn(st)}
        </div>
        ${hasMarks(st) ? '<button class="link" data-action="fixOn">Corrigir uma marca minha</button>' : ''}`,
    });
  }

  // ---------------------------------------------------------------- a vez

  const hasMarks = (st) => isLive(st) && mine(st).some((x) => x.yes.length + x.no.length);
  const lens = (st, i) => `<div class="lupa-caixa" aria-hidden="true">${i === null || i === undefined ? D.whirl('lupa-vazia') : D.closeUp(st.map, i, { cubes: wholeMap(st) ? st.cubes : {}, discs: wholeMap(st) ? st.discs : {}, labels: st.hands.map((x) => h(x.label)), sel: i })}</div>`;

  /** Quem joga com duas dicas escolhe com qual marca. */
  function handPicker(st, hands, yes) {
    if (hands.length < 2) return '';
    return `<div class="escolha" role="radiogroup" aria-label="Qual das suas marcas">${hands.map((x) => `
      <button class="opcao lado" role="radio" aria-checked="${S.hand === x.k}" data-action="hand" data-n="${x.k}">${tokenOf(x, yes)}${D.clueIcon(x.clue, 'mini')}</button>`).join('')}</div>`;
  }

  /** Os botões de quem escolhe um lugar. */
  function pickButtons(st) {
    const free = S.sel !== null && !isOut(st, S.sel);
    if (st.phase === 'turn') {
      const target = (id) => {
        const off = !canAsk(st, id) || (S.sel !== null && !silentAt(st, S.sel, id).length);
        return `<button class="opcao" role="radio" aria-checked="${S.to === id && !off}" data-action="to" data-player="${h(id)}" ${off ? 'disabled' : ''}><span class="fichas">${handsOf(st, id).map((x) => tokenOf(x)).join('')}</span><span>${h(st.people[id])}</span></button>`;
      };
      const to = S.to && S.to !== 'saci' && (!canAsk(st, S.to) || (S.sel !== null && !silentAt(st, S.sel, S.to).length)) ? null : S.to;
      const label = !free ? 'Escolha um lugar no mapa' : !to ? 'Perguntar ou procurar?' : to === 'saci' ? 'Procurar o Saci aqui' : `Perguntar para ${h(st.people[to])}`;
      return `
        <div class="vez-dock">${lens(st, S.sel)}
          <div class="vez-botoes">
            <div class="escolha" role="radiogroup" aria-label="O que fazer">${others(st).filter((id) => st.gone[id] !== 'left').map(target).join('')}
              <button class="opcao saci" role="radio" aria-checked="${S.to === 'saci'}" data-action="to" data-player="saci">${D.cap('ficha')}<span>Procurar</span></button></div>
            <button class="btn btn-go" data-action="go" ${free && to ? '' : 'disabled'}>${label}</button>
          </div>
        </div>`;
    }
    const extra = st.phase === 'extra';
    const hands = extra ? st.hands.filter((x) => x.k === st.extra[0]) : mine(st);
    const picker = handPicker(st, hands, extra);
    const hand = hands.length > 1 ? S.hand : hands[0].k;
    const ready = free && hand !== null;
    const label = !free ? 'Escolha um lugar no mapa' : hand === null ? 'Com qual das suas dicas?' : extra ? `Marcar ${YES} aqui` : `Marcar ${NO} aqui`;
    return `
      <div class="vez-dock">${lens(st, S.sel)}
        <div class="vez-botoes">
          ${picker || `<p class="nota-dock">${tokenOf(hands[0], extra)} ${extra ? 'Redonda: pode ser.' : 'Quadrada: não pode.'}</p>`}
          ${st.nowhere
            ? '<button class="btn btn-go" data-action="nowhere">Não tem onde marcar: passar</button>'
            : `<button class="btn btn-go" data-action="put" ${ready ? '' : 'disabled'}>${label}</button>`}
        </div>
      </div>`;
  }

  function answerButtons(st) {
    const who = st.pawn.queue[0];
    const open = silentAt(st, st.pawn.hex, who);
    const no = (x) => `<button class="resposta nao" role="radio" aria-checked="${S.yes === false && S.hand === x.k}" data-action="say" data-id="nao" data-n="${x.k}">${tokenOf(x, false)}<span>Não pode${open.length > 1 ? `<small>${h(x.label)}</small>` : ''}</span></button>`;
    return `
      <div class="respostas" role="radiogroup" aria-label="A sua resposta">
        ${open.map(no).join('')}
        <button class="resposta sim" role="radio" aria-checked="${S.yes === true}" data-action="say" data-id="sim"><span class="fichas">${open.map((x) => tokenOf(x)).join('')}</span><span>Pode ser</span></button>
      </div>
      <button class="btn btn-go" data-action="answer" ${S.yes === null ? 'disabled' : ''}>${S.yes === null ? 'Responda para a mesa e marque' : S.yes ? `Confirmar: pode ser` : `Confirmar: não pode`}</button>`;
  }

  const mapSwitch = (st) => (st.mode === 'tela' && st.playing ? `<button class="link" data-action="here">${S.here ? 'Fechar o mapa' : 'Ver o mapa neste celular'}</button>` : '');

  function waitButtons(st) {
    const links = [
      st.phase === 'answer' && st.pawn.kind === 'ask' && st.pawn.by === st.me ? '<button class="link" data-action="takeBack">Perguntar outra coisa</button>' : '',
      mapSwitch(st),
      hasMarks(st) && st.phase !== 'answer' ? '<button class="link" data-action="fixOn">Marquei errado</button>' : '',
    ].filter(Boolean);
    return `<div class="linha-dock links">${links.join('') || '<span class="nota-dock">Preste atenção nas respostas.</span>'}</div>`;
  }

  /** A minha dica como uma carta na mão: fechada, até eu tocar. */
  function clueCards(st) {
    return `<div class="cartas n${mine(st).length}">${mine(st).map((x) => (S.clueOpen
      ? `<button class="carta aberta" data-action="clue" aria-pressed="true" data-id="carta${x.k}">${D.clueIcon(x.clue, 'arte')}<b>${h(F.clue(x.clue))}</b><small>${h(F.detail(x.clue))}</small></button>`
      : `<button class="carta fechada" data-action="clue" aria-pressed="false" data-id="carta${x.k}">${D.whirl('arte')}<b>Minha dica</b><small>Toque para ver</small></button>`)).join('')}</div>`;
  }

  /** Corrigir: tocar na marca errada, e escolher outro lugar para a que saiu. */
  function fixView(st) {
    const hands = mine(st).filter((x) => x.yes.length + x.no.length);
    const x = hands.find((y) => y.k === S.fix.hand) || hands[0];
    const { hex, to } = S.fix;
    const was = hex !== null && x.yes.includes(hex);
    const picker = hands.length > 1 && hex === null ? `<div class="escolha" role="radiogroup" aria-label="De qual dica">${hands.map((y) => `<button class="opcao lado" role="radio" aria-checked="${y === x}" data-action="fixHand" data-n="${y.k}">${tokenOf(y)}${D.clueIcon(y.clue, 'mini')}</button>`).join('')}</div>` : '';
    return play(st, {
      text: hex === null
        ? { title: 'Qual marca está errada?', lead: `Toque nela. Ela troca de ${NO} para ${YES}, ou o contrário.` }
        : { title: `Vira ${was ? NO : YES}: ${place(st, hex)}`, lead: to === null ? `Agora escolha outro lugar para um ${was ? YES : NO}.` : `${was ? YES : NO} vai para: ${place(st, to)}.` },
      piece: board(st, hex === null ? { only: x.k, pick: true } : { sel: to, pawn: hex, pick: true }),
      cls: 'com-mapa',
      buttons: `
        ${picker}
        <div class="linha-dock">
          <button class="btn btn-line fino" data-action="fixOff">Desistir</button>
          <button class="btn btn-go" data-action="fix" ${hex === null || to === null ? 'disabled' : ''}>Corrigir</button>
        </div>
        ${hex !== null && to === null ? '<button class="link" data-action="fixAlone">Não tenho outro lugar para marcar</button>' : ''}`,
    });
  }

  function matchView(st) {
    if (S.look === 'ajuda') return helpView(st);
    if (S.look && st.order.includes(S.look)) return personView(st);
    if (S.fix) return fixView(st);
    const whole = wholeMap(st);
    const [clue] = mine(st);
    const glow = S.clueOpen && mine(st).length === 1 ? M.cited(st.map, clue.clue) : null;
    const text = S.clueOpen && !(answering(st) && st.proxy) && (whole || st.acting) ? clueSpeech(st) : picking(st) || answering(st) ? doing(st) : browse(st) || watching(st);
    if (!st.playing) return play(st, { text: { title: watching(st).title, lead: 'Você chegou com a partida rolando. Entra na próxima.' }, piece: board(st, { pawn: st.pawn && st.pawn.hex }), cls: 'com-mapa', buttons: '<div class="linha-dock links"><span class="nota-dock">Acompanhe pelo mapa.</span></div>' });
    if (picking(st)) {
      return play(st, {
        text,
        piece: board(st, { pick: true, sel: S.sel, glow, ...(whole ? { last: st.last && st.last.i, pawn: st.phase === 'extra' ? st.pawn.hex : null } : { plain: st.mine }) }),
        cls: 'com-mapa',
        buttons: pickButtons(st),
      });
    }
    if (answering(st)) {
      return play(st, {
        text,
        piece: board(st, { pawn: st.pawn.hex, glow, ...(whole ? {} : { zoom: st.pawn.hex, span: [640, 560] }) }),
        cls: 'com-mapa',
        buttons: answerButtons(st),
      });
    }
    return play(st, whole
      ? { text, piece: board(st, { pick: true, sel: S.sel, glow, pawn: st.pawn && st.pawn.hex, last: st.pawn ? null : st.last && st.last.i }), cls: 'com-mapa', buttons: waitButtons(st) }
      : { text, piece: clueCards(st), cls: 'com-carta', buttons: waitButtons(st) });
  }

  /** Esperando, com o mapa no celular: tocar num lugar conta o que já disseram dele. */
  function browse(st) {
    if (S.sel === null || !wholeMap(st)) return null;
    const { title, lead } = doing({ ...st, phase: 'turn', acting: true });
    return { title, lead: lead.startsWith('Já') ? lead : 'Ninguém marcou nada aqui.' };
  }

  function noticeView(st) {
    if (!isLive(st)) return '';
    if (st.stuck) return `<div class="banner"><span>Só ${st.gone[st.me] === '' ? 'você está' : 'uma pessoa está'} na partida agora.</span>${isHost(st) ? ' <button class="link" data-action="endNow">Encerrar</button>' : ''}</div>`;
    if (st.missing && st.missing !== st.me && !st.proxy) {
      const name = h(st.people[st.missing]);
      return `<div class="banner"><span>${name} está sem sinal.</span> <button class="link" data-action="${st.phase === 'answer' ? 'open' : 'skip'}">${st.phase === 'answer' ? 'Abrir a dica' : 'Pular a vez'}</button></div>`;
    }
    if (st.mode === 'tela' && !st.hasScreen && !S.here && st.playing) return '<div class="banner"><span>A tela da mesa está desligada.</span> <button class="link" data-action="howScreen">Ligar</button></div>';
    return '';
  }

  // ---------------------------------------------------------------- começo, espera e fim

  const MODE = {
    tela: { name: 'Tela na mesa', desc: 'O mapa fica num tablet, na TV ou num celular a mais, no meio de todo mundo. No seu, só a sua dica.' },
    cada: { name: 'Cada um no seu', desc: 'O mapa inteiro aparece em todos os celulares.' },
  };
  const LEVEL = { normal: { name: 'Normal', desc: 'São 23 dicas possíveis.' }, avancado: { name: 'Avançado', desc: 'São 48 dicas: também vale o contrário de cada uma.' } };
  const ASSIST = {
    false: { name: 'Clássica', desc: 'Cada um lembra e anota do seu jeito.' },
    true: { name: 'Assistida', desc: 'Toque numa pessoa e veja quais dicas ainda podem ser a dela.' },
  };

  /** Uma escolha entre dois jeitos, com a explicação só do que está escolhido. */
  const seg = (label, options, now, action, attr) => `<div class="field"><span id="${action}">${label}</span><div class="seg" role="radiogroup" aria-labelledby="${action}">${Object.entries(options)
    .map(([k, o]) => `<button type="button" class="seg-opt" role="radio" aria-checked="${String(now) === k}" data-action="${action}" data-${attr}="${k}">${o.name}</button>`).join('')}</div><p class="explica">${options[now].desc}</p></div>`;
  const optionsForm = (o, prefix) => `
    ${seg('Onde fica o mapa', MODE, o.mode, `${prefix}Mode`, 'mode')}
    ${seg('Anotações', ASSIST, o.assist, `${prefix}Assist`, 'id')}
    ${seg('Nível', LEVEL, o.level, `${prefix}Level`, 'id')}`;

  const HERO = () => {
    const hex = (t, k) => `<g transform="translate(${k * 78} ${k % 2 ? 45 : 0})">${D.terrain(t).replace('<svg', '<svg x="-54" y="-48" width="108" height="96"')}</g>`;
    return `<svg class="hero-arte" viewBox="-60 -72 432 172" aria-hidden="true">${['R', 'M', 'T', 'B', 'S'].map(hex).join('')}<g transform="translate(156 -16)">${D.whirl().replace('<svg', '<svg x="-46" y="-64" width="92" height="128"')}</g></svg>`;
  };

  function homeView() {
    return `
      <header class="hero">
        <h1 class="logo">Enigma <span>da mata</span></h1>
        ${HERO()}
        <p class="tagline">O Saci está num lugar do mapa, e cada pessoa sabe <b>uma coisa</b> sobre qual. Pergunte, repare nas respostas e ache primeiro.</p>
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
        <li>Cada pessoa recebe uma dica secreta, como “a até 2 passos de uma oca”. Todas as dicas juntas só servem para um lugar: é lá que o Saci está.</li>
        <li>Um passo é ir de um lugar para o vizinho. O lugar de onde se conta também vale.</li>
        <li>Para começar, cada um marca dois lugares em que o Saci não pode estar, segundo a própria dica.</li>
        <li>Na sua vez, aponte um lugar e pergunte para alguém, em voz alta: “pode ser aqui?”. A pessoa olha a dica dela e marca: redonda, pode ser; quadrada, não pode.</li>
        <li>Se a resposta for “não pode”, você também marca um lugar que a sua dica não deixa. Perguntar conta algo sobre você.</li>
        <li>Achou que sabe? Em vez de perguntar, procure o Saci. Todo mundo responde em ordem. Se ninguém disser “não pode”, você achou.</li>
        <li>Lugar com uma quadrada já saiu: ninguém pergunta nem procura mais ali.</li>
        <li>Ninguém confere as marcas durante a partida. Errar é risco do jogo, e no fim as dicas se abrem.</li>
      </ol>
      <p class="nota">Com 2 pessoas, cada uma joga com duas dicas. Uma vez por partida, a mesa pode pedir uma ajuda: uma coisa que nenhuma dica diz.</p>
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

  const peopleList = (st) => `<ul class="people">${st.players.map((p) => `<li class="${p.online && !p.away ? '' : 'off'}">${h(p.name)}<span class="meta">${[
    p.id === st.me ? 'você' : '', p.id === st.hostId ? 'organiza' : '', p.away ? 'ausente' : p.online ? '' : 'sem conexão', st.wins[p.id] ? plural(st.wins[p.id], 'vitória', 'vitórias') : '',
  ].filter(Boolean).join(', ')}</span></li>`).join('')}</ul>`;

  function startButton(st, text) {
    const here = st.players.filter((p) => !p.away).length;
    const missing = Math.max(0, R.MIN_PLAYERS - here);
    if (!isHost(st)) return `<p class="espera-texto">Esperando ${h(st.people[st.hostId])} começar<span class="dots" aria-hidden="true"></span></p>`;
    return `<button class="btn btn-go" data-action="start" ${missing ? 'disabled' : ''}>${missing ? 'Falta 1 pessoa para começar' : text}</button>`;
  }

  function lobbyView(st) {
    const now = `<p class="mode-line"><b>${MODE[st.mode].name}.</b> ${MODE[st.mode].desc}</p><p class="mode-line"><b>${ASSIST[st.assist].name}.</b> ${ASSIST[st.assist].desc}</p><p class="mode-line"><b>${LEVEL[st.level].name}.</b> ${LEVEL[st.level].desc}</p>`;
    return `
      <section class="stage">
        <h2>Chame a turma</h2>
        <p class="lead">De ${R.MIN_PLAYERS} a ${R.MAX_PLAYERS} pessoas, cada uma no próprio celular. Entram pelo convite ou digitando o código.</p>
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
    if (why === 'engano') return { title: 'O Saci escapou', lead: `${nameOf(st, by)} procurou no lugar errado (${place(st, hex)}), e ninguém disse que não podia. Ele estava em outro: ${spot}.` };
    return { title: 'Partida encerrada', lead: `O Saci estava aqui: ${spot}.` };
  }

  /** A dica de cada um, e quantas marcas não batiam com ela. */
  function clueList(st, tag = 'button') {
    return `<ul class="dicas-fim">${st.hands.map((x) => {
      const wrong = st.result.wrong.filter((w) => w.hand === x.k);
      const body = `${tokenOf(x)}${D.clueIcon(x.clue)}<span class="quem"><b>${nameOf(st, x.who)}</b>${h(F.clue(x.clue))}${wrong.length ? `<em>${plural(wrong.length, 'marca não batia', 'marcas não batiam')} com a dica</em>` : ''}</span>`;
      return `<li>${tag === 'button' ? `<button class="dica-fim" data-action="endHand" data-n="${x.k}" aria-pressed="${S.endHand === x.k}">${body}</button>` : `<div class="dica-fim">${body}</div>`}</li>`;
    }).join('')}</ul>`;
  }
  const endBoard = (st, hand = null) => board(st, {
    only: hand, found: st.target, pawn: st.result.why === 'engano' ? st.result.hex : null,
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
        ${wrong ? `<p class="nota">${plural(wrong, 'marca', 'marcas')} em amarelo no mapa não ${wrong === 1 ? 'batia' : 'batiam'} com a dica de quem marcou.</p>` : ''}
        <p class="section-title">As dicas de todo mundo</p>
        ${clueList(st)}
        <p class="nota">Toque numa dica para ver só as marcas dessa pessoa.</p>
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
   * pontas, cada uma virada para quem está sentado ali. Tocar no mapa aponta o lugar, pela pessoa da vez.
   */
  const tools = () => `
    <div class="tm-botoes">
      <button class="btn btn-line fino" data-action="flat">${S.flat ? 'Pôr em pé' : 'Pôr deitada'}</button>
      ${document.fullscreenEnabled ? '<button class="btn btn-line fino" data-action="tableFull">Tela cheia</button>' : ''}
      <button class="btn btn-line fino" data-action="tableOff">Desligar</button>
    </div>`;

  function tableLobby(st) {
    return `
      <div class="tm tm-espera">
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
          ${tools()}
        </div>
      </div>`;
  }

  const legend = (st) => `<ul class="tm-roda">${st.order.map((id) => `<li class="${st.actor === id ? 'vez' : ''}${st.gone[id] ? ' fora' : ''}">${handsOf(st, id).map((x) => tokenOf(x)).join('')}<span>${h(st.people[id])}</span></li>`).join('')}</ul>`;

  function tableMatch(st) {
    const { title, lead } = watching(st);
    const map = `<div class="tm-mapa">${board(st, { pick: PICK.includes(st.phase), sel: st.point, pawn: st.pawn && st.pawn.hex, last: st.pawn ? null : st.last && st.last.i })}</div>`;
    const missing = st.missing ? `<p class="tm-aviso">${h(st.people[st.missing])} está sem sinal. Alguém pode seguir pelo celular.</p>` : '';
    const hint = st.hint ? `<p class="tm-ajuda">${h(F.hint(st.hint))}</p>` : '';
    const open = st.hands.filter((x) => x.open).map((x) => `<p class="tm-ajuda">Dica de ${h(st.people[x.who])}: ${h(F.clue(x.clue))}</p>`).join('');
    const key = `<p class="legenda">${D.token(st.hands[0].k, false, '')} não pode <i></i> ${D.token(st.hands[0].k, true, '')} pode ser</p>`;
    if (S.flat) {
      const strip = (cls, more = '') => `<aside class="tm-faixa ${cls}"><div class="tm-dentro"><div class="tm-topo"><div class="tm-texto"><h2>${title}</h2><p>${lead}</p>${missing}${hint}${open}</div>${more}</div>${legend(st)}</div></aside>`;
      return `<div class="tm deitada">${strip('a')}${map}${strip('b', tools())}</div>`;
    }
    return `
      <div class="tm parede">${map}
        <aside class="tm-lado"><div class="tm-texto"><h2>${title}</h2><p>${lead}</p></div>${missing}${legend(st)}${key}${hint}${open}
          <p class="tm-sala">Sala <b>${h(st.code)}</b></p>${tools()}</aside>
      </div>`;
  }

  function tableEnd(st) {
    const { title, lead } = verdict(st);
    return `
      <div class="tm parede fim"><div class="tm-mapa">${endBoard(st)}</div>
        <aside class="tm-lado"><div class="tm-texto"><h2>${title}</h2><p>${lead}</p></div>${clueList(st, 'div')}
          ${st.result.wrong.length ? '<p class="tm-ajuda">Em amarelo, as marcas que não batiam com a dica.</p>' : ''}${tools()}</aside>
      </div>`;
  }

  function tableView(st) {
    if (st.wentTo && st.wentTo.game) {
      return `<div class="tm tm-espera"><div class="tm-convite"><h1 class="logo">Enigma <span>da mata</span></h1><h2>A mesa foi para outro jogo</h2><p>Quando voltarem, abram uma sala nova por aqui.</p>
        <button class="btn btn-go" data-action="tableNew">Abrir uma sala nova</button>${tools()}</div></div>`;
    }
    if (st.phase === 'lobby') return tableLobby(st);
    if (st.phase === 'end') return tableEnd(st);
    return tableMatch(st);
  }

  // ---------------------------------------------------------------- redesenho

  /** A partida andou, ou chegou uma novidade: some o que era do momento de antes. */
  function before(st, moved) {
    if (S.table) return;
    if (S.game !== st.games || !isLive(st)) {
      const { endHand, hintSeen } = S;
      const same = S.game === st.games;
      Object.assign(S, own(), { game: st.games }, same && { endHand, hintSeen });
    }
    if (moved) {
      if (S.acted) Object.assign(S, { sel: null, to: null }); // a jogada foi feita. Quem só esperava guarda o lugar que estava olhando
      Object.assign(S, { yes: null, hand: null, fix: null });
    }
    S.acted = st.acting;
    if (!isLive(st)) return;
    if (S.sel !== null && isOut(st, S.sel) && picking(st)) S.sel = null;
    // apontaram na tela da mesa: o lugar chega escolhido no celular de quem está na vez
    const seen = `${st.step}:${st.point}`;
    if (st.point !== null && st.acting && seen !== S.pointSeen) S.sel = st.point;
    S.pointSeen = seen;
    // com duas pessoas, só tem uma para perguntar
    const free = others(st).filter((id) => canAsk(st, id));
    if (st.phase === 'turn' && S.to === null && free.length === 1 && st.order.length === 2) S.to = free[0];
  }

  function after(st) {
    if (S.table || !isLive(st)) return;
    if (st.hint && S.hintSeen !== st.hint) {
      if (S.watching) toast(F.hint(st.hint));
      S.hintSeen = st.hint;
    }
  }

  // ---------------------------------------------------------------- toques

  /** Mexe só neste celular e redesenha. */
  const local = (change) => { Object.assign(S, change); render(); };
  const keep = (change) => { Object.assign(S.create, change); write('opcoes', S.create); render(); };

  const actions = {
    createMode: (el) => keep({ mode: el.dataset.mode }),
    createAssist: (el) => keep({ assist: el.dataset.id === 'true' }),
    createLevel: (el) => keep({ level: el.dataset.id }),
    setMode: (el) => act('setMode', { mode: el.dataset.mode }),
    setAssist: (el) => act('setAssist', { on: el.dataset.id === 'true' }),
    setLevel: (el) => act('setLevel', { level: el.dataset.id }),

    clue: () => local({ clueOpen: !S.clueOpen, look: null }),
    look: (el) => local({ look: S.look === el.dataset.player ? null : el.dataset.player, cell: null, lookHand: 0 }),
    help: () => local({ look: S.look === 'ajuda' ? null : 'ajuda', cell: null }),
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
    here: () => local({ here: !S.here }),
    howScreen(el, st) {
      ask(`No tablet ou na TV, abra o jogo, toque em “Usar este aparelho como tela da mesa” e digite ${st.code}. Ou veja o mapa neste celular mesmo.`, 'Ver neste celular', { anyPhase: true }).then((yes) => { if (yes) local({ here: true }); });
    },

    hex(el, st) {
      const i = Number(el.dataset.i);
      if (S.table) {
        if (st.turn && !st.gone[st.turn] && !isOut(st, i)) actFor(st.turn, 'point', { hex: i });
        return;
      }
      if (S.fix) return fixHex(st, i);
      if (picking(st) && isOut(st, i)) return toast('Esse lugar já saiu.');
      local({ sel: S.sel === i ? null : i });
      if (st.acting && st.point !== null && S.sel !== null) act('point', { hex: S.sel }, { quiet: true }); // a tela da mesa acompanha
    },
    to: (el) => local({ to: el.dataset.player }),
    hand: (el) => local({ hand: Number(el.dataset.n) }),
    go() {
      if (S.to === 'saci') act('search', { hex: S.sel });
      else act('ask', { hex: S.sel, to: S.to });
    },
    put: () => act('place', { hex: S.sel, ...(S.hand !== null && { hand: S.hand }) }),
    say: (el) => local({ yes: el.dataset.id === 'sim', hand: el.dataset.id === 'sim' ? null : Number(el.dataset.n) }),
    answer: () => act('answer', S.yes ? { yes: true } : { yes: false, hand: S.hand }),

    fixOn: (el, st) => local({ fix: { hand: mine(st)[0].k, hex: null, to: null }, look: null, sel: null, clueOpen: false }),
    fixHand: (el) => local({ fix: { ...S.fix, hand: Number(el.dataset.n) } }),
    fixOff: () => local({ fix: null }),
    fix: () => sendFix(S.fix.to),
    async fixAlone() {
      if (await ask('Trocar a marca sem pôr outra? Só quando a sua dica não deixa marcar em mais nenhum lugar.', 'Trocar')) sendFix(null);
    },

    async hint() {
      if (await ask('A mesa inteira concorda em pedir ajuda? O jogo conta uma coisa que nenhuma dica diz. Só dá uma vez por partida.', 'Pedir ajuda')) act('hint');
    },
    async open(el, st) {
      if (await ask(`Abrir a dica de ${st.people[st.missing]}? Todo mundo vai ver, e vocês marcam por essa pessoa até ela voltar.`, 'Abrir a dica')) act('open');
    },
    async skip(el, st) {
      if (await ask(`Pular a vez de ${st.people[st.missing]}?`, 'Pular')) act('skip');
    },
    endNow: endMatch,
    endHand: (el) => local({ endHand: S.endHand === Number(el.dataset.n) ? null : Number(el.dataset.n) }),
    flat() { write('tela', !S.flat); local({ flat: !S.flat }); },
  };

  function fixHex(st, i) {
    const f = S.fix;
    const x = mine(st).find((y) => y.k === f.hand && (y.yes.includes(i) || y.no.includes(i)));
    if (f.hex === null) return x ? local({ fix: { ...f, hex: i } }) : toast('Toque numa marca sua.');
    if (i === f.hex) return local({ fix: { ...f, hex: null, to: null } });
    if (isOut(st, i)) return toast('Esse lugar já saiu.');
    if (x) return toast('Já tem uma marca sua aí.');
    return local({ fix: { ...f, to: i } });
  }
  function sendFix(to) {
    const { hand, hex } = S.fix || {};
    if (hex === undefined || hex === null) return;
    if (act('fix', { hand, hex, to })) local({ fix: null });
  }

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

  start();
})();
