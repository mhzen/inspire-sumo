const live = get('live');
const time = ms => {
  const seconds = Math.ceil(ms / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
};

function add(parent, tag, label, className) {
  const node = document.createElement(tag);
  node.textContent = label;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

function button(parent, label, action, primary = false) {
  const node = add(parent, 'button', label, primary ? 'primary' : '');
  node.type = 'button';
  node.onclick = action;
  return node;
}

function matchName(match) {
  if (match.id === 'third') return 'M27 · Perebutan juara 3';
  const round = Bracket.rounds[match.round];
  return state.pdfDraw ? Bracket.codeFor(match, true) + ' · ' + round : round + ' · Pertandingan ' + (match.index + 1);
}

function link(parent, label, href) {
  const anchor = add(parent, 'a', label);
  anchor.href = href;
  return anchor;
}

function projectorLink(parent) {
  link(parent, 'Buka proyektor', arenaLink('display')).target = 'sumo-projector-' + state.arena;
}

function drawProjector(bar, match) {
  add(bar, 'span', 'ARENA ' + state.arena + ' · KRPY × INSPIRE 2026', 'eyebrow');
  button(bar, 'Layar penuh', async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  });
  add(live, 'h1', match ? matchName(match) : 'Menunggu pertandingan');
  const stage = add(live, 'section', '', 'score-stage');
  const panel = add(stage, 'div', '', 'clock-panel');
  const game = match && state.games[match.id];
  const phase = game?.mode === 'manual' ? game.phases[game.selected] : null;
  const timeout = MatchPlay.activeTimeout(game, now());
  add(panel, 'p', match?.winner ? 'Pertandingan selesai' :
    timeout ? 'Timeout' :
      phase ? MatchPlay.labels[game.selected] : 'Timer pertandingan', 'eyebrow');
  const reading = timeout ? MatchPlay.timeoutLeft(timeout, now()) : phase ? MatchPlay.left(phase, now()) : 0;
  const clock = add(panel, 'strong', time(reading), 'clock');
  clock.id = 'projector-clock';
  clock.dataset.timeout = String(Boolean(timeout));
  if (match?.winner) add(panel, 'strong', state.names[match.winner - 1] + ' menang', 'result');
  if (!match?.teams.every(Boolean)) return;
  const score = game ? MatchPlay.scores(game) : match.winner ? ['–', '–'] : [0, 0];
  for (const [side, seed] of match.teams.entries()) {
    const team = add(stage, 'div', '', 'score-team');
    add(team, 'h2', state.names[seed - 1]);
    add(team, 'strong', score[side], 'round-score');
    add(team, 'span', 'Skor pertandingan', 'eyebrow');
  }
}

function drawCurrentMatch() {
  const board = get('current-match');
  board.hidden = false;
  board.replaceChildren();
  const matches = allMatches(state);
  const match = matches.find(item => item.id === state.active);
  const game = match && state.games[match.id];
  const info = add(board, 'div', '');
  add(info, 'h2', match && !match.winner ? 'Pertandingan terpilih' : match ? 'Pertandingan terakhir' : 'Belum ada pertandingan terpilih');
  add(info, 'p', match ? matchName(match) + ' · ' + match.teams.map(seed => state.names[seed - 1]).join(' vs. ') :
    'Pilih pertandingan yang siap di bagan.');
  if (game?.mode === 'manual' && !match.winner) {
    const timeout = MatchPlay.activeTimeout(game, now());
    const label = timeout ? 'Timeout' : MatchPlay.labels[game.selected];
    add(info, 'p', label + ' · ' + MatchPlay.scores(game).join('–'));
    const clock = add(info, 'strong', '');
    clock.dataset.clockMatch = match.id;
    clock.dataset.timeout = String(Boolean(timeout));
  }
  const ready = match && !match.winner ? match :
    matches.find(item => !item.winner && !item.bye && item.teams.every(Boolean));
  const links = add(board, 'div', '', 'match-links');
  if (ready || match) link(links, 'Buka tampilan wasit', arenaLink('referee', (ready ?? match).id));
  projectorLink(links);
  if (match && !match.winner) {
    button(links, 'Lepas pilihan', () => action('deactivate', { matchId: match.id })).disabled = !editableStorage();
  }
}

function drawHandoffResults() {
  get('handoff-results').hidden = state.arena !== 2;
  if (state.arena !== 2) return;
  const matches = allMatches(state).filter(match => match.code >= 44);
  const complete = matches.filter(match => match.winner).length;
  get('handoff-summary').textContent = 'Pemenang untuk Arena 1 · ' + complete + '/' + matches.length;
  const winners = get('handoff-winners');
  winners.replaceChildren();
  for (const match of matches) {
    add(winners, 'dt', Bracket.codeFor(match, true));
    add(winners, 'dd', match.winner ? state.names[match.winner - 1] : 'Belum ada pemenang');
  }
}

function inlineClock(panel, remaining, act) {
  const clock = button(panel, time(remaining), () => {
    clock.hidden = true;
    hint.hidden = true;
    form.hidden = false;
    input.focus();
    input.select();
  });
  clock.className = 'clock clock-edit';
  clock.dataset.control = 'clock-face';
  clock.setAttribute('aria-label', 'Edit timer, ' + time(remaining));
  const hint = add(panel, 'small', 'Klik angka untuk atur detik');
  const form = add(panel, 'form', '', 'inline-clock');
  form.hidden = true;
  const input = add(form, 'input', '');
  input.type = 'text';
  input.maxLength = 5;
  input.required = true;
  const seconds = String(Math.ceil(remaining / 1000));
  input.value = seconds;
  input.inputMode = 'numeric';
  input.dataset.control = 'clock-face';
  input.setAttribute('aria-label', 'Durasi timer dalam detik');
  add(form, 'span', 'detik');
  const error = add(form, 'small', '');
  error.setAttribute('role', 'status');
  const controls = add(form, 'div', '', 'clock-controls');
  add(controls, 'button', 'Simpan', 'primary');
  const cancel = () => {
    form.hidden = true;
    clock.hidden = hint.hidden = false;
    input.value = seconds;
    error.textContent = '';
    clock.focus();
  };
  button(controls, 'Batal', cancel);
  form.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); cancel(); }
  });
  input.oninput = () => { error.textContent = ''; };
  form.onsubmit = async event => {
    event.preventDefault();
    const duration = MatchPlay.parseTime(input.value);
    if (duration === null) {
      error.textContent = 'Masukkan durasi antara 1 dan 3599 detik.';
      input.focus();
      return;
    }
    await act('duration', duration);
  };
  return clock;
}

function history(parent, game, names) {
  const rounds = game.mode === 'manual' ? game.history?.rounds : game.rounds;
  if (!rounds?.length) return;
  const details = add(parent, 'details', '');
  add(details, 'summary', 'Riwayat format lama');
  const list = add(details, 'ol', '');
  for (const point of rounds) add(list, 'li', point ? names[point.side] + ' · 1 poin' : 'Tanpa poin');
  return details;
}

function confirmResult(match, game, names) {
  const dialog = get('result-dialog');
  const summary = get('result-summary');
  const form = get('result-form');
  const winner = get('result-winner');
  const submit = get('result-submit');
  const revision = state.revision;
  summary.replaceChildren();
  for (const [i, phase] of game.phases.slice(1).entries()) {
    add(summary, 'p', MatchPlay.labels[i + 1] + ' · ' + phase.score.join('–') + ' · ' + time(MatchPlay.elapsed(phase, now())));
  }
  const [a, b] = MatchPlay.scores(game);
  add(summary, 'p', 'Skor akhir · ' + a + '–' + b);
  const manual = game.manualWinner || a === b;
  if (game.manualWinner) {
    const details = history(summary, game, names);
    if (details) details.open = true;
  }
  winner.replaceChildren();
  add(winner, 'option', 'Pilih pemenang').value = '';
  for (const [i, name] of names.entries()) add(winner, 'option', name).value = i;
  winner.value = manual ? '' : String(a > b ? 0 : 1);
  winner.disabled = !manual;
  submit.disabled = manual;
  winner.onchange = () => { submit.disabled = winner.value === ''; };
  form.onsubmit = async event => {
    event.preventDefault();
    if (winner.value === '') return;
    const value = Number(winner.value);
    dialog.close();
    await action('finalize', { matchId: match.id, value, expectedRevision: revision });
  };
  dialog.showModal();
}

function drawLive() {
  const [arena, view, id] = route();
  const changedArena = openArena(arena);
  const display = view === 'display';
  get('arena-picker').hidden = Boolean(arena);
  live.hidden = !arena || (!display && view !== 'referee');
  get('bracket').hidden = !arena || !live.hidden;
  if (!arena) {
    live.replaceChildren();
    return;
  }
  if (live.hidden) {
    live.replaceChildren();
    drawCurrentMatch();
    drawHandoffResults();
    applyZoom(state.zoom / 100);
    render();
    if (changedArena) viewport.scrollTo(0, 0);
    tick();
    return;
  }

  const focused = live.contains(document.activeElement) ? document.activeElement : null;
  const focusKey = focused?.dataset.control;
  live.replaceChildren();
  live.className = display ? 'projector' : 'referee';
  const bar = add(live, 'div', '', 'live-bar');
  const projected = state.projected ?? state.active;
  const match = allMatches(state).find(item => item.id === (display ? projected : id));
  if (display) return drawProjector(bar, match);
  link(bar, 'Kembali ke bagan', arenaLink());
  add(bar, 'span', 'ARENA ' + arena, 'eyebrow');
  projectorLink(bar);
  if (match?.teams.every(Boolean)) button(bar, 'Ekspor Excel', () => downloadExcel(match.id));
  if (!get('warning').hidden) add(live, 'p', get('warning').textContent, 'live-warning').setAttribute('role', 'alert');
  if (!match?.teams.every(Boolean)) {
    add(live, 'h1', match ? 'Pertandingan belum siap' : 'Pertandingan tidak tersedia di Arena ' + arena);
    return;
  }

  add(live, 'h1', matchName(match));
  const game = state.games[match.id];
  const manual = game?.mode === 'manual';
  const phase = manual ? game.phases[game.selected] : null;
  const timeout = MatchPlay.activeTimeout(game, now());
  const names = match.teams.map(seed => state.names[seed - 1]);
  const scores = game ? MatchPlay.scores(game) : match.winner ? ['–', '–'] : [0, 0];
  const editable = editableStorage() && !match.winner;
  const active = state.active === id;
  const control = editable && active && manual;
  const act = (name, value) => action('match', { matchId: id, action: name, value });
  if (manual && !match.winner) {
    const phases = add(live, 'div', '', 'phase-select');
    phases.setAttribute('role', 'group');
    phases.setAttribute('aria-label', 'Fase pertandingan');
    for (const [index, label] of MatchPlay.labels.entries()) {
      const choice = button(phases, label, () => act('select', index),
        index === game.selected);
      choice.setAttribute('aria-pressed', String(index === game.selected));
      choice.dataset.control = 'phase-' + index;
      choice.disabled = !control;
    }
  }
  const stage = add(live, 'section', '', 'score-stage');
  const clockPanel = add(stage, 'div', '', 'clock-panel');
  add(clockPanel, 'p', match.winner ? 'Pertandingan selesai' :
    timeout ? 'Timeout' : manual ? MatchPlay.labels[game.selected] : 'Siap', 'eyebrow');
  if (match.winner) {
    add(clockPanel, 'strong', state.names[match.winner - 1] + ' menang', 'result');
  } else if (timeout) {
    const clock = add(clockPanel, 'strong', '', 'clock');
    clock.dataset.clockMatch = match.id;
    clock.dataset.timeout = 'true';
    if (control) button(clockPanel, 'Akhiri timeout', () => act('end timeout'), true).dataset.control = 'timeout';
  } else if (phase) {
    const remaining = MatchPlay.left(phase, now());
    const running = phase.deadline !== null && remaining > 0;
    const clock = control && !running ? inlineClock(clockPanel, remaining, act) : add(clockPanel, 'strong', '', 'clock');
    clock.dataset.clockMatch = match.id;
    add(clockPanel, 'span', '').id = 'clock-status';
    if (control) {
      const controls = add(clockPanel, 'div', '', 'clock-controls');
      const toggle = button(controls, running ? 'Jeda' : remaining < phase.duration ? 'Lanjutkan' : 'Mulai', () => act('clock'), true);
      toggle.dataset.control = 'clock';
      toggle.disabled = remaining === 0;
      button(controls, 'Timeout', () => act('timeout')).dataset.control = 'timeout';
      button(controls, 'Reset', () => act('reset clock')).dataset.control = 'reset';
    }
  }
  if (editable && !active) {
    const current = allMatches(state).find(item => item.id === state.active);
    const busy = current && !current.winner;
    button(clockPanel, busy ? 'Pindah ke pertandingan ini' : game ? 'Lanjutkan pertandingan' : 'Aktifkan pertandingan', () => {
      if (!busy || confirm('Jeda timer pertandingan aktif dan pindah ke pertandingan ini?')) {
        return action('activate', { matchId: id, value: state.active });
      }
    }, true);
  }

  for (const [side, name] of names.entries()) {
    const team = add(stage, 'div', '', 'score-team');
    add(team, 'h2', name);
    const score = scores[side];
    add(team, 'strong', score, 'round-score');
    add(team, 'span', 'Skor pertandingan', 'eyebrow');
    if (control && phase.score) {
      const controls = add(team, 'div', '', 'score-controls');
      for (const delta of [1, -1]) {
        const scoreButton = button(controls, delta > 0 ? '+1' : '−1', () => act('score', { side, delta }), delta > 0);
        scoreButton.setAttribute('aria-label', (delta > 0 ? 'Tambah' : 'Kurangi') + ' 1 poin untuk ' + name);
        scoreButton.dataset.control = 'score-' + side + '-' + delta;
        scoreButton.disabled = delta < 0 && score === 0;
      }
    }
  }

  if (game) {
    if (manual) {
      const strip = add(live, 'div', '', 'result-strip');
      if (control) button(strip, 'Sahkan hasil', () => confirmResult(match, game, names), true);
    }
    history(live, game, names);
  }
  if (editableStorage() && match.winner) {
    const other = match.teams.find(seed => seed !== match.winner);
    button(live, 'Ubah pemenang menjadi ' + state.names[other - 1], () => {
      if (confirm('Ubah pemenang dan hapus hasil pertandingan yang terpengaruh?')) {
        return action('correct', { matchId: id });
      }
    });
  }
  if (focusKey) {
    [...live.querySelectorAll('[data-control]')].find(node => node.dataset.control === focusKey && !node.disabled)
      ?.focus({ preventScroll: true });
  }
  tick();
}

function tick() {
  const timestamp = now();
  const projectorClock = get('projector-clock');
  if (projectorClock) {
    const projected = allMatches(state).find(match => match.id === (state.projected ?? state.active));
    const game = projected && state.games[projected.id];
    const phase = game?.mode === 'manual' ? game.phases[game.selected] : null;
    const timeout = MatchPlay.activeTimeout(game, timestamp);
    if (projectorClock.dataset.timeout !== String(Boolean(timeout))) return drawLive();
    const reading = time(timeout ? MatchPlay.timeoutLeft(timeout, timestamp) : phase ? MatchPlay.left(phase, timestamp) : 0);
    if (projectorClock.textContent !== reading) projectorClock.textContent = reading;
  }
  for (const clock of document.querySelectorAll('[data-clock-match]')) {
    if (clock.closest('main[hidden]')) continue;
    const game = state.games[clock.dataset.clockMatch];
    const phase = game?.phases[game.selected];
    if (!phase) continue;
    const timeout = MatchPlay.activeTimeout(game, timestamp);
    if ((clock.dataset.timeout === 'true') !== Boolean(timeout)) return drawLive();
    if (timeout) {
      clock.textContent = time(MatchPlay.timeoutLeft(timeout, timestamp));
      continue;
    }
    const remaining = MatchPlay.left(phase, timestamp);
    clock.textContent = time(remaining);
    const status = live.contains(clock) ? get('clock-status') : null;
    if (status) {
      status.textContent = !remaining ? 'Waktu habis' : phase.deadline !== null ? 'Berjalan' :
        remaining === phase.duration ? 'Siap' : 'Dijeda';
      if (phase.deadline !== null && !remaining && !clock.dataset.expired) {
        clock.dataset.expired = 'true';
        if (live.querySelector('[data-control="clock"]:not(:disabled)')) drawLive();
      }
    }
  }
}

function refresh() {
  if (!store) return;
  try {
    const latest = store.read();
    if (storageReadable && latest.revision === state.revision) return;
    state = latest;
    storageReadable = true;
    loadZoom();
    drawLive();
  } catch {
    storageReadable = false;
    warn('Data turnamen tersimpan tidak dapat dibaca.');
    drawLive();
  }
}

window.addEventListener('hashchange', () => {
  for (const id of ['handoff-dialog', 'result-dialog']) {
    if (get(id).open) get(id).close();
  }
  drawLive();
});
channel?.addEventListener('message', event => { if (event.data === store?.key) refresh(); });
window.addEventListener('storage', event => { if (event.key === store?.key || event.key === null) refresh(); });
get('result-cancel').onclick = () => get('result-dialog').close();
drawLive();
setInterval(tick, 150);
