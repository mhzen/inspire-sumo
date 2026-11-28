const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Bracket = require('./dist/model.js');
const MatchPlay = require('./dist/match.js');

class Element {
  constructor() { this.children = []; this.dataset = {}; }
  append(node) { this.children.push(node); }
  contains(node) { return this.children.some(child => child === node || child.contains(node)); }
  replaceChildren() { this.children = []; }
  find(id) {
    if (this.id === id) return this;
    for (const child of this.children) {
      const match = child.find(id);
      if (match) return match;
    }
  }
}

const root = new Element();
for (const id of ['live', 'bracket', 'arena-picker', 'result-cancel']) {
  const element = new Element();
  element.id = id;
  root.append(element);
}
const state = require('./dist/tournament.js').fresh(1);
let now = 1000;
const context = vm.createContext({
  state, Bracket, MatchPlay, allMatches: Bracket.arenaMatches, now: () => now, store: { canWrite: true },
  get: id => root.find(id), route: () => [1, 'display'], openArena: () => false,
  document: { createElement: () => new Element(), querySelectorAll: () => [] },
  window: { addEventListener() {} }, channel: null, setInterval() {}
});
vm.runInContext(fs.readFileSync('dist/live.js', 'utf8'), context);
const clock = () => root.find('projector-clock').textContent;
assert.equal(clock(), '00:00');

state.active = state.projected = '0-0';
state.games['0-0'] = MatchPlay.manualAction(MatchPlay.createManual(), 'clock', null, now);
vm.runInContext('drawLive()', context);
assert.equal(clock(), '01:00');
now = 11000;
vm.runInContext('tick()', context);
assert.equal(clock(), '00:50');

state.active = null;
MatchPlay.pauseManual(state.games['0-0'], now);
now = 21000;
vm.runInContext('drawLive(); tick()', context);
assert.equal(clock(), '00:50');

state.games['0-0'] = MatchPlay.finalizeManual(state.games['0-0'], 0, now);
state.winners['0-0'] = 1;
vm.runInContext('drawLive()', context);
assert.equal(clock(), '00:50');

state.games['0-0'].selected = 2;
state.games['0-0'].phases[1].score = [3, 1];
state.games['0-0'].phases[2].score = [2, 1];
vm.runInContext('drawLive()', context);
const stage = root.find('live').children.find(element => element.className === 'score-stage');
const scores = stage.children.filter(element => element.className === 'score-team')
  .map(team => team.children.find(element => element.className === 'round-score').textContent);
assert.deepEqual(scores, [5, 2]);
state.projected = '0-16';
state.games['0-16'] = MatchPlay.createManual();
vm.runInContext('drawLive(); tick()', context);
assert.equal(clock(), '00:00');
assert.equal(root.find('live').children[1].textContent, 'Menunggu pertandingan');
state.projected = '0-0';
delete state.winners['0-0'];
let timed = MatchPlay.createManual();
for (const [action, value, at] of [['select', 1, 0], ['clock', null, 0], ['timeout', null, 20000]]) {
  timed = MatchPlay.manualAction(timed, action, value, at);
}
state.games['0-0'] = timed;
now = 20000;
vm.runInContext('drawLive()', context);
assert.equal(clock(), '00:30');
assert.equal(root.find('projector-clock').dataset.timeout, 'true');
now = 32000;
vm.runInContext('tick()', context);
assert.equal(clock(), '00:18');
now = 50000;
vm.runInContext('tick()', context);
assert.equal(clock(), '00:40');
assert.equal(root.find('projector-clock').dataset.timeout, 'false');
console.log('Projector clock renders while waiting, running, paused and finished');
