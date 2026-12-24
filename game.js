// Enigma da mata — regras para a biblioteca de salas (vendor/salas.js).
//
// O Saci está escondido num lugar do mapa. Cada pessoa tem uma dica secreta sobre onde ele pode estar, e todas as
// dicas juntas deixam um lugar só. Na sua vez, a pessoa aponta um lugar e pergunta para alguém "pode ser aqui?", ou
// procura o Saci ali, e aí todo mundo responde. Quem responde põe uma marca: redonda, pode ser; quadrada, não pode.
// Quem faz alguém pôr uma quadrada também põe uma sua. Quem procurar no lugar em que todos dizem que pode, achou.
//
// O jogo é para gente sentada na mesma mesa: a pergunta é falada, e quem responde decide e marca sozinho. As regras
// nunca conferem se a marca bate com a dica, nem avisam: errar é risco do jogo, e só aparece no fim, quando as dicas
// se abrem. Por isso uma procura em que todos disseram que pode sempre acaba a partida, mesmo no lugar errado.
//
// Com duas pessoas, cada uma joga com duas dicas. Uma dica e as marcas dela são uma "mão" (`hands`).
//
// A partida é um log de eventos que todo celular aplica igual. As dicas ficam no estado de todos, mas cada tela só
// mostra o que a pessoa pode ver (`viewFor`). Toda ação leva `step`: toque de uma fase que já passou é recusado.
(function (root) {
  'use strict';

  const M = typeof module !== 'undefined' && module.exports ? require('./mapa.js') : root.Mapa;

  const RULES = 1; // suba quando os mesmos eventos passarem a dar outro resultado
  const MIN_PLAYERS = 2;
  const MAX_PLAYERS = 5;
  const ROUNDS = 2; // marcas de cada pessoa antes da primeira vez
  /**
   * Fases da partida:
   *   place    cada um, na roda, põe um "não pode" (duas voltas)
   *   turn     a vez de alguém: apontar um lugar e perguntar, ou procurar
   *   extra    quem procura já tinha marca no lugar: põe outra em outro lugar
   *   answer   alguém responde se pode ser ali
   *   pay      fez alguém pôr um "não pode": põe um seu
   */
  const LIVE = ['place', 'turn', 'extra', 'answer', 'pay'];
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
  const isOut = (st, i) => st.cubes[i] !== undefined;
  const hasDisc = (st, i, k) => (st.discs[i] || []).includes(k);
  const hasMark = (st, i, k) => st.cubes[i] === k || hasDisc(st, i, k);
  /** As mãos desta pessoa que ainda não disseram nada neste lugar. */
  const silent = (st, i, id) => handsOf(st, id).filter((k) => !hasMark(st, i, k));

  /** De quem a partida está esperando um toque agora. */
  const actorOf = (st) => (st.phase === 'answer' ? st.pawn.queue[0] : LIVE.includes(st.phase) ? st.turn : null);

  /** Quem está na partida e não foi embora. */
  const seated = (st, roster) => st.order.filter((id) => !hasLeft(roster, id));

  /** Só uma pessoa sobrou: não há para quem perguntar. */
  const isStuck = (st, roster) => LIVE.includes(st.phase) && st.order.filter((id) => isHere(roster, id)).length < 2;

  /**
   * Quem está fora não responde. Se a dica dela já está aberta para todos, qualquer pessoa marca por ela, à vista da
   * mesa: o jogo não responde por ninguém.
   */
  const isProxy = (st, roster, id) => !isHere(roster, id) && handsOf(st, id).every((k) => st.hands[k].open);

  /** Existe um lugar em que esta mão ainda pode pôr esta marca, segundo a dica dela? */
  function hasRoom(st, k, yes) {
    const m = M.mask(st.map, st.hands[k].clue);
    return m.some((on, i) => on === yes && !isOut(st, i) && !hasMark(st, i, k));
  }

  /** As marcas que não batem com a dica de quem pôs. Só se olha no fim. */
  function mistakes(st) {
    const out = [];
    const check = (i, k, yes) => {
      if (M.fits(st.map, st.hands[k].clue, i) !== yes) out.push({ i, hand: k, yes });
    };
    for (const [i, k] of Object.entries(st.cubes)) check(Number(i), k, false);
    for (const [i, list] of Object.entries(st.discs)) for (const k of list) check(Number(i), k, true);
    return out;
  }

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

    function next(st, phase) {
      st.phase = phase;
      st.step += 1;
      st.point = null;
    }

    /** Começa na próxima pessoa da roda depois de quem abriu a última partida. */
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

    function start(st, ctx) {
      const here = ctx.roster.present();
      if (here.length < MIN_PLAYERS) fail(`Precisa de pelo menos ${MIN_PLAYERS} pessoas.`);
      if (here.length > MAX_PLAYERS) fail(`Cabem até ${MAX_PLAYERS} pessoas numa partida.`);
      st.order = rotate(st, ctx);
      // por último: o que já foi sorteado antes sai da memória, e dali em diante o sorteio deste evento não é o mesmo
      const { map, clues, target } = draw(ctx, here.length === 2 ? 4 : here.length, st.level);
      st.map = map;
      st.target = target;
      st.hands = clues.map((clue, k) => ({ who: st.order[k % st.order.length], clue, open: false }));
      Object.assign(st, { cubes: {}, discs: {}, pawn: null, extra: [], hint: null, last: null, news: null, result: null });
      st.queue = Array.from({ length: ROUNDS }, () => st.order).flat();
      st.turn = st.queue[0];
      st.games += 1;
      next(st, 'place');
    }

    function finish(st, roster, result) {
      st.result = { ...result, wrong: mistakes(st) };
      if (result.winner) st.wins[result.winner] = (st.wins[result.winner] || 0) + 1;
      st.ranked = seated(st, roster);
      next(st, 'end');
    }

    function endTurn(st, roster) {
      st.pawn = null;
      st.extra = [];
      const from = st.order.indexOf(st.turn);
      const ring = [...st.order.slice(from + 1), ...st.order.slice(0, from + 1)];
      st.turn = ring.find((id) => !hasLeft(roster, id)) || st.turn;
      next(st, 'turn');
    }

    /** A próxima pessoa a pôr uma marca antes da primeira vez, ou a primeira vez. */
    function nextPlace(st, roster) {
      st.queue = st.queue.slice(1).filter((id) => !hasLeft(roster, id));
      if (st.queue.length) {
        st.turn = st.queue[0];
        return next(st, 'place');
      }
      st.turn = seated(st, roster)[0] || st.turn;
      return next(st, 'turn');
    }

    /** Quem procura já marcou: agora os outros, na roda. Se todos já tinham dito que pode, achou. */
    function askAround(st, roster) {
      if (!st.pawn.queue.length) return claim(st, roster);
      return next(st, 'answer');
    }

    /** Todo mundo disse que pode ser aqui. É o fim, no lugar certo ou não. */
    function claim(st, roster) {
      const { hex, by } = st.pawn;
      const right = hex === st.target;
      finish(st, roster, { why: right ? 'achou' : 'engano', winner: right ? by : null, by, hex });
    }

    function putCube(st, i, k) {
      st.cubes[i] = k;
      st.last = { i, hand: k, yes: false };
    }
    function putDisc(st, i, k) {
      st.discs[i] = [...(st.discs[i] || []), k];
      st.last = { i, hand: k, yes: true };
    }

    /** Alguém pôs um "não pode": quem perguntou ou procurou põe um seu. */
    function mustPay(st, roster) {
      if (hasLeft(roster, st.pawn.by)) return endTurn(st, roster);
      return next(st, 'pay');
    }

    /** A pessoa saiu da sala: a dica dela se abre, e a partida não espera por ela. */
    function seatEmptied(st, roster, id) {
      if (!LIVE.includes(st.phase) || !st.order.includes(id)) return;
      for (const k of handsOf(st, id)) st.hands[k].open = true;
      if (st.phase === 'place') {
        const wasNext = st.queue[0] === id;
        if (wasNext) return nextPlace(st, roster);
        st.queue = st.queue.filter((x) => x !== id);
        return;
      }
      if (st.phase === 'answer' && st.pawn.kind === 'ask' && st.pawn.queue[0] === id) {
        // a pergunta era para ela: quem perguntou escolhe de novo
        st.pawn = null;
        if (hasLeft(roster, st.turn)) return endTurn(st, roster);
        return next(st, 'turn');
      }
      if (st.turn === id && st.phase !== 'answer') endTurn(st, roster);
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
          opener: null, // quem começou a última partida
          wins: {}, // pessoa -> partidas vencidas nesta sala
          order: [], // a roda
          map: null,
          target: null, // o lugar do Saci
          hands: [], // { who, clue, open }: open = a mesa inteira vê esta dica
          cubes: {}, // lugar -> mão que disse que não pode
          discs: {}, // lugar -> mãos que disseram que pode
          queue: [], // quem ainda põe marca antes da primeira vez
          turn: null,
          pawn: null, // { hex, kind: 'ask' | 'search', by, queue }: o lugar em jogo e quem falta responder
          extra: [], // mãos de quem procura que ainda põem uma marca em outro lugar
          point: null, // lugar que a pessoa da vez tocou na tela da mesa
          hint: null, // a ajuda que a mesa pediu
          last: null, // a última marca
          news: null, // o último acontecimento, para contar a todo mundo
          result: null,
          ranked: [],
        };
      },

      apply(st, ev, ctx) {
        const pid = ev.by;
        const d = ev.data || {};
        const { roster } = ctx;
        const idle = st.phase === 'lobby' || st.phase === 'end';

        if (ev.type === '$leave') return seatEmptied(st, roster, d.player);
        if (ev.type.startsWith('$')) return; // quem chega no meio joga a próxima; quem volta continua de onde parou

        if (d.step !== st.step) fail('Essa fase já passou.');
        const onlyHost = () => {
          if (roster.host()?.id !== pid) fail('Só quem organiza a sala faz isso.');
        };
        const inLobby = () => {
          onlyHost();
          if (st.phase !== 'lobby') fail('Só antes da partida.');
        };
        const inPhase = (...list) => {
          if (!list.includes(st.phase)) fail('Agora não.');
        };
        const onlyActor = () => {
          if (actorOf(st) !== pid) fail('Agora é outra pessoa.');
        };
        const hex = (v) => {
          if (!Number.isInteger(v) || v < 0 || v >= M.SIZE) fail('Lugar inválido.');
          if (isOut(st, v)) fail('Esse lugar já saiu: alguém disse que não pode ser ali.');
          return v;
        };
        /** Uma mão da pessoa `id`. Quem só tem uma não precisa dizer qual. */
        const handOf = (id, k) => {
          const mine = handsOf(st, id);
          if (k === undefined && mine.length === 1) return mine[0];
          if (!mine.includes(k)) fail('Escolha uma das suas marcas.');
          return k;
        };
        const spare = (i, k) => {
          if (hasMark(st, i, k)) fail('Já tem uma marca sua nesse lugar.');
        };
        const missing = () => {
          const who = actorOf(st);
          if (!who || isHere(roster, who)) fail('Essa pessoa está na mesa.');
          return who;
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
            if (!idle) fail('A partida já começou.');
            return start(st, ctx);
          case 'lobby':
            onlyHost();
            inPhase('end');
            return next(st, 'lobby');
          case 'finish':
            onlyHost();
            if (!LIVE.includes(st.phase)) fail('Agora não.');
            return finish(st, roster, { why: 'encerrada', winner: null, by: null, hex: null });

          case 'point': // a pessoa da vez tocou num lugar na tela do meio da mesa
            inPhase('place', 'turn', 'extra', 'pay');
            onlyActor();
            st.point = hex(d.hex);
            return;

          case 'place': { // pôr uma marca sua num lugar à escolha: "não pode", ou "pode ser" de quem procura
            inPhase('place', 'pay', 'extra');
            onlyActor();
            const i = hex(d.hex);
            const k = st.phase === 'extra' ? st.extra[0] : handOf(pid, d.hand);
            spare(i, k);
            if (st.phase === 'extra') {
              putDisc(st, i, k);
              st.news = { how: 'extra', who: pid, hex: i, hand: k };
              st.extra = st.extra.slice(1);
              return st.extra.length ? next(st, 'extra') : askAround(st, roster);
            }
            putCube(st, i, k);
            st.news = { how: 'place', who: pid, hex: i, hand: k };
            return st.phase === 'place' ? nextPlace(st, roster) : endTurn(st, roster);
          }
          case 'nowhere': { // não sobrou lugar em que a dica deixe pôr a marca
            inPhase('place', 'pay', 'extra');
            onlyActor();
            const list = st.phase === 'extra' ? st.extra.slice(0, 1) : handsOf(st, pid);
            if (list.some((k) => hasRoom(st, k, st.phase === 'extra'))) fail('Ainda tem lugar para a sua marca.');
            if (st.phase === 'place') return nextPlace(st, roster);
            if (st.phase === 'pay') return endTurn(st, roster);
            st.extra = st.extra.slice(1);
            return st.extra.length ? next(st, 'extra') : askAround(st, roster);
          }

          case 'ask': {
            inPhase('turn');
            onlyActor();
            const i = hex(d.hex);
            if (d.to === pid || !st.order.includes(d.to) || !isHere(roster, d.to)) fail('Pergunte para alguém que está jogando.');
            if (handsOf(st, d.to).some((k) => st.hands[k].open)) fail('A dica dessa pessoa já está aberta para todos.');
            if (!silent(st, i, d.to).length) fail('Essa pessoa já respondeu nesse lugar.');
            st.pawn = { hex: i, kind: 'ask', by: pid, queue: [d.to] };
            st.news = { how: 'ask', who: pid, to: d.to, hex: i };
            return next(st, 'answer');
          }
          case 'takeBack': // apontou o lugar errado e ninguém respondeu ainda
            inPhase('answer');
            if (st.pawn.kind !== 'ask' || st.pawn.by !== pid) fail('Agora não.');
            st.pawn = null;
            st.news = null;
            return next(st, 'turn');
          case 'search': {
            inPhase('turn');
            onlyActor();
            const i = hex(d.hex);
            const mine = handsOf(st, pid);
            st.extra = mine.filter((k) => hasDisc(st, i, k));
            for (const k of mine) if (!st.extra.includes(k)) putDisc(st, i, k);
            const from = st.order.indexOf(pid);
            const ring = [...st.order.slice(from + 1), ...st.order.slice(0, from)];
            st.pawn = { hex: i, kind: 'search', by: pid, queue: ring.filter((id) => silent(st, i, id).length) };
            st.news = { how: 'search', who: pid, hex: i };
            return st.extra.length ? next(st, 'extra') : askAround(st, roster);
          }
          case 'answer': {
            inPhase('answer');
            const who = st.pawn.queue[0];
            if (pid !== who && !isProxy(st, roster, who)) fail('Quem responde é outra pessoa.');
            const i = st.pawn.hex;
            const { kind, by } = st.pawn;
            if (typeof d.yes !== 'boolean') fail('Diga se pode ou não pode.');
            if (d.yes) {
              for (const k of silent(st, i, who)) putDisc(st, i, k);
              st.news = { how: 'yes', who, by, kind, hex: i };
              if (kind === 'ask') return endTurn(st, roster);
              st.pawn.queue = st.pawn.queue.slice(1);
              return askAround(st, roster);
            }
            const k = handOf(who, d.hand);
            spare(i, k);
            putCube(st, i, k);
            st.news = { how: 'no', who, by, kind, hex: i, hand: k };
            return mustPay(st, roster);
          }

          case 'fix': { // percebeu que marcou errado: troca a marca e leva a que saiu para outro lugar
            if (!LIVE.includes(st.phase)) fail('Agora não.');
            const i = d.hex;
            const k = handOf(pid, d.hand);
            const was = hasDisc(st, i, k);
            if (!was && st.cubes[i] !== k) fail('Não tem marca sua nesse lugar.');
            const to = d.to === null ? null : hex(d.to);
            if (to === i) fail('Escolha outro lugar.');
            if (to !== null && st.pawn && st.pawn.hex === to) fail('Esse lugar está em jogo agora. Escolha outro.');
            if (to !== null) spare(to, k);
            if (was) {
              st.discs[i] = st.discs[i].filter((x) => x !== k);
              if (!st.discs[i].length) delete st.discs[i];
              if (!isOut(st, i)) putCube(st, i, k); // se outra pessoa já disse que não pode, a sua só sai
              if (to !== null) st.discs[to] = [...(st.discs[to] || []), k];
            } else {
              delete st.cubes[i];
              putDisc(st, i, k);
              if (to !== null) st.cubes[to] = k;
            }
            st.last = { i, hand: k, yes: !was };
            st.news = { how: 'fix', who: pid, hex: i, hand: k };
            // a marca trocada era deste lance: ele segue como se tivesse sido assim desde o começo
            if (!st.pawn || st.pawn.hex !== i) return;
            if (was && st.phase === 'answer') {
              if (pid === st.pawn.by) return endTurn(st, roster);
              if (st.pawn.kind === 'search') return mustPay(st, roster);
              st.pawn = null; // o lugar saiu antes da resposta: quem perguntou escolhe outro
              return next(st, 'turn');
            }
            if (!was && st.phase === 'pay') {
              if (silent(st, i, st.pawn.queue[0]).length) return next(st, 'answer'); // com duas dicas, falta a outra
              if (st.pawn.kind === 'ask') return endTurn(st, roster);
              st.pawn.queue = st.pawn.queue.slice(1);
              return askAround(st, roster);
            }
            return;
          }

          case 'hint': { // a mesa combinou de abrir a ajuda: uma coisa que nenhuma dica tem
            if (!LIVE.includes(st.phase)) fail('Agora não.');
            if (st.hint) fail('A mesa já usou a ajuda.');
            const list = M.trueHints(st.hands.map((x) => x.clue));
            st.hint = list[ctx.randomInt(list.length)];
            return;
          }
          case 'open': { // quem devia responder sumiu: a dica dela se abre, e a mesa marca por ela
            inPhase('answer');
            const who = missing();
            for (const k of handsOf(st, who)) st.hands[k].open = true;
            if (st.pawn.kind === 'search') return;
            st.pawn = null; // não faz sentido perguntar o que todo mundo já vê
            return next(st, 'turn');
          }
          case 'skip': { // a pessoa da vez sumiu
            inPhase('place', 'turn', 'extra', 'pay');
            missing();
            if (st.phase === 'place') return nextPlace(st, roster);
            if (st.phase === 'extra') {
              st.extra = [];
              return askAround(st, roster);
            }
            return endTurn(st, roster);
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
    const count = (k) => ({
      yes: Object.entries(st.discs).flatMap(([i, list]) => (list.includes(k) ? [Number(i)] : [])),
      no: Object.entries(st.cubes).flatMap(([i, x]) => (x === k ? [Number(i)] : [])),
    });
    const actor = actorOf(st);
    const playing = (live || over) && st.order.includes(me);
    return {
      me,
      hostId: host ? host.id : null,
      phase: st.phase,
      step: st.step,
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
      map: live || over ? st.map : null,
      cubes: st.cubes,
      discs: st.discs,
      hands: st.hands.map((x, k) => ({
        k, who: x.who, label: labels[k], open: x.open,
        clue: over || x.open || (playing && x.who === me) ? x.clue : null,
        ...count(k),
      })),
      mine: live && playing ? handsOf(st, me) : [],
      turn: live ? st.turn : null,
      actor: live ? actor : null,
      acting: live && actor === me,
      proxy: live && st.phase === 'answer' && actor !== me && isProxy(st, roster, actor),
      missing: live && actor && !isHere(roster, actor) ? actor : null,
      pawn: live && st.pawn ? { ...st.pawn, queue: [...st.pawn.queue] } : null,
      extra: live ? [...st.extra] : [],
      rounds: st.phase === 'place' ? Math.ceil(st.queue.length / Math.max(1, seated(st, roster).length)) : 0,
      // só sobre a própria dica: a tela oferece passar quando não há mesmo onde pôr a marca
      nowhere: live && actor === me && ['place', 'pay', 'extra'].includes(st.phase)
        && !(st.phase === 'extra' ? st.extra.slice(0, 1) : handsOf(st, me)).some((k) => hasRoom(st, k, st.phase === 'extra')),
      point: live ? st.point : null,
      hint: st.hint,
      last: live ? st.last : null,
      news: live ? st.news : null,
      stuck: isStuck(st, roster),
      result: over ? st.result : null,
      target: over ? st.target : null,
      ranked: over ? [...st.ranked] : [],
    };
  }

  const api = { definition, viewFor, mistakes, handsOf, silent, hasMark, GameError, LIVE, MODES, MIN_PLAYERS, MAX_PLAYERS, ROUNDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Enigma = api;
})(typeof window !== 'undefined' ? window : globalThis);
