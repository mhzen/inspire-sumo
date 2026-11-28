const Tournament = ((Bracket, MatchPlay) => {
  const phases = new Set(['Calling', 'Preparation', 'Round', 'Timeout', 'Between rounds', 'Tiebreak',
    'Extra time', 'Sudden death', 'Referee decision', 'Match result']);
  const reasons = new Set(['Robot ejected', 'Stayed in arena', 'Opponent motionless', 'Opponent passive']);
  const methods = new Set(['Regulation', 'Faster ejection', 'Extra time', 'Sudden death', 'Referee decision']);
  const side = value => value === 0 || value === 1;
  const number = (value, max = Number.MAX_SAFE_INTEGER) => Number.isFinite(value) && value >= 0 && value <= max;
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const defaultRoster = () => Bracket.roster.map((name, i) => name ?? Bracket.defaultName(i + 1));

  function failure(message) {
    throw new Error(message);
  }
  const invalid = () => failure('Data atau tindakan tidak valid.');
  const conflict = () => failure('Status pertandingan berubah. Periksa hasil terbaru sebelum mencoba lagi.');

  function validPoint(point) {
    return object(point) && side(point.side) && (point.reason === null || reasons.has(point.reason)) &&
      (point.elapsed === null || number(point.elapsed, 60000));
  }

  function validGame(game, target) {
    const { timer, point, count, decision } = game;
    return phases.has(game.phase) && object(timer) && number(timer.remaining, 60000) &&
      (timer.deadline === null || number(timer.deadline)) &&
      Array.isArray(game.rounds) && game.rounds.length <= target * 2 - 1 &&
      game.rounds.every(round => round === null || (validPoint(round) && reasons.has(round.reason) && number(round.elapsed, 60000))) &&
      (point === null || validPoint(point)) &&
      (count === null || (object(count) && [10, 15].includes(count.seconds) && number(count.started) &&
        (count.side === undefined || side(count.side)))) &&
      (decision === null || (object(decision) && side(decision.side) && methods.has(decision.method))) &&
      (game.phase !== 'Match result' || decision !== null) &&
      (game.timeout === undefined || typeof game.timeout === 'boolean') &&
      (game.timeouts === undefined || (Array.isArray(game.timeouts) && game.timeouts.length <= 2 &&
        game.timeouts.every(side) && new Set(game.timeouts).size === game.timeouts.length)) &&
      (game.timeoutSide === undefined || side(game.timeoutSide));
  }

  function importState(saved) {
    if (!object(saved) || saved.version !== 1 || !Array.isArray(saved.names) || saved.names.length !== 64 ||
        saved.names.some(name => typeof name !== 'string' || !name.trim() || name.length > 80) ||
        !object(saved.winners) || (saved.games !== undefined && !object(saved.games)) ||
        (saved.pdfDraw !== undefined && typeof saved.pdfDraw !== 'boolean')) invalid();
    const { zoom, ...state } = Bracket.normalize(saved);
    if (Object.hasOwn(saved.winners, 'third')) state.winners.third = saved.winners.third;
    const matches = new Map(Bracket.allMatches(state).map(match => [match.id, match]));
    for (const [id, winner] of Object.entries(saved.winners)) {
      const match = matches.get(id);
      if (!match || match.bye || !match.teams.every(Boolean) || match.winner !== winner) invalid();
    }
    state.games = saved.games ?? {};
    state.active = null;
    for (const [id, game] of Object.entries(state.games)) {
      const match = matches.get(id);
      if (!match || !match.teams.every(Boolean) || !object(game) || !validGame(game, id === '5-0' ? 3 : 2) ||
          (match.winner && match.teams[game.decision?.side] !== match.winner)) invalid();
    }
    if (saved.active != null) {
      const match = matches.get(saved.active);
      if (!match || (!state.games[match.id] && !match.winner)) invalid();
      state.active = match.id;
    }
    state.projected = state.active;
    if (Object.keys(state.games).some(id => !matches.get(id).winner && state.active !== id)) invalid();
    return state;
  }

  function resetChanged(state, before) {
    let after = Bracket.allMatches(state);
    for (const [index, previous] of before.entries()) {
      const { id, teams, bye, empty } = after[index];
      if (bye === previous.bye && empty === previous.empty &&
          teams.every((team, side) => team === previous.teams[side])) continue;
      const hadWinner = Boolean(state.winners[id]);
      delete state.winners[id];
      delete state.games[id];
      if (state.active === id) state.active = null;
      if (state.projected === id) state.projected = null;
      if (hadWinner) after = Bracket.allMatches(state);
    }
  }

  function record(state, match, winner, correction) {
    const before = Bracket.allMatches(state);
    state.winners[match.id] = winner;
    if (correction) delete state.games[match.id];
    resetChanged(state, before);
  }

  function apply(state, command, now) {
    const { type, matchId, action, value } = command;
    if (type === 'reset-arena') {
      if (state.arena !== 1 && state.arena !== 2) invalid();
      return fresh(state.arena);
    }
    if (type === 'import') {
      if (state.arena) invalid();
      const imported = importState(value);
      const id = imported.active;
      if (id && imported.games[id] && !imported.winners[id]) {
        imported.games[id] = MatchPlay.migrate(imported.games[id], now);
      }
      return imported;
    }
    const match = Bracket.arenaMatches(state).find(item => item.id === matchId);
    if (type === 'handoff') {
      const feeders = match && Bracket.handoffFeeders(match);
      if (state.arena !== 1 || !feeders?.length || !Array.isArray(value) || value.length !== 2 ||
          !feeders.every((feeder, side) => feeder.teams.includes(value[side]))) invalid();
      if (state.games[matchId] || match.winner) conflict();
      state.assignments ??= {};
      for (const [side, team] of value.entries()) state.assignments[Bracket.slotKey(matchId, side)] = team;
      return state;
    }
    if (!match || !match.teams.every(Boolean)) invalid();
    if (type === 'correct') {
      if (!match.winner) invalid();
      record(state, match, match.teams.find(seed => seed !== match.winner), true);
      return state;
    }
    if (match.winner) conflict();
    if (type === 'activate') {
      const active = state.active;
      if (active === matchId) conflict();
      if (active && !state.winners[active]) {
        if (value !== active) conflict();
        MatchPlay.pauseManual(state.games[active], now);
      }
      state.active = matchId;
      state.projected = matchId;
      state.games[matchId] ??= MatchPlay.createManual();
      return state;
    }
    const game = state.games[matchId];
    if (state.active !== matchId || !game) conflict();
    if (type === 'deactivate') {
      MatchPlay.pauseManual(game, now);
      state.active = null;
      return state;
    }
    if (type === 'finalize') {
      const finalized = MatchPlay.finalizeManual(game, value, now);
      if (!finalized) invalid();
      state.games[matchId] = finalized;
      record(state, match, match.teams[value], false);
      return state;
    }
    if (type !== 'match') invalid();
    const next = MatchPlay.manualAction(game, action, value, now);
    if (next === game) conflict();
    state.games[matchId] = next;
    return state;
  }

  function exportRows(state, serverTime, id) {
    const matches = Bracket.arenaMatches(state).filter(match => !match.bye && !match.empty &&
      (id ? match.id === id : state.games[match.id] || match.winner));
    if (id && matches.length === 0) return null;
    const rows = [['Kode', 'Tim 1', 'Tim 2', 'Poin Tim 1', 'Poin Tim 2',
      'Ronde 1 Tim 1', 'Ronde 1 Tim 2', 'Ronde 2 Tim 1', 'Ronde 2 Tim 2', 'Ronde 3 Tim 1', 'Ronde 3 Tim 2',
      'Pemenang', 'Status', 'Waktu mulai (UTC)', 'Waktu selesai (UTC)',
      'Persiapan (detik)', 'Ronde 1 (detik)', 'Ronde 2 (detik)', 'Ronde 3 (detik)', 'Total pertandingan (detik)',
      'Timeout (detik)']];
    const timestamp = value => value == null ? '' : new Date(value).toISOString();
    for (const match of matches) {
      const game = state.games[match.id];
      const manual = game?.mode === 'manual';
      const scores = manual ? game.phases.slice(1).flatMap(phase => phase.score) :
        Array.from({ length: 3 }, (_, i) => i >= (game?.rounds.length ?? 0) ? ['', ''] :
          [0, 1].map(side => game.rounds[i]?.side === side ? 1 : 0)).flat();
      const durations = manual ? game.phases.map(phase => MatchPlay.elapsed(phase, serverTime) / 1000) : ['', '', '', ''];
      rows.push([Bracket.codeFor(match, state.pdfDraw),
        ...match.teams.map(seed => seed ? state.names[seed - 1] : ''),
        ...(game ? MatchPlay.scores(game) : ['', '']), ...scores,
        match.winner ? state.names[match.winner - 1] : '',
        match.winner ? 'Selesai' : state.active === match.id ? 'Aktif' : game ? 'Ditunda' : 'Belum dimulai',
        timestamp(game?.startedAt), timestamp(game?.finishedAt), ...durations,
        manual ? durations.slice(1).reduce((sum, duration) => sum + duration, 0) : '',
        manual ? MatchPlay.timeoutElapsed(game, serverTime) / 1000 : '']);
    }
    return rows;
  }

  function fresh(arena) {
    return { ...Bracket.defaults(), ...(arena ? { arena } : {}), pdfDraw: true, names: defaultRoster(), games: {},
      active: null, projected: null, revision: 0 };
  }

  return { fresh, apply, exportRows };
})(typeof module === 'undefined' ? Bracket : require('./model.js'),
   typeof module === 'undefined' ? MatchPlay : require('./match.js'));

if (typeof module !== 'undefined') module.exports = Tournament;
