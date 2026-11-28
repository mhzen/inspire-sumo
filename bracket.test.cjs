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
const fs = require('node:fs');
const vm = require('node:vm');
const Tournament = require('./dist/tournament.js');
class Element {
  constructor() {
    this.children = [];
    this.style = {};
    this.dataset = {};
    this.classList = { add() {}, toggle() {} };
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener() {}
  setAttribute() {}
  find(id) {
    return this.id === id ? this : this.children.map(child => child.find(id)).find(Boolean);
  }
}

const html = fs.readFileSync('dist/index.html', 'utf8');
const root = new Element();
for (const [, id] of html.matchAll(/id="([^"]+)"/g)) {
  const element = new Element();
  element.id = id;
  root.append(element);
}
const get = id => root.find(id);
const previous = Tournament.fresh();
previous.names[0] = 'Tim hasil edit';
previous.assignments = { '0-0:0': null, '5-0:1': 1 };
const context = vm.createContext({
  Bracket: bracket, MatchPlay: require('./dist/match.js'), Tournament,
  Store: require('./dist/store.js'), navigator: { locks: {} },
  localStorage: { getItem: key => key === 'robot-sumo-turnamen-v1' ? JSON.stringify(previous) : null,
    setItem() { throw new Error('Rendering should not write tournament data'); } },
  document: { createElement: () => new Element(), createDocumentFragment: () => new Element(),
    getElementById: get, querySelectorAll: () => [] },
  location: { hash: '' }
});
vm.runInContext(fs.readFileSync('dist/app.js', 'utf8'), context);
vm.runInContext('openArena(1); render()', context);
assert.equal(get('round-buttons').children.length, 6);
assert.match(get('round-buttons').children[0].textContent, /^64 Besar/);
assert.match(get('round-buttons').children[5].textContent, /^Final/);
assert.equal(get('edit'), undefined);
assert.equal(get('set-default'), undefined);
assert.equal(get('team-5-0-1').children[1].textContent, 'Menunggu pemenang');
assert.equal(get('team-0-0-0').children[1].textContent, 'IRC_TWILIGHT');
assert.equal(get('team-0-0-1').children[1].textContent, 'RVA WHITE DRAGON');
assert.equal(get('team-0-16-0'), undefined);
assert.equal(get('handoff-3-2').textContent, 'Isi peserta');
assert.equal(get('board').children[0].children.filter(item => item.className === 'match').length, 28);
const firstCard = get('board').children[0].children.find(element => element.find('team-0-0-0'));
assert.ok(parseInt(firstCard.style.top, 10) - 15 > 16 + 22 + 20);
const team = get('team-0-2-0');
assert.equal(team.ondragstart, undefined);
team.onclick();
assert.equal(context.location.hash, '#arena/1/referee/0-2');
context.location.hash = '#arena/2';
vm.runInContext('openArena(route()[0]); render(); applyZoom(1)', context);
assert.equal(get('team-0-0-0'), undefined);
assert.ok(get('team-0-16-0'));
assert.equal(get('board').children[0].children.filter(item => item.className === 'match').length, 19);
assert.deepEqual(get('round-buttons').children.map(item => item.disabled), [false, false, false, true, true, true]);
const arenaTwoCard = get('board').children[0].children.find(element => element.find('team-0-16-0'));
assert.equal(arenaTwoCard.style.top, firstCard.style.top);
console.log('Arena brackets show only their own matches and keep all round controls');
