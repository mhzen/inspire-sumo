const assert = require('node:assert/strict');
const bracket = require('./dist/model.js');
const state = bracket.defaults();
const rounds = bracket.matches(state.winners);
assert.deepEqual(rounds.map(round => round.length), [32, 16, 8, 4, 2, 1]);
assert.deepEqual(rounds[0][0].teams, [1, 64]);
assert.equal(new Set(rounds[0].flatMap(match => match.teams)).size, 64);
for (let round = 0; round < 6; round++) {
  for (const match of bracket.matches(state.winners)[round]) state.winners[match.id] = match.teams[0];
}
assert.equal(bracket.matches(state.winners)[5][0].winner, 1);
state.names[0] = 'Falcons';
state.zoom = 75;
assert.deepEqual(bracket.normalize(JSON.parse(JSON.stringify(state))), state);
assert.deepEqual(bracket.normalize({ version: 1, winners: { '0-0': 2 }, zoom: 9 }), bracket.defaults());
const { next, cleared } = bracket.changeWinner(state.winners, rounds[0][0], 64);
assert.equal(cleared, 5);
assert.equal(bracket.matches(next)[5][0].winner, null);
assert.equal(next['4-1'], state.winners['4-1']);
assert.equal(next['0-0'], 64);
console.log('Bracket model checks passed');
const preset = bracket.matches({}, true);
const playable = preset.flat().filter(match => !match.bye);
assert.equal(bracket.roster.filter(Boolean).length, 47);
assert.equal(new Set(bracket.roster.filter(Boolean)).size, 47);
assert.equal(playable.length, 46);
assert.deepEqual(playable.map(match => match.code).sort((a, b) => a - b),
  Array.from({ length: 47 }, (_, i) => i + 1).filter(code => code !== 27));
const namesFor = match => match.teams.map(seed => seed && bracket.roster[seed - 1]);
assert.deepEqual(namesFor(playable.find(match => match.code === 1)), ['IRC_TWILIGHT', 'RVA WHITE DRAGON']);
assert.deepEqual(namesFor(playable.find(match => match.code === 43)), ['IRC_HHFNS', 'RVA BLACKBULL']);
const first = playable.find(match => match.code === 1);
const saved = bracket.normalize({ ...bracket.defaults(), pdfDraw: true, winners: { [first.id]: first.teams[1] } });
assert.equal(saved.pdfDraw, true);
assert.equal(Object.keys(saved.winners).length, 1);
const restored = bracket.matches(saved.winners, saved.pdfDraw);
assert.deepEqual(namesFor(restored[1][0]), ['RVA WHITE DRAGON', 'NIAMUDIN']);
for (const column of bracket.matches({}, true)) {
  for (const match of column.filter(match => !match.bye)) {
    const current = bracket.matches(saved.winners, true)[match.round][match.index];
    assert.ok(current.teams.every(Boolean));
    saved.winners[current.id] = current.teams[0];
  }
}
assert.equal(Object.keys(bracket.normalize(saved).winners).length, 46);
console.log('PDF draw checks passed');
