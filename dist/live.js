const live = get('live');
let ownsControls = false;
let releaseControls;
let requesting = false;
const route = () => location.hash.slice(1).split('/');
const matchLabels = {
  Calling: 'Pemanggilan', Preparation: 'Persiapan', Round: 'Ronde', Timeout: 'Jeda waktu',
  'Between rounds': 'Jeda antarronde', 'Extra time': 'Waktu tambahan',
  'Sudden death': 'Sudden death', Tiebreak: 'Penentuan pemenang', 'Match result': 'Hasil pertandingan',
  'Match complete': 'Pertandingan selesai', Ready: 'Siap',
  'Robot ejected': 'Robot lawan keluar arena', 'Stayed in arena': 'Bertahan di dalam arena',
  'Opponent motionless': 'Robot lawan tidak bergerak', 'Opponent passive': 'Robot lawan tidak berinteraksi',
  Regulation: 'Ronde reguler', 'Faster ejection': 'Waktu menjatuhkan tercepat',
  'Referee decision': 'Keputusan wasit'
};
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
  node.onclick = action;
  return node;
}

function changeMatch(id, update) {
  if (!ownsControls) return;
  if (saveChange(latest => {
    const match = allMatches(latest).find(item => item.id === id);
    return match?.teams.every(Boolean) ? update(latest, match) : null;
  })) drawLive();
  else if (!get('warning').hidden) drawLive();
}

function record(latest, match, winner, keepHistory) {
  if (match.id !== 'third') {
    latest.winners = Bracket.changeWinner(latest.winners, match, winner).next;
  } else latest.winners.third = winner;

  const before = new Map(allMatches(state).map(item => [item.id, item]));
  const affected = allMatches(latest).filter(item =>
    item.teams.some((team, i) => team !== before.get(item.id).teams[i]) &&
    (state.games[item.id] || state.winners[item.id]));
  if (!keepHistory && !confirm('Ubah pemenang dan hapus riwayat skor pertandingan ini?' +
    (affected.length ? '\nPertandingan yang juga dihapus: ' + affected.map(item => matchName(item)).join(', ') : ''))) return null;
  if (!keepHistory) delete latest.games[match.id];
  for (const item of affected) {
    delete latest.games[item.id];
    delete latest.winners[item.id];
    if (latest.active === item.id) latest.active = null;
  }
  return latest;
}

function matchName(match) {
  if (match.code) return 'M' + match.code + ' · ' + (match.id === 'third' ? 'Perebutan juara 3' :
    match.round === 0 ? 'Babak pendahuluan' : Bracket.rounds[match.round]);
  return match.id === 'third' ? 'Perebutan juara 3' : Bracket.rounds[match.round] + ' · Pertandingan ' + (match.index + 1);
}

function drawLive() {
  const [view, id] = route();
  const display = view === 'display';
  const referee = view === 'referee';
  live.hidden = !display && !referee;
  get('bracket').hidden = !live.hidden;
  if (live.hidden) {
    applyZoom(state.zoom / 100);
    render();
    return;
  }

  const focus = live.contains(document.activeElement) ? document.activeElement.textContent : '';
  live.replaceChildren();
  live.className = display ? 'projector' : 'referee';
  const bar = add(live, 'div', '', 'live-bar');
  const match = allMatches(state).find(item => item.id === (display ? state.active : id));
  const game = match && state.games[match.id];
  if (display) {
    add(bar, 'span', 'KRPY × INSPIRE 2026', 'eyebrow');
    button(bar, 'Layar penuh', async () => {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    });
  } else {
    const back = add(bar, 'a', 'Kembali ke bagan');
    back.href = '#';
    const link = add(bar, 'a', 'Buka tampilan proyektor');
    link.href = '#display';
    link.target = 'sumo-projector';
  }
  if (!get('warning').hidden && !display) add(live, 'p', get('warning').textContent, 'live-warning').setAttribute('role', 'alert');
  if (!match?.teams.every(Boolean)) {
    add(live, 'h1', display ? 'Menunggu pertandingan' : 'Pertandingan belum siap');
    return;
  }

  const heading = add(live, 'h1', 'Arena ' + (match.code >= 29 ? 2 : 1) + ' · ' + matchName(match));
  heading.tabIndex = -1;
  const names = match.teams.map(seed => state.names[seed - 1]);
  const editable = referee && ownsControls;
  if (referee && !editable) add(live, 'p', navigator.locks ?
    'Hanya dapat dilihat. Tutup jendela wasit lainnya, lalu buka kembali pertandingan ini.' :
    'Kontrol wasit memerlukan browser yang mendukung Web Locks. Buka aplikasi melalui localhost atau HTTPS.', 'live-warning');

  const act = (action, value) => changeMatch(match.id, (latest, current) => {
    if (latest.active !== match.id || current.winner || !latest.games[match.id]) return null;
    const previous = latest.games[match.id];
    const next = MatchPlay.act(previous, action, value, Date.now(), match.id === '5-0' ? 3 : 2);
    if (previous === next) return null;
    latest.games[match.id] = next;
    return latest;
  });

  const stage = add(live, 'section', '', 'score-stage');
  const scores = game ? MatchPlay.wins(game) : ['–', '–'];
  const isPlaying = game && ['Round', 'Extra time', 'Sudden death'].includes(game.phase);
  const canPoint = isPlaying && !game.point &&
    (game.phase === 'Sudden death' || (game.timer.deadline !== null && MatchPlay.left(game.timer, Date.now()) > 0));
  const liveControl = editable && state.active === id && !match.winner;
  const target = match.id === '5-0' ? 3 : 2;
  const activeCount = game?.count && [0, 1].includes(game.count.side) ? game.count : null;
  const clockPanel = document.createElement('div');
  clockPanel.className = 'clock-panel';
  stage.append(clockPanel);

  for (const [side, name] of names.entries()) {
    const team = add(stage, 'div', '', 'score-team');
    add(team, 'h2', name);
    add(team, 'strong', scores[side], 'round-score');
    add(team, 'span', 'Ronde dimenangkan', 'eyebrow');
    if (liveControl && isPlaying) {
      const award = button(team, '+1 poin', () => act('point', side), true);
      award.disabled = !canPoint;
      award.setAttribute('aria-label', 'Berikan 1 poin kepada ' + name);
      if (game.phase === 'Round' && canPoint) {
        const counts = add(team, 'div', '', 'penalty-controls');
        if (!activeCount) {
          button(counts, 'Tidak bergerak · 10 dtk', () => act('count', { side, seconds: 10 }));
          button(counts, 'Tanpa interaksi · 15 dtk', () => act('count', { side, seconds: 15 }));
        } else if (activeCount.side === side) {
          add(counts, 'span', activeCount.seconds === 10 ? 'Tidak bergerak' : 'Tanpa interaksi');
          add(counts, 'strong', '').id = 'inactivity-count';
          add(counts, 'span', '', 'count-status').id = 'count-status';
          get('count-status').setAttribute('role', 'status');
          const penalty = button(counts, 'Beri poin ke ' + names[1 - side], () => act('penalty'), true);
          penalty.id = 'penalty-point';
          penalty.hidden = true;
          button(counts, 'Batalkan hitungan', () => act('count', null));
        }
      }
    }
    if (liveControl && game?.phase === 'Between rounds') {
      if (MatchPlay.needsTimeoutTeam(game)) {
        button(team, 'Catat sebagai pemohon sebelumnya', () => act('timeout team', side));
      } else {
        const available = MatchPlay.canTimeout(game, side);
        add(team, 'p', available ? 'Timeout tersedia' : 'Timeout sudah dipakai');
        if (available) button(team, 'Setujui timeout untuk ' + name, () => act('timeout', side));
      }
    }
  }
  const phase = match.winner ? 'Match complete' : game?.phase ?? 'Ready';
  add(clockPanel, 'p', matchLabels[phase] + (phase === 'Round' ? ' ' + (game.rounds.length + 1) : ''), 'eyebrow');
  if (phase === 'Timeout') add(clockPanel, 'p',
    [0, 1].includes(game.timeoutSide) ? 'Diminta oleh ' + names[game.timeoutSide] : 'Pemohon belum dicatat');
  if (match.winner) add(clockPanel, 'strong', names[match.teams.indexOf(match.winner)] + ' menang', 'result');
  else if (game) {
    const clock = add(clockPanel, 'strong', '', 'clock');
    clock.id = 'match-clock';
    clock.dataset.match = match.id;
    add(clockPanel, 'span', '').id = 'clock-status';
    if (game.timer.deadline !== null && !MatchPlay.left(game.timer, Date.now())) clock.dataset.expired = 'true';
    if (game.timer.deadline === null && game.timer.remaining > 0 && game.timer.remaining < (phase === 'Timeout' ? 30000 : 60000) &&
        !game.point && ['Calling', 'Preparation', 'Round', 'Timeout', 'Extra time'].includes(phase)) {
      add(clockPanel, 'span', 'Dijeda');
    }
  }

  if (referee && !match.winner && editable && state.active !== id) {
    const busy = allMatches(state).some(item => item.id === state.active && !item.winner);
    const activate = button(clockPanel, busy ? 'Pertandingan lain sedang aktif' : 'Aktifkan pertandingan', () => changeMatch(id, latest => {
      if (allMatches(latest).some(item => item.id === latest.active && !item.winner)) return null;
      latest.active = id;
      latest.games[id] ??= MatchPlay.create();
      return latest;
    }), true);
    activate.disabled = busy;
  }
  if (liveControl && game) {
    const remaining = MatchPlay.left(game.timer, Date.now());
    const adjustable = phase === 'Calling' || phase === 'Preparation';
    const controls = adjustable ? add(clockPanel, 'div', '', 'clock-controls') : clockPanel;
    if (['Calling', 'Preparation', 'Round', 'Timeout', 'Extra time'].includes(phase) && remaining && !game.point) {
      button(controls, game.timer.deadline !== null ? 'Jeda' : remaining < (phase === 'Timeout' ? 30000 : 60000) ? 'Lanjutkan' : 'Mulai',
        () => act('clock'), true);
    }
    if (adjustable) {
      const adjust = (action, prompt) => {
        if (game.timer.deadline === null || !MatchPlay.left(game.timer, Date.now()) || confirm(prompt)) act(action);
      };
      button(controls, 'Atur ulang ke 1:00', () => adjust('reset clock', 'Atur ulang timer yang sedang berjalan ke 1:00?'));
      button(controls, 'Lewati ke 0:00', () => adjust('skip clock', 'Hentikan timer yang sedang berjalan dan lewati ke 0:00?'));
    }
    if (game.point) {
      const pending = add(clockPanel, 'div', '', 'point-review');
      add(pending, 'strong', '+1 untuk ' + names[game.point.side] + ' · Menunggu pengesahan');
      if (Number.isFinite(game.point.elapsed)) add(pending, 'span', 'Waktu poin ' + (game.point.elapsed / 1000).toFixed(2) + ' dtk');
      const reasons = MatchPlay.pointReasons(phase);
      if (!game.point.reason || reasons.includes(game.point.reason)) {
        const label = add(pending, 'label', 'Alasan poin');
        const choice = add(label, 'select', '');
        const placeholder = add(choice, 'option', 'Pilih alasan poin');
        placeholder.value = '';
        placeholder.disabled = true;
        for (const reason of reasons) add(choice, 'option', matchLabels[reason]).value = reason;
        choice.value = game.point.reason ?? '';
        choice.onchange = () => act('reason', choice.value);
      } else add(pending, 'span', matchLabels[game.point.reason] ?? game.point.reason);
      button(pending, 'Sahkan poin dan akhiri ronde', () => act('confirm'), true).disabled = !game.point.reason;
      button(pending, 'Batalkan poin', () => act('undo'));
    } else if (phase === 'Round' && !remaining) {
      button(clockPanel, 'Sahkan ronde tanpa poin', () => act('confirm'), true);
    }
    const next = { Calling: 'Lanjut ke persiapan', Preparation: 'Lanjut ke ronde', Timeout: 'Akhiri jeda waktu', 'Extra time': 'Lanjut ke sudden death' }[phase];
    if (next && !remaining && !game.point) button(clockPanel, next, () => act('next'), true);
    if (phase === 'Between rounds') {
      button(clockPanel, 'Siapkan ronde berikutnya', () => act('next'), true);
      if (MatchPlay.needsTimeoutTeam(game)) add(clockPanel, 'p', 'Timeout lama sudah dipakai. Catat tim pemohon untuk memulihkan jatah tim lainnya.');
    }
    if (phase === 'Tiebreak') {
      const { times: fastest, winner } = MatchPlay.tiebreak(game, target);
      for (const [side, name] of names.entries()) add(clockPanel, 'p', name + ' · ' +
        (Number.isFinite(fastest[side]) ? (fastest[side] / 1000).toFixed(2) + ' s' : 'Belum ada waktu menjatuhkan'));
      if (winner !== null) {
        button(clockPanel, 'Sahkan tim tercepat: ' + names[winner], () => act('time winner', winner), true);
      } else button(clockPanel, 'Siapkan waktu tambahan', () => act('extra'), true);
    }
    if (phase === 'Sudden death' && !game.point) {
      button(clockPanel, 'Akhiri sudden death tanpa pemenang', () => {
        if (confirm('Akhiri sudden death dan lanjut ke keputusan wasit?')) act('end sudden death');
      });
    }
    if (phase === 'Referee decision') {
      for (const [side, name] of names.entries()) {
        button(clockPanel, 'Keputusan wasit: ' + name, () => {
          if (confirm('Sahkan pemenang berdasarkan keputusan wasit?')) act('referee winner', side);
        });
      }
    }
    if (game.decision) {
      add(clockPanel, 'p', names[game.decision.side] + ' menang · ' + (matchLabels[game.decision.method] ?? game.decision.method));
      button(clockPanel, 'Sahkan hasil pertandingan', () => changeMatch(id, (latest, current) => {
        const decision = latest.games[id]?.decision;
        return current.winner || latest.active !== id || !decision ? null :
          record(latest, current, current.teams[decision.side], true);
      }), true);
    }
  }

  if (referee && game?.rounds.length) {
    const history = add(live, 'details', '');
    add(history, 'summary', 'Riwayat ronde');
    if (game.decision) add(history, 'p', 'Penentuan pemenang · ' + (matchLabels[game.decision.method] ?? game.decision.method));
    const list = add(history, 'ol', '');
    for (const point of game.rounds) add(list, 'li', point ?
      names[point.side] + ' · ' + (matchLabels[point.reason] ?? point.reason) + ' · ' + (point.elapsed / 1000).toFixed(2) + ' s' : 'Tanpa poin');
  }
  if (editable && match.winner) {
    if (!game) add(live, 'p', 'Hasil tercatat tanpa skor.');
    const other = match.teams.find(seed => seed !== match.winner);
    button(live, 'Ubah pemenang menjadi ' + state.names[other - 1], () =>
      changeMatch(id, (latest, current) => record(latest, current, other, false)));
  }
  tick();
  if (focus) {
    const previous = [...live.querySelectorAll('button, a')].find(node => !node.disabled && node.textContent === focus);
    (previous ?? heading).focus({ preventScroll: true });
  }
}

function tick() {
  const clock = get('match-clock');
  const game = state.games[clock?.dataset.match];
  if (!clock || !game) return;
  const remaining = MatchPlay.left(game.timer, Date.now());
  if (!remaining && game.timer.deadline !== null && clock.dataset.expired !== 'true') {
    clock.dataset.expired = 'true';
    drawLive();
    return;
  }
  clock.textContent = game.phase === 'Sudden death' ? 'Tanpa batas waktu' :
    ['Between rounds', 'Tiebreak', 'Referee decision', 'Match result'].includes(game.phase) ? '—' : time(remaining);
  if (!remaining && game.timer.deadline !== null) clock.textContent = '00:00';
  const status = get('clock-status');
  if (status && !remaining) {
    if (game.timer.deadline !== null) status.textContent = 'Waktu habis';
    else if (['Calling', 'Preparation'].includes(game.phase)) status.textContent = 'Timer dilewati';
  }
  const count = get('inactivity-count');
  if (count && game.count) {
    const elapsed = Math.floor((Date.now() - game.count.started) / 1000);
    const complete = elapsed >= game.count.seconds;
    count.textContent = Math.min(elapsed, game.count.seconds) + ' / ' + game.count.seconds + ' dtk';
    const message = complete ? 'Hitungan selesai' : elapsed >= 10 ? 'Beri peringatan verbal' : '';
    const status = get('count-status');
    if (status.textContent !== message) status.textContent = message;
    get('penalty-point').hidden = !complete;
  }
}

function navigate() {
  if (route()[0] === 'referee' && navigator.locks && !ownsControls && !requesting) {
    requesting = true;
    navigator.locks.request('sumo-referee', { ifAvailable: true }, async lock => {
      if (!lock || route()[0] !== 'referee') return;
      ownsControls = true;
      try { await new Promise(resolve => { releaseControls = resolve; drawLive(); }); }
      finally { ownsControls = false; releaseControls = null; }
    }).finally(() => { requesting = false; });
  } else if (route()[0] !== 'referee') {
    ownsControls = false;
    releaseControls?.();
  }
  drawLive();
}

function refresh() {
  try {
    const next = readState();
    if (JSON.stringify(next) === JSON.stringify(state)) return;
    state = next;
    drawLive();
  } catch {
    warn('Data bagan tersimpan tidak dapat dibaca.');
  }
}

channel?.addEventListener('message', refresh);
window.addEventListener('storage', event => { if (event.key === key || event.key === null) refresh(); });
window.addEventListener('hashchange', navigate);
setInterval(tick, 150);
navigate();
