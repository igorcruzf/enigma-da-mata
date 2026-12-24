// Enigma da mata — regras para a biblioteca de salas (vendor/salas.js).
//
// O Saci está escondido num lugar do mapa. Cada pessoa tem uma dica secreta sobre onde ele pode estar, e todas as
// dicas juntas deixam um lugar só. Alguém aponta um lugar e pergunta "pode ser aqui?", ou procura o Saci ali, e aí todo
// mundo responde. Quem responde põe uma marca: redonda, pode ser; quadrada, não pode. Lugar com quadrada está descartado.
//
// O jogo é para gente sentada na mesma mesa, e o app não faz o que a mesa faz melhor:
//   - não sabe de quem é a vez nem para quem é a pergunta. Isso se diz em voz alta;
//   - não responde por ninguém, não confere se a marca bate com a dica e não avisa. Errar é risco do jogo, e só
//     aparece no fim, quando as dicas se abrem. Quem percebe antes corrige a própria marca, e a mesa toda fica sabendo;
//   - não cobra o "não pode" de quem perguntou e ouviu "não pode". Só lembra.
// Por isso uma procura em que todos disseram que pode sempre acaba a partida, mesmo no lugar errado.
//
// Com duas pessoas, cada uma joga com duas dicas. Uma dica e as marcas dela são uma "mão" (`hands`).
//
// A partida é um log de eventos que todo celular aplica igual. As dicas ficam no estado de todos, mas cada tela só
// mostra o que a pessoa pode ver (`viewFor`). Toda ação leva `step`, que muda a cada partida. Como duas pessoas podem
// tocar ao mesmo tempo, marcar diz sempre o lugar, e apontar diz o que estava apontado antes (`at`).
(function (root) {
  'use strict';

  const M = typeof module !== 'undefined' && module.exports ? require('./mapa.js') : root.Mapa;

  const RULES = 1; // suba quando os mesmos eventos passarem a dar outro resultado
  const MIN_PLAYERS = 2;
  const MAX_PLAYERS = 5;
  const FIRST = 2; // marcas de cada pessoa antes de começar a perguntar
  /** Fases da partida: `begin`, cada um marca os seus primeiros "não pode"; `play`, o resto. */
  const LIVE = ['begin', 'play'];
  /** Onde fica o mapa: numa tela no meio da mesa, ou no celular de cada um. */
  const MODES = ['tela', 'cada'];

  class GameError extends Error {}
  const fail = (msg) => {
    throw new GameError(msg);
  };

  // ---------------------------------------------------------------- leitura do estado

  const isHere = (roster, id) => {
    const p = roster.get(id);
    return !!p && !p.left && !p.away;
  };
  const hasLeft = (roster, id) => {
    const p = roster.get(id);
    return !p || p.left;
  };
  const handsOf = (st, id) => st.hands.flatMap((x, k) => (x.who === id ? [k] : []));

  /** O que cada mão disse num lugar: { mão: true (pode ser) ou false (não pode) }. */
  const marksAt = (st, i) => st.marks[i] || {};
  const saidAt = (st, i, yes) => Object.entries(marksAt(st, i)).flatMap(([k, v]) => (v === yes ? [Number(k)] : []));
  const markOf = (st, i, k) => marksAt(st, i)[k];
  const isOut = (st, i) => saidAt(st, i, false).length > 0;
  /** As mãos que ainda não disseram nada neste lugar. */
  const silentAt = (st, i) => st.hands.flatMap((_, k) => (markOf(st, i, k) === undefined ? [k] : []));
  const countOf = (st, id, yes) => handsOf(st, id).reduce((sum, k) => sum + Object.values(st.marks).filter((m) => m[k] === yes).length, 0);

  /** Quantos dos primeiros "não pode" esta pessoa ainda põe. */
  const owes = (st, id) => (st.phase === 'begin' && st.order.includes(id) ? Math.max(0, FIRST - countOf(st, id, false)) : 0);

  /**
   * Como está o lugar apontado, pelas marcas que estão no mapa agora (por isso uma correção vale na hora):
   *   open  esperando resposta      no   alguém disse que não pode
   *   yes   numa pergunta, alguém disse que pode
   *   all   numa procura, todo mundo disse que pode: é só abrir as dicas
   */
  function spotState(st) {
    if (!st.spot) return null;
    const { hex, kind, said } = st.spot;
    if (isOut(st, hex)) return 'no';
    if (kind === 'ask') return said.length ? 'yes' : 'open';
    return silentAt(st, hex).length ? 'open' : 'all';
  }

  /** Só uma pessoa sobrou: não há para quem perguntar. */
  const isStuck = (st, roster) => LIVE.includes(st.phase) && st.order.filter((id) => isHere(roster, id)).length < 2;

  /**
   * Quem pode pôr e tirar as marcas desta mão: o dono dela. Se ele não está e a dica já está aberta para todos,
   * qualquer pessoa da partida, à vista da mesa.
   */
  const mayUse = (st, roster, k, id) => {
    const x = st.hands[k];
    return !!x && (x.who === id || (x.open && !isHere(roster, x.who) && st.order.includes(id)));
  };

  /** As marcas que não batem com a dica de quem pôs. Só se olha no fim. */
  const mistakes = (st) => Object.entries(st.marks).flatMap(([i, m]) => Object.entries(m)
    .filter(([k, yes]) => M.fits(st.map, st.hands[k].clue, Number(i)) !== yes)
    .map(([k, yes]) => ({ i: Number(i), hand: Number(k), yes })));

  // ---------------------------------------------------------------- as regras

  function definition() {
    // A partida inteira é refeita a cada evento. O sorteio do mapa é o mais demorado, e só depende do evento que o fez.
    const dealt = new Map();
    function draw(ctx, n, level) {
      const key = `${ctx.event.id}:${n}:${level}`;
      if (!dealt.has(key)) {
        if (dealt.size > 20) dealt.clear();
        dealt.set(key, JSON.stringify(M.deal(ctx, n, level)));
      }
      return JSON.parse(dealt.get(key));
    }

    /** Quem abre a partida: a próxima pessoa da roda depois de quem abriu a última. */
    function rotate(st, ctx) {
      const all = ctx.roster.list.map((p) => p.id);
      const here = ctx.roster.present().map((p) => p.id);
      if (st.opener === null) st.opener = here[ctx.randomInt(here.length)];
      else {
        const from = all.indexOf(st.opener);
        st.opener = [...all.slice(from + 1), ...all.slice(0, from + 1)].find((id) => here.includes(id));
      }
      const k = here.indexOf(st.opener);
      return [...here.slice(k), ...here.slice(0, k)];
    }

    const nothing = () => ({ marks: {}, spot: null, at: 0, last: null, fixes: [], fixed: 0, hint: null, result: null });

    function start(st, ctx) {
      const here = ctx.roster.present();
      if (here.length < MIN_PLAYERS) fail(`Precisa de pelo menos ${MIN_PLAYERS} pessoas.`);
      if (here.length > MAX_PLAYERS) fail(`Cabem até ${MAX_PLAYERS} pessoas numa partida.`);
      st.order = rotate(st, ctx);
      // por último: o que já foi sorteado antes sai da memória, e dali em diante o sorteio deste evento não é o mesmo
      const { map, clues, target } = draw(ctx, here.length === 2 ? 4 : here.length, st.level);
      Object.assign(st, nothing(), { map, target, phase: 'begin' });
      st.hands = clues.map((clue, k) => ({ who: st.order[k % st.order.length], clue, open: false }));
      st.games += 1;
      st.step += 1;
    }

    function finish(st, result) {
      st.result = { ...result, wrong: mistakes(st) };
      if (result.winner) st.wins[result.winner] = (st.wins[result.winner] || 0) + 1;
      st.phase = 'end';
      st.step += 1;
    }

    /** Todo mundo que está na mesa já pôs os primeiros "não pode"? Então dá para perguntar. */
    function maybeBegin(st, roster) {
      if (st.phase !== 'begin') return;
      const here = st.order.filter((id) => isHere(roster, id));
      if (here.length && here.every((id) => !owes(st, id))) st.phase = 'play';
    }

    function put(st, i, k, yes) {
      st.marks[i] = { ...marksAt(st, i), [k]: yes };
      st.last = { i, hand: k, yes };
    }
    function takeOff(st, i, k) {
      const { [k]: gone, ...rest } = marksAt(st, i);
      if (Object.keys(rest).length) st.marks[i] = rest;
      else delete st.marks[i];
      if (st.last && st.last.i === i && st.last.hand === k) st.last = null;
    }

    return {
      id: 'enigma-da-mata',
      version: RULES,
      maxPlayers: MAX_PLAYERS,

      setup(options) {
        const o = options || {};
        return {
          phase: 'lobby',
          step: 0,
          mode: MODES.includes(o.mode) ? o.mode : MODES[0],
          assist: o.assist === true,
          level: M.LEVELS.includes(o.level) ? o.level : M.LEVELS[0],
          games: 0,
          opener: null, // quem abre a partida; dali em diante, a roda é da mesa
          wins: {}, // pessoa -> partidas vencidas nesta sala
          order: [], // quem joga, na ordem da roda
          map: null,
          target: null, // o lugar do Saci
          hands: [], // { who, clue, open }: open = a mesa inteira vê esta dica
          ...nothing(),
          // marks   lugar -> { mão: true (pode ser) ou false (não pode) }
          // spot    { hex, kind: 'ask' | 'search', by, said, auto, paid }: o lugar apontado. `said`, as mãos que
          //         marcaram depois de apontarem; `auto`, as redondas de quem procura, postas ao apontar; `paid`, quem
          //         apontou já pôs um "não pode" em outro lugar
          // at      quantas vezes já apontaram nesta partida
          // last    a última marca: { i, hand, yes }
          // fixes   as últimas correções: { n, at, who, hex, hand, was, now }; `fixed` é quantas já houve
          // hint    a ajuda que a mesa pediu
        };
      },

      apply(st, ev, ctx) {
        const pid = ev.by;
        const d = ev.data || {};
        const { roster } = ctx;

        if (ev.type.startsWith('$')) { // quem chega no meio joga a próxima; quem volta continua de onde parou
          if (ev.type === '$leave' && LIVE.includes(st.phase)) for (const k of handsOf(st, d.player)) st.hands[k].open = true;
          return maybeBegin(st, roster);
        }

        if (d.step !== st.step) fail('Essa partida já passou.');
        const onlyHost = () => {
          if (roster.host()?.id !== pid) fail('Só quem organiza a sala pode fazer isso.');
        };
        const inLobby = () => {
          onlyHost();
          if (st.phase !== 'lobby') fail('Isso só dá para mudar antes da partida.');
        };
        const inPhase = (...list) => {
          if (!list.includes(st.phase)) fail('Agora não dá.');
        };
        const onlyPlayer = () => {
          if (!st.order.includes(pid)) fail('Você entra na próxima partida.');
        };
        const hex = (v) => {
          if (!Number.isInteger(v) || v < 0 || v >= M.SIZE) fail('Esse lugar não existe no mapa.');
          return v;
        };
        const stillIn = (i) => {
          if (isOut(st, i)) fail('Esse lugar já foi descartado: alguém disse que não pode ser ali.');
        };
        /** A mão desta ação. Quem só tem uma não precisa dizer qual. */
        const hand = (k) => {
          const mine = handsOf(st, pid);
          if (k === undefined && mine.length === 1) return mine[0];
          if (!mayUse(st, roster, k, pid)) fail('Essa marca não é sua.');
          return k;
        };
        /** Duas pessoas apontaram ao mesmo tempo: vale a primeira. */
        const sameSpot = () => {
          if (d.at !== st.at) fail('Outra pessoa apontou um lugar agora mesmo.');
        };

        switch (ev.type) {
          case 'setMode':
            inLobby();
            if (!MODES.includes(d.mode)) fail('Jeito de jogar desconhecido.');
            st.mode = d.mode;
            return;
          case 'setLevel':
            inLobby();
            if (!M.LEVELS.includes(d.level)) fail('Nível desconhecido.');
            st.level = d.level;
            return;
          case 'setAssist':
            inLobby();
            st.assist = d.on === true;
            return;
          case 'start':
            onlyHost();
            if (LIVE.includes(st.phase)) fail('A partida já começou.');
            return start(st, ctx);
          case 'lobby':
            onlyHost();
            inPhase('end');
            st.phase = 'lobby';
            st.step += 1;
            return;
          case 'finish':
            onlyHost();
            inPhase(...LIVE);
            return finish(st, { why: 'encerrada', winner: null, by: null, hex: null });

          case 'point': { // mostrar um lugar para a mesa: uma pergunta, ou uma procura
            inPhase('play');
            onlyPlayer();
            sameSpot();
            const i = hex(d.hex);
            stillIn(i);
            const search = d.kind === 'search';
            if (!search && !silentAt(st, i).length) fail('Todo mundo já disse que pode ser aqui.');
            // na tela da mesa ninguém marca: quem pergunta não precisa dizer quem é, e quem procura marca no celular
            const auto = search && !d.table ? handsOf(st, pid).filter((k) => markOf(st, i, k) === undefined) : [];
            for (const k of auto) put(st, i, k, true);
            st.spot = { hex: i, kind: search ? 'search' : 'ask', by: d.table && !search ? null : pid, said: [], auto, paid: false };
            st.at += 1;
            return;
          }
          case 'unpoint': { // apontou o lugar errado, e ninguém respondeu ainda
            inPhase('play');
            onlyPlayer();
            sameSpot();
            if (!st.spot || (st.spot.by && st.spot.by !== pid)) fail('Quem apontou foi outra pessoa.');
            if (st.spot.said.length) fail('Alguém já respondeu sobre esse lugar.');
            for (const k of st.spot.auto) if (markOf(st, st.spot.hex, k)) takeOff(st, st.spot.hex, k);
            st.spot = null;
            st.at += 1;
            return;
          }

          case 'mark': { // pôr uma marca: a resposta no lugar apontado, ou um "não pode" em qualquer lugar
            inPhase(...LIVE);
            onlyPlayer();
            const i = hex(d.hex);
            const k = hand(d.hand);
            if (typeof d.yes !== 'boolean') fail('Diga se pode ou não pode.');
            if (markOf(st, i, k) !== undefined) fail('Já tem uma marca sua nesse lugar.');
            stillIn(i);
            if (st.phase === 'begin') {
              if (d.yes) fail('Para começar, só “não pode”.');
              if (!owes(st, st.hands[k].who)) fail('Você já marcou os seus. Espere os outros.');
            }
            put(st, i, k, d.yes);
            if (st.spot && st.spot.hex === i) st.spot.said.push(k);
            else if (st.spot && !d.yes && st.hands[k].who === st.spot.by) st.spot.paid = true;
            return maybeBegin(st, roster);
          }
          case 'fix': { // percebeu que marcou errado: troca ou tira uma marca sua, por mais antiga que seja
            inPhase(...LIVE);
            onlyPlayer();
            const i = hex(d.hex);
            const k = hand(d.hand);
            const was = markOf(st, i, k);
            if (was === undefined) fail('Não tem marca sua nesse lugar.');
            if (d.to !== null && d.to !== !was) fail('Escolha o que muda na marca.');
            if (st.phase === 'begin' && d.to !== null) fail('Agora só dá para tirar a marca.');
            if (d.to === null) {
              takeOff(st, i, k);
              if (st.spot && st.spot.hex === i) st.spot.said = st.spot.said.filter((x) => x !== k);
            } else put(st, i, k, d.to);
            st.fixed += 1;
            st.fixes = [...st.fixes, { n: st.fixed, at: st.at, who: st.hands[k].who, hex: i, hand: k, was, now: d.to }].slice(-5);
            return;
          }
          case 'reveal': { // todo mundo disse que pode ser aqui: abrem-se as dicas. É o fim, no lugar certo ou não
            inPhase('play');
            onlyPlayer();
            if (spotState(st) !== 'all') fail('Ainda falta gente responder.');
            const { hex: i, by } = st.spot;
            if (pid !== by && isHere(roster, by)) fail('Quem procurou é que abre as dicas.');
            const right = i === st.target;
            return finish(st, { why: right ? 'achou' : 'engano', winner: right ? by : null, by, hex: i });
          }

          case 'hint': { // a mesa combinou de abrir a ajuda: uma coisa que nenhuma dica tem
            inPhase(...LIVE);
            onlyPlayer();
            if (st.hint) fail('A mesa já usou a ajuda.');
            const list = M.trueHints(st.hands.map((x) => x.clue));
            st.hint = list[ctx.randomInt(list.length)];
            return;
          }
          case 'open': { // a pessoa sumiu: a dica dela se abre, e a mesa marca por ela
            inPhase(...LIVE);
            onlyPlayer();
            if (!st.order.includes(d.player) || isHere(roster, d.player)) fail('Essa pessoa está na mesa.');
            for (const k of handsOf(st, d.player)) st.hands[k].open = true;
            return;
          }
          default:
            fail('Ação desconhecida.');
        }
      },
    };
  }

  // ---------------------------------------------------------------- o que cada tela vê

  /** A letra de cada mão nas marcas: a inicial do nome, ou duas letras se a inicial se repete. */
  function labelsOf(st, nameOf) {
    const clean = (id) => String(nameOf(id)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '') || '?';
    const names = st.order.map(clean);
    const label = (id) => {
      const name = clean(id);
      const first = name[0].toUpperCase();
      const same = names.filter((x) => x[0].toUpperCase() === first).map((x) => x.toLowerCase());
      if (same.length < 2) return first;
      const second = [...name.toLowerCase()].find((c, p) => p && same.filter((x) => x[p] === c).length === 1);
      return first + (second || (st.order.indexOf(id) + 1));
    };
    return st.hands.map((x) => {
      const two = handsOf(st, x.who).length > 1;
      return two ? clean(x.who)[0].toUpperCase() + (handsOf(st, x.who).indexOf(st.hands.indexOf(x)) + 1) : label(x.who);
    });
  }

  /** O que este celular mostra. A dica dos outros só vai na visão se a mesa toda já vê, ou no fim. */
  function viewFor(st, me, roster, isOnline) {
    const host = roster.host();
    const live = LIVE.includes(st.phase);
    const over = st.phase === 'end';
    const nameOf = (id) => (roster.get(id) || { name: 'Alguém' }).name;
    const labels = st.hands.length ? labelsOf(st, nameOf) : [];
    const playing = (live || over) && st.order.includes(me);
    const places = Object.keys(st.marks).map(Number);
    const by = (yes) => Object.fromEntries(places.map((i) => [i, saidAt(st, i, yes)]).filter(([, list]) => list.length));
    const spot = live && st.spot ? { ...st.spot, state: spotState(st), waiting: silentAt(st, st.spot.hex) } : null;
    const silent = spot && spot.state === 'open' && playing ? spot.waiting : [];
    return {
      me,
      hostId: host ? host.id : null,
      phase: st.phase,
      step: st.step,
      at: st.at,
      mode: st.mode,
      assist: st.assist,
      level: st.level,
      games: st.games,
      wins: { ...st.wins },
      players: roster.active().map((p) => ({
        id: p.id, name: p.name, away: p.away, online: isOnline(p.id), plays: (live || over) && st.order.includes(p.id),
      })),
      people: Object.fromEntries(roster.list.map((p) => [p.id, p.name])),
      gone: Object.fromEntries(st.order.map((id) => [id, hasLeft(roster, id) ? 'left' : isHere(roster, id) ? '' : 'away'])),
      playing,
      order: [...st.order],
      opener: st.opener,
      map: live || over ? st.map : null,
      cubes: by(false), // lugar -> mãos que disseram que não pode
      discs: by(true), // lugar -> mãos que disseram que pode
      hands: st.hands.map((x, k) => ({
        k, who: x.who, label: labels[k], open: x.open,
        clue: over || x.open || (playing && x.who === me) ? x.clue : null,
        yes: places.filter((i) => markOf(st, i, k) === true),
        no: places.filter((i) => markOf(st, i, k) === false),
      })),
      owes: Object.fromEntries(st.order.map((id) => [id, owes(st, id)])),
      spot,
      // as marcas que eu ainda posso pôr no lugar apontado: as minhas, e as de quem sumiu com a dica aberta
      answer: silent.filter((k) => st.hands[k].who === me),
      proxy: spot && spot.kind === 'search' ? silent.filter((k) => st.hands[k].who !== me && mayUse(st, roster, k, me)) : [],
      // quem ouviu "não pode" e ainda não pôs o seu: a tela só lembra
      owed: spot && spot.state === 'no' && spot.by && !spot.paid ? spot.by : null,
      reveal: !!spot && spot.state === 'all' && playing && (spot.by === me || !isHere(roster, spot.by)),
      // procura parada porque alguém sumiu com a dica fechada
      missing: spot && spot.kind === 'search' && spot.state === 'open'
        ? [...new Set(spot.waiting.map((k) => st.hands[k].who))].filter((id) => !isHere(roster, id) && !handsOf(st, id).every((k) => st.hands[k].open)) : [],
      hint: st.hint,
      last: live ? st.last : null,
      fixes: live ? st.fixes : [],
      fixed: st.fixed,
      stuck: isStuck(st, roster),
      result: over ? st.result : null,
      target: over ? st.target : null,
    };
  }

  const api = { definition, viewFor, mistakes, handsOf, silentAt, markOf, isOut, spotState, owes, GameError, LIVE, MODES, MIN_PLAYERS, MAX_PLAYERS, FIRST };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Enigma = api;
})(typeof window !== 'undefined' ? window : globalThis);
