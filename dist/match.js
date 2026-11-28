const MatchPlay = (() => {
  const clock = (duration = 60000) => ({ remaining: duration, deadline: null });
  const left = (timer, now) => timer.deadline === null ? timer.remaining : Math.max(0, timer.deadline - now);
  const create = () => ({ phase: 'Calling', timer: clock(), rounds: [], point: null, timeouts: [], count: null, decision: null });
  const wins = game => [0, 1].map(side => game.rounds.filter(point => point?.side === side).length);
  const validSide = side => side === 0 || side === 1;
  const needsTimeoutTeam = game => game.timeout === true && !Array.isArray(game.timeouts);
  const canTimeout = (game, side) => validSide(side) && !needsTimeoutTeam(game) && !game.timeouts?.includes(side);
  const pointReasons = phase => phase === 'Round' ? ['Robot ejected', 'Stayed in arena'] : ['Robot ejected'];
  function tiebreak(game, target) {
    const rounds = target === 3 ? game.rounds : game.rounds.slice(-2);
    const times = [0, 1].map(side => Math.min(Infinity, ...rounds
      .filter(point => point?.side === side && point.reason === 'Robot ejected' &&
        Number.isFinite(point.elapsed) && point.elapsed >= 0 && point.elapsed <= 60000)
      .map(point => point.elapsed)));
    return { times, winner: times[0] === times[1] ? null : times[0] < times[1] ? 0 : 1 };
  }
  function stage(game, phase, duration = 60000) {
    return { ...game, phase, timer: clock(duration), point: null, count: null };
  }
  function act(game, action, value, now, target) {
    const timed = ['Calling', 'Preparation', 'Round', 'Timeout', 'Extra time'].includes(game.phase);
    const remaining = left(game.timer, now);
    const playing = ['Round', 'Extra time', 'Sudden death'].includes(game.phase);
    if (['Calling', 'Preparation'].includes(game.phase)) {
      if (action === 'reset clock') return { ...game, timer: clock() };
      if (action === 'skip clock') return { ...game, timer: clock(0) };
    }
    if (action === 'clock' && timed && remaining && !game.point) {
      return { ...game, count: null, timer: { remaining, deadline: game.timer.deadline === null ? now + remaining : null } };
    }
    if (action === 'next' && !remaining) {
      if (game.phase === 'Calling') return stage(game, 'Preparation');
      if (game.phase === 'Preparation') return stage(game, 'Round');
      if (game.phase === 'Timeout') return stage(game, 'Between rounds');
      if (game.phase === 'Extra time' && !game.point) return stage(game, 'Sudden death', 0);
    }
    if (action === 'next' && game.phase === 'Between rounds') return stage(game, 'Round');
    if (action === 'timeout team' && game.phase === 'Between rounds' && needsTimeoutTeam(game) && validSide(value)) {
      return { ...game, timeouts: [value] };
    }
    if (action === 'timeout' && game.phase === 'Between rounds' && canTimeout(game, value)) {
      return stage({ ...game, timeouts: [...(game.timeouts ?? []), value], timeoutSide: value }, 'Timeout', 30000);
    }
    const running = game.timer.deadline !== null && remaining > 0;
    if (game.phase === 'Round' && running && !game.point) {
      if (action === 'count') {
        if (value === null) return { ...game, count: null };
        if ((!game.count || !validSide(game.count.side)) && validSide(value?.side) && [10, 15].includes(value.seconds)) {
          return { ...game, count: { ...value, started: now } };
        }
      }
      if (action === 'penalty' && validSide(game.count?.side) && now - game.count.started >= game.count.seconds * 1000) {
        return { ...game, timer: clock(remaining), count: null, point: { side: 1 - game.count.side,
          reason: game.count.seconds === 10 ? 'Opponent motionless' : 'Opponent passive', elapsed: 60000 - remaining } };
      }
    }
    if (action === 'point' && playing && !game.point && validSide(value) && (game.phase === 'Sudden death' || running)) {
      return { ...game, timer: clock(remaining), count: null,
        point: { side: value, reason: null, elapsed: timed ? 60000 - remaining : null } };
    }
    if (action === 'reason' && playing && game.point && pointReasons(game.phase).includes(value) &&
        (!game.point.reason || pointReasons(game.phase).includes(game.point.reason))) {
      return { ...game, point: { ...game.point, reason: value } };
    }
    if (action === 'undo' && game.point) return { ...game, point: null };
    if (action === 'confirm' && (game.point?.reason || (!game.point && game.phase === 'Round' && !remaining))) {
      if (game.phase !== 'Round') {
        return stage({ ...game, decision: { ...game.point, method: game.phase } }, 'Match result', 0);
      }
      const updated = { ...game, rounds: [...game.rounds, game.point] };
      const [a, b] = wins(updated);
      if (Math.max(a, b) >= target || (updated.rounds.length === target * 2 - 1 && a !== b)) {
        return stage({ ...updated, decision: { side: a > b ? 0 : 1, method: 'Regulation' } }, 'Match result', 0);
      }
      return stage(updated, updated.rounds.length === target * 2 - 1 ? 'Tiebreak' : 'Between rounds');
    }
    if (action === 'extra' && game.phase === 'Tiebreak' && tiebreak(game, target).winner === null) return stage(game, 'Extra time');
    if (action === 'end sudden death' && game.phase === 'Sudden death' && !game.point) return stage(game, 'Referee decision', 0);
    if (validSide(value) && ((action === 'time winner' && game.phase === 'Tiebreak' && value === tiebreak(game, target).winner) ||
        (action === 'referee winner' && game.phase === 'Referee decision'))) {
      return stage({ ...game, decision: { side: value, method: action === 'time winner' ? 'Faster ejection' : 'Referee decision' } }, 'Match result', 0);
    }
    return game;
  }
  return { create, wins, left, act, canTimeout, needsTimeoutTeam, tiebreak, pointReasons };
})();
if (typeof module !== 'undefined') module.exports = MatchPlay;
