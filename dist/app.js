const get = id => document.getElementById(id);
const key = 'bracket-64-v1';
function readState() {
  const saved = JSON.parse(localStorage.getItem(key));
  const normalized = Bracket.normalize(saved);
  if (saved?.winners?.third && allMatches(normalized).at(-1).teams.includes(saved.winners.third)) normalized.winners.third = saved.winners.third;
  return { ...normalized, games: saved?.games ?? {}, active: saved?.active ?? null };
}
let state = { ...Bracket.defaults(), games: {}, active: null };
try { state = readState(); } catch { warn('Data bagan tersimpan tidak dapat dibaca.'); }
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(key) : null;

function allMatches(snapshot) {
  const columns = Bracket.matches(snapshot.winners, snapshot.pdfDraw);
  const teams = columns[4].map(match => match.winner && match.teams.find(seed => seed !== match.winner));
  return [...columns.flat(), { id: 'third', round: 5, index: 0, teams, code: snapshot.pdfDraw ? 27 : null,
    winner: teams.includes(snapshot.winners.third) && teams.every(Boolean) ? snapshot.winners.third : null }];
}

function saveChange(update) {
  try {
    const next = update(readState());
    if (!next) return false;
    localStorage.setItem(key, JSON.stringify(next));
    state = next;
    warn('');
  } catch {
    warn('Perubahan gagal disimpan. Aplikasi masih menggunakan data terakhir yang tersimpan.');
    return false;
  }
  channel?.postMessage('updated');
  return true;
}

function warn(message) {
  get('warning').textContent = message;
  get('warning').hidden = !message;
}

const viewport = get('viewport');
const board = get('board');
const surface = get('surface');
let pan;
let suppressPanClick = false;

surface.addEventListener('pointerdown', event => {
  suppressPanClick = false;
  if (!event.isPrimary || event.button !== 0 || event.pointerType === 'touch') return;
  pan = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    left: viewport.scrollLeft,
    top: viewport.scrollTop
  };
});

viewport.addEventListener('pointermove', event => {
  if (pan?.id !== event.pointerId) return;
  const dx = event.clientX - pan.x;
  const dy = event.clientY - pan.y;
  if (!suppressPanClick) {
    if (Math.hypot(dx, dy) < 5) return;
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add('panning');
    suppressPanClick = true;
  }
  viewport.scrollLeft = pan.left - dx;
  viewport.scrollTop = pan.top - dy;
});

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
  viewport.addEventListener(type, event => {
    if (pan?.id !== event.pointerId) return;
    if (type === 'lostpointercapture' && event.target !== viewport) return;
    pan = undefined;
    viewport.classList.remove('panning');
  });
}

viewport.addEventListener('click', event => {
  if (!suppressPanClick || event.detail === 0) return;
  suppressPanClick = false;
  event.preventDefault();
  event.stopPropagation();
}, true);

const roundNav = get('rounds');
const width = 6 * 264 - 12;
const height = 32 * 106 + 64;
const x = round => 16 + round * 264;
const y = (round, index) => 113 + ((index + .5) * 2 ** round - .5) * 106;
board.style.width = width + 'px';
board.style.height = height + 'px';

function jumpToRound(round) {
  const column = Bracket.matches(state.winners, state.pdfDraw)[round].filter(match => !match.bye);
  const match = column.find(match => !match.winner && match.teams.every(Boolean)) ?? column[0];
  const scale = state.zoom / 100;
  viewport.scrollTo((x(round) - 16) * scale, Math.max(0, (y(round, match.index) - 113) * scale));
  viewport.focus({ preventScroll: true });
}

for (const [round, name] of Bracket.rounds.entries()) {
  const button = document.createElement('button');
  button.onclick = () => jumpToRound(round);
  button.textContent = name;
  roundNav.append(button);
}

function position(element, left, top) {
  element.style.left = left + 'px';
  element.style.top = top + 'px';
}

function render(focusId) {
  const columns = Bracket.matches(state.winners, state.pdfDraw).map(column => column.filter(match => !match.bye));
  const total = state.pdfDraw ? 47 : 64;
  get('format').textContent = (state.pdfDraw ? 47 : 64) + ' tim · Sistem gugur';
  columns[5].push(allMatches(state).at(-1));
  const fragment = document.createDocumentFragment();
  for (const [round, column] of columns.entries()) {
    const complete = column.filter(match => match.winner).length;
    const roundName = state.pdfDraw && round === 0 ? 'Babak pendahuluan' : Bracket.rounds[round];
    roundNav.children[round].textContent = roundName + ' · ' + complete + '/' + column.length;
    const title = document.createElement('h2');
    title.className = 'round-title';
    title.textContent = roundName;
    position(title, x(round), 16);
    fragment.append(title);
    for (const match of column) {
      const center = y(round, match.index) + (match.id === 'third' ? 132 : 0);
      if (round < 5) {
        const target = y(round + 1, Math.floor(match.index / 2));
        const from = document.createElement('div');
        from.className = 'connector';
        position(from, x(round) + 220, Math.min(center, target));
        from.style.width = '23px';
        from.style.height = Math.abs(center - target) + 'px';
        from.style.borderRightWidth = '1px';
        from.style[center < target ? 'borderTopWidth' : 'borderBottomWidth'] = '1px';
        fragment.append(from);
        if (match.index % 2 === 0) {
          const to = document.createElement('div');
          to.className = 'connector';
          position(to, x(round) + 243, target);
          to.style.width = '21px';
          to.style.borderTopWidth = '1px';
          fragment.append(to);
        }
      }

      const card = document.createElement('div');
      card.className = 'match';
      const labels = [];
      if (match.code) labels.push('M' + match.code);
      if (match.id === 'third') labels.push('Perebutan juara 3');
      if (match.id === state.active && !match.winner) labels.push('Berlangsung');
      if (labels.length) card.dataset.label = labels.join(' · ');
      if (match.teams.every(Boolean) && !match.winner) card.classList.add('ready');
      card.setAttribute('role', 'group');
      card.setAttribute('aria-label', Bracket.rounds[round] + ', pertandingan ' + (match.index + 1));
      position(card, x(round), center - 45);
      for (const [slot, seed] of match.teams.entries()) {
        const button = document.createElement('button');
        button.id = 'team-' + match.id + '-' + slot;
        button.className = 'team';
        button.disabled = !match.teams.every(Boolean);
        button.setAttribute('aria-pressed', String(seed !== null && seed === match.winner));
        const number = document.createElement('span');
        number.className = 'seed';
        number.textContent = seed ?? '–';
        const name = document.createElement('span');
        name.className = 'team-name';
        name.textContent = seed ? state.names[seed - 1] : 'Menunggu pemenang';
        button.title = name.textContent;
        button.append(number, name);
        const score = document.createElement('span');
        score.className = 'row-score';
        const game = state.games[match.id];
        score.textContent = game ? MatchPlay.wins(game)[slot] : '–';
        button.append(score);
        button.removeAttribute('aria-pressed');
        button.classList.toggle('winner', seed !== null && seed === match.winner);
        button.setAttribute('aria-label', name.textContent + ', ' + (match.winner ? 'hasil pertandingan' :
          state.active === match.id ? 'pertandingan berlangsung' : 'buka pertandingan'));
        button.onclick = () => { location.hash = 'referee/' + match.id; };
        card.append(button);
      }
      fragment.append(card);
    }
  }
  board.replaceChildren(fragment);
  const champion = columns[5][0].winner;
  const completed = Object.keys(state.winners).length;
  get('summary-label').textContent = champion ? 'JUARA' : 'PERTANDINGAN SELESAI';
  get('summary').textContent = champion ? state.names[champion - 1] : completed + ' / ' + total;
  get('progress').max = total;
  get('progress').value = completed;
  if (focusId) get(focusId).focus({ preventScroll: true });
}

function applyZoom(scale) {
  board.style.transform = 'scale(' + scale + ')';
  surface.style.width = width * scale + 'px';
  surface.style.height = height * scale + 'px';
  get('reset').textContent = state.zoom + '%';
  get('reset').setAttribute('aria-label', 'Skala ' + state.zoom + '%. Kembalikan ke 100%');
  get('out').disabled = state.zoom === 25;
  get('in').disabled = state.zoom === 150;
}

function zoom(next) {
  const ratio = next / state.zoom;
  const centerX = viewport.clientWidth / 2;
  const centerY = viewport.clientHeight / 2;
  const left = (viewport.scrollLeft + centerX) * ratio - centerX;
  const top = (viewport.scrollTop + centerY) * ratio - centerY;
  if (!saveChange(latest => ({ ...latest, zoom: next }))) return;
  applyZoom(next / 100);
  viewport.scrollTo(left, top);
}

get('out').onclick = () => zoom(state.zoom - 25);
get('in').onclick = () => zoom(state.zoom + 25);
get('reset').onclick = () => zoom(100);

const editor = get('editor');
const fields = get('fields');
get('set-default').onclick = () => {
  if (saveChange(latest => {
    const names = Bracket.roster.map((name, i) => name ?? Bracket.defaultName(i + 1));
    if (latest.pdfDraw && names.every((name, i) => name === latest.names[i])) return null;
    const hasResults = Object.keys(latest.winners).length || Object.keys(latest.games).length;
    const message = !latest.pdfDraw && hasResults
      ? 'Muat bagan 47 tim dari Braket.pdf? Skor, hasil, dan pertandingan aktif akan dihapus.'
      : 'Muat nama tim dan bagan bawaan dari Braket.pdf?';
    if (!confirm(message)) return null;
    return latest.pdfDraw ? { ...latest, names } :
      { ...latest, pdfDraw: true, names, winners: {}, games: {}, active: null };
  })) {
    render();
    viewport.scrollTo(0, 0);
  }
};

get('edit').onclick = () => {
  fields.replaceChildren(...state.names.flatMap((name, i) => {
    if (state.pdfDraw && !Bracket.roster[i]) return [];
    const label = document.createElement('label');
    label.textContent = 'Posisi ' + (i + 1);
    const input = document.createElement('input');
    input.value = name;
    input.dataset.seedIndex = i;
    input.maxLength = 80;
    label.append(input);
    return label;
  }));
  editor.showModal();
  fields.scrollTop = 0;
};
get('cancel').onclick = () => editor.close();
get('team-form').onsubmit = event => {
  event.preventDefault();
  if (!saveChange(latest => {
    if (latest.pdfDraw !== state.pdfDraw) return null;
    for (const input of fields.querySelectorAll('input')) {
      const i = Number(input.dataset.seedIndex);
      latest.names[i] = input.value.trim() || (latest.pdfDraw ? Bracket.roster[i] : Bracket.defaultName(i + 1));
    }
    return latest;
  })) return;
  render();
  editor.close();
};

applyZoom(state.zoom / 100);
render();
