const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Tournament = require('./dist/tournament.js');
const Bracket = require('./dist/model.js');
const MatchPlay = require('./dist/match.js');
const Store = require('./dist/store.js');
const workbook = require('./dist/workbook.js');

async function testStore() {
  const entries = new Map([['bracket-64-v1', 'arsip']]);
  let quotaExceeded = false;
  const storage = {
    getItem: key => entries.get(key) ?? null,
    setItem(key, value) {
      if (quotaExceeded) throw new Error('Quota exceeded');
      entries.set(key, value);
    }
  };
  let queue = Promise.resolve();
  const locks = {
    request(_key, callback) {
      const next = queue.then(callback);
      queue = next.catch(() => {});
      return next;
    }
  };
  const messages = [];
  const referee = Store(Tournament, storage, locks, { postMessage: key => messages.push(key) });
  const projector = Store(Tournament, storage, locks, null);
  const initial = referee.read();
  assert.equal(initial.pdfDraw, true);
  assert.equal(initial.names[0], 'IRC_TWILIGHT');
  assert.equal(initial.revision, 0);
  assert.equal(initial.active, null);
  await assert.rejects(referee.action('import', { value: { version: 1 } }, 0), /tidak valid/);
  assert.equal(entries.has(referee.key), false);
  await referee.action('activate', { matchId: '0-0' }, 0);
  const fields = { matchId: '0-0', action: 'select', value: 1 };
  const concurrent = await Promise.allSettled([referee.action('match', fields, 1),
    projector.action('match', fields, 1)]);
  assert.deepEqual(concurrent.map(result => result.status), ['fulfilled', 'rejected']);
  await referee.action('match', { ...fields, action: 'clock', value: undefined }, 2);
  const running = projector.read().games['0-0'].phases[1];
  assert.ok(running.deadline > Date.now());
  await referee.action('match', { ...fields, action: 'score', value: { side: 0, delta: 1 } }, 3);
  const released = await referee.action('deactivate', { matchId: '0-0' }, 4);
  assert.equal(released.active, null);
  assert.equal(released.projected, '0-0');
  assert.equal(released.games['0-0'].phases[1].deadline, null);
  assert.deepEqual(MatchPlay.scores(projector.read().games['0-0']), [1, 0]);
  assert.equal(messages.at(-1), referee.key);
  assert.equal(entries.get('bracket-64-v1'), 'arsip');
  assert.throws(() => Tournament.apply(Tournament.fresh(), { type: 'import', value: { ...Bracket.defaults(),
    games: { bogus: {} } } }, Date.now()), /tidak valid/);
  await assert.rejects(referee.action('import', { value: Bracket.defaults() }, 5), /berubah/);
  quotaExceeded = true;
  await assert.rejects(referee.action('activate', { matchId: '0-0' }, 5), /gagal disimpan/);
  assert.deepEqual(projector.read(), released);

  const renamed = { ...released, names: [...released.names] };
  renamed.names[0] = '=Tim <A>';
  const global = Tournament.exportRows(renamed, Date.now());
  const single = Tournament.exportRows(renamed, Date.now(), '0-0');
  assert.deepEqual(global, single);
  assert.deepEqual(single[0].slice(0, 5), ['Kode', 'Tim 1', 'Tim 2', 'Poin Tim 1', 'Poin Tim 2']);
  assert.equal(single[0].includes('Arena'), false);
  assert.equal(single[1].length, single[0].length);
  assert.equal(single[1][3], 1);
  const bytes = Buffer.from(workbook(single));
  assert.equal(bytes.readUInt32LE(), 0x04034b50);
  assert.match(bytes.toString(), /t="inlineStr"><is><t xml:space="preserve">=Tim &lt;A&gt;/);
  assert.doesNotMatch(bytes.toString(), /<f>/);

  const legacy = { ...Bracket.defaults(), active: '0-1', games: { '0-1': {
    ...MatchPlay.create(), phase: 'Round', rounds: [{ side: 0, reason: 'Robot ejected', elapsed: 15000 }],
    timer: { remaining: 40000, deadline: null }
  } } };
  quotaExceeded = false;
  entries.delete(referee.key);
  const imported = await referee.action('import', { value: legacy }, 0);
  assert.equal(imported.active, '0-1');
  assert.equal(imported.games['0-1'].phases[2].remaining, 40000);
  assert.deepEqual(MatchPlay.scores(imported.games['0-1']), [1, 0]);
}

async function testOffline() {
  const handlers = {};
  const scope = 'https://sumo.test/tournament/';
  const saved = new Map();
  const cache = {
    async addAll(requests) {
      for (const request of requests) {
        const file = request.url.slice(scope.length);
        saved.set(request.url, fs.readFileSync('dist/' + file));
      }
    },
    async match(request) { return saved.get(request.url ?? request); }
  };
  vm.runInNewContext(fs.readFileSync('dist/sw.js', 'utf8'), {
    self: { registration: { scope }, addEventListener(type, handler) { handlers[type] = handler; },
      skipWaiting() {} },
    caches: { open: async () => cache }, URL, Request,
    fetch() { throw new Error('Offline'); }
  });
  let result;
  handlers.install({ waitUntil(value) { result = value; } });
  await result;
  for (const file of ['index.html', 'workbook.js', 'tournament.js', 'store.js', 'orbit.webp', 'manifest.webmanifest']) {
    assert.ok(saved.has(scope + file));
  }
  handlers.fetch({ request: { url: scope, method: 'GET', mode: 'navigate' },
    respondWith(value) { result = value; } });
  assert.match((await result).toString(), /id="arena-picker"/);
}

async function testArenas() {
  const legacyKey = 'robot-sumo-turnamen-v1';
  const values = new Map([[legacyKey, 'hasil lama']]);
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const locks = { request: async (_key, run) => run() };
  const [one, two] = [1, 2].map(arena => Store(Tournament, storage, locks, null, arena));
  const save = (store, type, fields) => store.action(type, fields, store.read().revision);
  const match = (store, code) => Bracket.arenaMatches(store.read()).find(item => item.code === code);
  const arenaOneMatch = match(one, 1).id;
  const arenaTwoMatch = match(two, 29).id;
  await assert.rejects(save(one, 'activate', { matchId: arenaTwoMatch }), /tidak valid/);
  await assert.rejects(save(two, 'activate', { matchId: arenaOneMatch }), /tidak valid/);
  await assert.rejects(save(one, 'import', { value: Bracket.defaults() }), /tidak valid/);
  await Promise.all([[one, arenaOneMatch], [two, arenaTwoMatch]].map(async ([store, matchId]) => {
    await save(store, 'activate', { matchId });
    assert.deepEqual(MatchPlay.scores(store.read().games[matchId]), [0, 0]);
    await save(store, 'match', { matchId, action: 'select', value: 1 });
    await save(store, 'match', { matchId, action: 'clock' });
    await save(store, 'match', { matchId, action: 'score', value: { side: store === one ? 0 : 1, delta: 1 } });
  }));
  assert.equal(one.read().projected, arenaOneMatch);
  assert.equal(two.read().projected, arenaTwoMatch);
  for (const [store, code, scores] of [[one, 'M1', [1, 0]], [two, 'M29', [0, 1]]]) {
    assert.ok(store.read().games[store.read().active].phases[1].deadline);
    assert.deepEqual(Tournament.exportRows(store.read(), Date.now()).slice(1).map(row =>
      [row[0], ...row.slice(3, 5)]), [[code, ...scores]]);
  }
  assert.equal(Tournament.exportRows(one.read(), Date.now(), arenaTwoMatch), null);
  assert.equal(values.get(legacyKey), 'hasil lama');
  await save(one, 'deactivate', { matchId: arenaOneMatch });

  const semifinalTeams = [];
  for (const [code, sources] of [[23, [44, 45]], [24, [46, 47]]]) {
    const { id: matchId, teams } = match(one, code);
    assert.deepEqual(teams, [null, null]);
    await assert.rejects(save(one, 'activate', { matchId }), /tidak valid/);
    const feeders = Bracket.handoffFeeders(match(one, code));
    assert.deepEqual(feeders.map(feeder => feeder.code), sources);
    const initial = feeders.map(feeder => feeder.teams[0]);
    await assert.rejects(save(one, 'handoff', { matchId, value: initial.toReversed() }), /tidak valid/);
    await assert.rejects(save(two, 'handoff', { matchId, value: initial }), /tidak valid/);
    await save(one, 'handoff', { matchId, value: initial });
    const corrected = [feeders[0].teams[1], initial[1]];
    await save(one, 'handoff', { matchId, value: corrected });
    assert.deepEqual(match(one, code).teams, corrected);
    await save(one, 'activate', { matchId });
    await assert.rejects(save(one, 'handoff', { matchId, value: initial }), /berubah/);
    await save(one, 'finalize', { matchId, value: 0 });
    semifinalTeams.push(corrected[0]);
  }
  assert.deepEqual(match(one, 26).teams, semifinalTeams);

  const beforeReset = one.read();
  const otherArena = two.read();
  const reset = await save(one, 'reset-arena', {});
  assert.deepEqual(one.read(), { ...Tournament.fresh(1), revision: beforeReset.revision + 1 });
  assert.equal(reset.projected, null);
  assert.deepEqual(match(one, 23).teams, [null, null]);
  assert.equal(Tournament.exportRows(reset, Date.now()).length, 1);
  assert.deepEqual(two.read(), otherArena);
  assert.equal(values.get(legacyKey), 'hasil lama');
  await assert.rejects(one.action('activate', { matchId: arenaOneMatch }, beforeReset.revision), /berubah/);
  const restarted = await save(one, 'activate', { matchId: arenaOneMatch });
  assert.deepEqual(MatchPlay.scores(restarted.games[arenaOneMatch]), [0, 0]);
  await save(two, 'reset-arena', {});
  assert.deepEqual(one.read(), restarted);
  assert.equal(two.read().active, null);
}

function testTimeout() {
  const matchId = '0-0';
  let state = Tournament.apply(Tournament.fresh(1), { type: 'activate', matchId }, 1000);
  const run = (action, value, now) => { state = Tournament.apply(state, { type: 'match', matchId, action, value }, now); };
  run('select', 1, 1000);
  run('clock', null, 1000);
  run('timeout', null, 21000);
  run('score', { side: 0, delta: 1 }, 22000);
  assert.throws(() => run('clock', null, 22000), /berubah/);
  assert.throws(() => run('timeout', null, 22000), /berubah/);
  assert.equal(MatchPlay.timeoutLeft(MatchPlay.activeTimeout(state.games[matchId], 31000), 31000), 20000);
  assert.equal(MatchPlay.left(state.games[matchId].phases[1], 31000), 40000);
  run('end timeout', null, 31000);
  run('timeout', null, 31000);
  run('clock', null, 61000);
  const [header, row] = Tournament.exportRows(state, 102000, matchId);
  assert.deepEqual(MatchPlay.scores(state.games[matchId]), [1, 0]);
  assert.equal(row[header.indexOf('Total pertandingan (detik)')], 60);
  assert.equal(row[header.indexOf('Timeout (detik)')], 40);

  for (const phase of [0, 3]) {
    const game = MatchPlay.createManual();
    game.selected = phase;
    game.phases[phase].ended = true;
    game.timeouts = [{ side: 0, startedAt: 1000, finishedAt: 3000 }];
    const timeout = MatchPlay.manualAction(game, 'timeout', null, 4000);
    const finished = MatchPlay.finalizeManual(timeout, 0, 9000);
    assert.equal(MatchPlay.activeTimeout(finished, 9000), undefined);
    assert.equal(MatchPlay.timeoutElapsed(finished, 15000), 7000);
  }
}

(async () => {
  await testStore();
  await testArenas();
  testTimeout();
  await testOffline();
  console.log('Arena isolation and handoff, browser storage, tab locking, timeout, Excel and offline asset checks passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
