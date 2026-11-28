const assert = require('node:assert/strict');
const play = require('./dist/match.js');
function run(target) {
  let game = play.create();
  let now = 1000;
  const act = (type, value) => { game = play.act(game, type, value, now, target); };
  const phase = expected => assert.equal(game.phase, expected);
  const advance = ms => { now += ms; };
  const expire = ms => { act('clock'); advance(ms); };
  const point = side => { act('point', side); act('reason', 'Robot ejected'); act('confirm'); };
  expire(60000); act('next'); phase('Preparation');
  expire(60000); act('next'); phase('Round');
  act('clock'); advance(1000); act('count', { side: 0, seconds: 15 });
  assert.equal(game.count.started, now);
  act('clock'); assert.equal(game.timer.remaining, 59000); assert.equal(game.count, null);
  act('clock'); act('point', 0);
  assert.equal(game.point.elapsed, 1000);
  act('undo'); assert.equal(game.timer.deadline, null);
  act('clock'); point(0); phase('Between rounds');
  act('timeout', 0); phase('Timeout');
  expire(30000); act('next'); phase('Between rounds');
  act('timeout', 0); phase('Between rounds');
  act('timeout', 1); phase('Timeout');
  expire(30000); act('next'); phase('Between rounds');
  act('timeout', 1); phase('Between rounds');
  for (let i = 1; i < target; i++) { act('next'); act('clock'); point(0); }
  phase('Match result'); assert.deepEqual(play.scores(game), [target, 0]);
}
run(2);
run(3);
let game = play.create();
let now = 0;
function act(type, value) { game = play.act(game, type, value, now, 2); }
for (let i = 0; i < 2; i++) { act('clock'); now += 60000; act('next'); }
for (let i = 0; i < 3; i++) {
  act('clock'); now += 60000; act('confirm');
  if (i < 2) act('next');
}
assert.equal(game.phase, 'Tiebreak');
act('extra'); act('clock'); now += 60000; act('next');
assert.equal(game.phase, 'Sudden death');
act('referee winner', 1);
assert.equal(game.phase, 'Sudden death');
act('end sudden death');
assert.equal(game.phase, 'Referee decision');
act('referee winner', 1);
assert.deepEqual(game.decision, { side: 1, method: 'Referee decision' });
console.log('Match timing and scoring checks passed');
for (const phase of ['Calling', 'Preparation']) {
  for (const timer of [
    { remaining: 60000, deadline: null },
    { remaining: 60000, deadline: 50000 },
    { remaining: 30000, deadline: null },
    { remaining: 60000, deadline: 999 }
  ]) {
    const current = { ...play.create(), phase, timer };
    const skipped = play.act(current, 'skip clock', null, 1000, 2);
    assert.equal(skipped.phase, phase);
    assert.deepEqual(skipped.timer, { remaining: 0, deadline: null });
    assert.equal(play.act(skipped, 'next', null, 1000, 2).phase,
      phase === 'Calling' ? 'Preparation' : 'Round');
    for (const source of [current, skipped]) {
      const reset = play.act(source, 'reset clock', null, 1000, 2);
      assert.equal(reset.phase, phase);
      assert.deepEqual(reset.timer, { remaining: 60000, deadline: null });
    }
  }
}
const regulation = { ...play.create(), phase: 'Round' };
for (const action of ['reset clock', 'skip clock']) {
  assert.equal(play.act(regulation, action, null, 1000, 2), regulation);
}
console.log('Calling and preparation timer checks passed');
for (const side of [0, 1]) {
  for (const seconds of [10, 15]) {
    const round = { ...play.create(), phase: 'Round', timer: { remaining: 60000, deadline: 60000 } };
    const counting = play.act(round, 'count', { side, seconds }, 0, 2);
    assert.equal(play.act(counting, 'count', { side: 1 - side, seconds }, 1000, 2), counting);
    assert.equal(play.act(counting, 'penalty', null, seconds * 1000 - 1, 2), counting);
    const pending = play.act(JSON.parse(JSON.stringify(counting)), 'penalty', null, seconds * 1000, 2);
    assert.deepEqual(pending.point, { side: 1 - side, reason: seconds === 10 ?
      'Opponent motionless' : 'Opponent passive', elapsed: seconds * 1000 });
    assert.equal(play.act(pending, 'confirm', null, seconds * 1000, 2).rounds.length, 1);
    const captured = JSON.parse(JSON.stringify(play.act(round, 'point', side, 1000, 2)));
    assert.equal(play.act(captured, 'confirm', null, 5000, 2), captured);
    const reasoned = play.act(captured, 'reason', 'Robot ejected', 5000, 2);
    assert.equal(play.act(reasoned, 'confirm', null, 6000, 2).rounds[0].elapsed, 1000);
  }
}
const oldGame = { phase: 'Between rounds', timeout: true, timer: { remaining: 60000, deadline: null } };
assert.equal(play.act(oldGame, 'timeout', 1, 0, 2), oldGame);
const reconciled = play.act(oldGame, 'timeout team', 0, 0, 2);
assert.equal(play.canTimeout(reconciled, 0), false);
assert.equal(play.canTimeout(reconciled, 1), true);
const eject = (side, elapsed) => ({ side, elapsed, reason: 'Robot ejected' });
for (const [rounds, expected] of [
  [[null, eject(0, 1000), eject(1, 2000)], 0],
  [[eject(0, 500), null, eject(1, 2000)], 1],
  [[null, eject(0, 1000), eject(1, 1000)], null],
  [[null, null, null], null]
]) {
  const tie = { ...play.create(), phase: 'Tiebreak', rounds };
  assert.equal(play.tiebreak(tie, 2).winner, expected);
  assert.equal(play.act(tie, 'extra', null, 0, 2).phase, expected === null ? 'Extra time' : 'Tiebreak');
  if (expected !== null) {
    assert.equal(play.act(tie, 'time winner', 1 - expected, 0, 2), tie);
    assert.equal(play.act(tie, 'time winner', expected, 0, 2).decision.side, expected);
  }
}
assert.equal(play.tiebreak({ rounds: [eject(0, 500), null, null, null, eject(1, 2000)] }, 3).winner, 0);
console.log('Point review, penalties, per-team timeouts and tiebreak checks passed');
const countdown = play.createManual();
const manual = (game, action, value, at) => play.manualAction(game, action, value, at);
assert.equal(manual(countdown, 'score', { side: 0, delta: 1 }, 0), countdown);
let work = manual(countdown, 'clock', null, 1000);
work = manual(work, 'select', 1, 6000);
assert.equal(work.phases[0].remaining, 55000);
assert.equal(work.phases[0].elapsed, 5000);
assert.equal(work.phases[0].deadline, null);
work = manual(work, 'duration', 10000, 6100);
work = manual(work, 'clock', null, 8000);
work = manual(work, 'reset clock', null, 12000);
assert.deepEqual([work.phases[1].remaining, work.phases[1].elapsed], [10000, 4000]);
work = manual(work, 'clock', null, 13000);
assert.equal(play.elapsed(work.phases[1], 30000), 14000);
assert.equal(manual(work, 'score', { side: 1, delta: -1 }, 30000), work);
work = manual(work, 'score', { side: 0, delta: 1 }, 30000);
work = manual(work, 'select', 2, 32000);
assert.deepEqual(work.phases[2].score, [0, 0]);
assert.deepEqual(work.phases[1].score, [1, 0]);
assert.deepEqual(play.scores(work), [1, 0]);
const corrected = manual(work, 'score', { side: 0, delta: -1 }, 32000);
assert.deepEqual(play.scores(corrected), [0, 0]);
assert.equal(manual(corrected, 'score', { side: 0, delta: -1 }, 32000), corrected);
const uneven = play.createManual();
uneven.phases[1].score = [1, 0];
uneven.phases[2].score = [1, 0];
uneven.phases[3].score = [0, 3];
assert.deepEqual(play.scores(uneven), [2, 3]);
assert.equal(play.finalizeManual(uneven, 0, 32000), null);
assert.equal(play.finalizeManual(uneven, 1, 32000).decision.side, 1);
assert.equal(play.finalizeManual(work, 1, 32000), null);
const finished = play.finalizeManual(JSON.parse(JSON.stringify(work)), 0, 32000);
assert.equal(finished.finishedAt, 32000);
assert.equal(finished.phases[1].elapsed, 14000);
assert.equal(play.finalizeManual(countdown, 1, 1000).decision.side, 1);
const oldFinal = { ...play.create(), phase: 'Round', rounds: [null, null, null] };
const migrated = play.migrate(oldFinal, 32000);
assert.equal(migrated.selected, 3);
assert.equal(migrated.manualWinner, true);
assert.deepEqual(migrated.history, oldFinal);
console.log('Manual phases, scoring, elapsed time and migration checks passed');
assert.equal(play.parseTime('1:30'), 90000);
assert.equal(play.parseTime('00:45'), 45000);
assert.equal(play.parseTime('59:59'), 3599000);
assert.equal(play.parseTime('90'), 90000);
assert.equal(play.parseTime(' 1 '), 1000);
assert.equal(play.parseTime('3599'), 3599000);
for (const invalid of ['1:60', '00:00', '60:00', '0', '3600', '1.5', '-50']) {
  assert.equal(play.parseTime(invalid), null);
}
