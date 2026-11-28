const MatchPlay = (() => {
  const clock = (duration = 60000) => ({ remaining: duration, deadline: null });
  const left = (timer, now) => timer.deadline === null ? timer.remaining :
    Math.min(timer.remaining, Math.max(0, timer.deadline - now));
  const create = () => ({ phase: 'Calling', timer: clock(), rounds: [], point: null, timeouts: [], count: null, decision: null });
  const scores = game => [0, 1].map(side => game.mode === 'manual'
    ? game.phases.slice(1).reduce((total, phase) => total + phase.score[side], 0)
    : game.rounds.filter(point => point?.side === side).length);
  const labels = ['Persiapan', 'Ronde 1', 'Ronde 2', 'Ronde 3'];
  const createManual = () => ({
    mode: 'manual', selected: 0, startedAt: null, finishedAt: null,
    phases: labels.map((_, index) => ({ duration: 60000, ...clock(), elapsed: 0, score: index ? [0, 0] : null }))
  });
  const elapsed = (phase, now) => phase.elapsed + phase.remaining - left(phase, now);
  const timeoutDuration = 30000;
  const timeoutEnd = timeout => timeout.finishedAt ?? timeout.startedAt + timeoutDuration;
  const activeTimeout = (game, now) => game?.mode === 'manual'
    ? game.timeouts?.find(timeout => timeout.finishedAt == null && now < timeoutEnd(timeout)) : undefined;
  const timeoutLeft = (timeout, now) => Math.min(timeoutDuration, Math.max(0, timeoutEnd(timeout) - now));
  const timeoutElapsed = (game, now) => (game.timeouts ?? []).reduce((total, timeout) =>
    total + Math.max(0, Math.min(now, timeoutEnd(timeout)) - timeout.startedAt), 0);
  function pause(phase, now) {
    phase.elapsed = elapsed(phase, now);
    phase.remaining = left(phase, now);
    phase.deadline = null;
  }
  function pauseManual(game, now) {
    pause(game.phases[game.selected], now);
    const timeout = activeTimeout(game, now);
    if (timeout) timeout.finishedAt = now;
  }

  function parseTime(value) {
    const input = value.trim();
    const parts = /^(\d{1,2}):([0-5]\d)$/.exec(input);
    const seconds = parts ? Number(parts[1]) * 60 + Number(parts[2]) :
      /^\d{1,4}$/.test(input) ? Number(input) : 0;
    return seconds > 0 && seconds < 3600 ? seconds * 1000 : null;
  }
  function migrate(game, now) {
    const manual = createManual();
    manual.history = game;
    manual.manualWinner = game.rounds.length > 3 || (game.rounds.length === 3 && game.phase === 'Round');
    for (const [index, point] of game.rounds.slice(0, 3).entries()) {
      if (point) manual.phases[index + 1].score[point.side] = 1;
    }
    if (!['Calling', 'Preparation'].includes(game.phase)) manual.selected = Math.min(3, game.rounds.length + 1);
    if (['Preparation', 'Round'].includes(game.phase) && !manual.manualWinner) {
      manual.phases[manual.selected].remaining = Math.min(60000, left(game.timer, now));
    }
    return manual;
  }
  function manualAction(game, action, value, now) {
    if (game.finishedAt !== null) return game;
    const next = structuredClone(game);
    const phase = next.phases[next.selected];
    const remaining = left(phase, now);
    const timeout = activeTimeout(next, now);
    if (action === 'end timeout' && timeout) {
      timeout.finishedAt = now;
    } else if (action === 'timeout' && !timeout) {
      pause(phase, now);
      (next.timeouts ??= []).push({ startedAt: now });
    } else if (action === 'select' && Number.isInteger(value) && labels[value] && value !== next.selected) {
      pause(phase, now);
      next.selected = value;
    } else if (action === 'clock' && !timeout && remaining > 0) {
      if (phase.deadline !== null) pause(phase, now);
      else {
        phase.deadline = now + remaining;
        next.startedAt ??= now;
      }
    } else if (action === 'reset clock' && !timeout) {
      pause(phase, now);
      phase.remaining = phase.duration;
    } else if (action === 'duration' && !timeout && (!remaining || phase.deadline === null) &&
        Number.isInteger(value) && value >= 1000 && value <= 3599000) {
      pause(phase, now);
      phase.duration = phase.remaining = value;
    } else if (action === 'score' && phase.score && validSide(value?.side) && [-1, 1].includes(value.delta)) {
      const total = scores(next)[value.side] + value.delta;
      if (total < 0 || !Number.isSafeInteger(total)) return game;
      const scoredPhase = value.delta < 0 && phase.score[value.side] === 0
        ? next.phases.findLast(item => item.score?.[value.side] > 0) : phase;
      scoredPhase.score[value.side] += value.delta;
    } else return game;
    return next;
  }
  function finalizeManual(game, side, now) {
    if (!validSide(side) || game.finishedAt !== null) return null;
    const [first, second] = scores(game);
    if (!game.manualWinner && first !== second && side !== (first > second ? 0 : 1)) return null;
    const next = structuredClone(game);
    pauseManual(next, now);
    next.finishedAt = now;
    next.decision = { side, method: 'Manual' };
    return next;
  }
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
      const [a, b] = scores(updated);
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
  return { create, scores, left, act, canTimeout, needsTimeoutTeam, tiebreak, pointReasons,
    labels, createManual, elapsed, migrate, manualAction, finalizeManual, pauseManual, parseTime,
    activeTimeout, timeoutLeft, timeoutElapsed };
})();
if (typeof module !== 'undefined') module.exports = MatchPlay;
