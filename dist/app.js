const get = id => document.getElementById(id);
const now = Date.now;
const allMatches = Bracket.arenaMatches;
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('robot-sumo-turnamen-v1') : null;
const storage = {
  getItem: name => localStorage.getItem(name),
  setItem: (name, value) => localStorage.setItem(name, value)
};
const arenaPreference = 'robot-sumo-arena';
const stores = [1, 2].map(arena => Store(Tournament, storage, navigator.locks, channel, arena));
let preferredArena;
try { preferredArena = Number(storage.getItem(arenaPreference)); } catch { /* Selection still works in this tab. */ }
if (preferredArena !== 1 && preferredArena !== 2) preferredArena = 0;
const arenaOptions = document.querySelectorAll('[data-arena]');
for (const option of arenaOptions) {
  option.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    preferredArena = Number(option.dataset.arena);
    try { storage.setItem(arenaPreference, String(preferredArena)); } catch { /* Selection still works in this tab. */ }
  });
}

function route() {
  const parts = location.hash.slice(1).split('/');
  const [mode, arena, view, id] = parts;
  if (mode === 'arena' && (arena === '1' || arena === '2')) return [Number(arena), view, id];
  return [preferredArena, mode, arena];
}

const arenaLink = (view = '', id = '') => '#arena/' + state.arena + (view ? '/' + view : '') + (id ? '/' + id : '');
let store;
let state;
let storageReadable = true;
let saving = false;

function openArena(arena) {
  const nextStore = stores[arena - 1];
  if (nextStore === store) return false;
  store = nextStore;
  if (!store) return true;
  get('reset-score-status').textContent = '';
  storageReadable = true;
  warn(store.canWrite ? '' : 'Buka aplikasi melalui HTTPS di browser yang mendukung Web Locks.');
  try { state = store.read(); }
  catch {
    state = Tournament.fresh(arena);
    storageReadable = false;
    warn('Data turnamen tersimpan tidak dapat dibaca.');
  }
  loadZoom();
  for (const option of arenaOptions) {
    if (Number(option.dataset.arena) === arena) option.setAttribute('aria-current', 'page');
    else option.removeAttribute('aria-current');
  }
  return true;
}

const editableStorage = () => store?.canWrite && storageReadable && !saving && route()[0] === state.arena;

async function action(type, fields = {}) {
  if (!editableStorage()) return false;
  const currentStore = store;
  const { expectedRevision = state.revision, ...payload } = fields;
  saving = true;
  try {
    const next = await currentStore.action(type, payload, expectedRevision);
    if (store === currentStore) {
      state = next;
      warn('');
    }
    return true;
  } catch (error) {
    if (store === currentStore) {
      warn(error.message);
      try { state = store.read(); }
      catch { storageReadable = false; }
    }
    return false;
  } finally {
    saving = false;
    if (store) loadZoom();
    drawLive();
  }
}

function warn(message) {
  get('warning').textContent = message;
  get('warning').hidden = !message;
}

function downloadExcel(id) {
  try {
    const exportedAt = now();
    const rows = Tournament.exportRows(state, exportedAt, id);
    if (!rows) return warn('Pertandingan tidak tersedia untuk diekspor.');
    const url = URL.createObjectURL(new Blob([ExcelWorkbook(rows)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    }));
    const link = document.createElement('a');
    link.href = url;
    const localTime = new Date(exportedAt).toTimeString().slice(0, 8).replaceAll(':', '-');
    link.download = localTime + '.xlsx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { warn('File Excel gagal dibuat.'); drawLive(); }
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

const roundNav = get('round-buttons');
const width = () => (state.arena === 2 ? 3 : 6) * 264 - 12;
const firstMatchCenter = 133;
const x = round => 16 + round * 264;
const y = (round, index) => firstMatchCenter + ((index + .5) * 2 ** round - .5 - (state.arena === 2 ? 16 : 0)) * 106;

function jumpToRound(round) {
  const column = allMatches(state).filter(match => match.round === round && match.id !== 'third');
  const match = column.find(match => !match.winner && match.teams.every(Boolean)) ?? column[0];
  if (!match) return;
  const scale = state.zoom / 100;
  viewport.scrollTo((x(round) - 16) * scale, Math.max(0, (y(round, match.index) - firstMatchCenter) * scale));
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

function editHandoff(match, feeders) {
  const dialog = get('handoff-dialog');
  const fields = get('handoff-fields');
  const form = get('handoff-form');
  const error = get('handoff-error');
  const submit = get('handoff-submit');
  const revision = state.revision;
  get('handoff-title').textContent = 'Isi peserta M' + match.code;
  error.hidden = true;
  submit.disabled = false;
  fields.replaceChildren();
  const selections = feeders.map((feeder, side) => {
    const label = document.createElement('label');
    label.textContent = 'Pemenang M' + feeder.code;
    const select = document.createElement('select');
    select.required = true;
    select.append(new Option('Pilih tim', ''));
    const seeds = [...feeder.teams].sort((a, b) => state.names[a - 1].localeCompare(state.names[b - 1], 'id'));
    for (const seed of seeds) select.append(new Option(state.names[seed - 1], seed));
    select.value = match.teams[side] ?? '';
    label.append(select);
    fields.append(label);
    return select;
  });
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    const value = selections.map(select => Number(select.value));
    const saved = await action('handoff', { matchId: match.id, value, expectedRevision: revision });
    if (!dialog.open) return;
    if (saved) {
      dialog.close();
      get('handoff-' + match.id)?.focus({ preventScroll: true });
    } else {
      error.textContent = get('warning').textContent || 'Peserta gagal disimpan.';
      error.textContent += ' Tutup formulir dan buka kembali untuk memuat data terbaru.';
      error.hidden = false;
    }
  };
  dialog.showModal();
}

get('handoff-cancel').onclick = () => get('handoff-dialog').close();

function render() {
  get('reset-score').disabled = !editableStorage();
  const matches = allMatches(state);
  const assignments = state.assignments ?? {};
  const columns = Bracket.rounds.map((_, round) => matches.filter(match => match.round === round));
  const total = matches.length;
  const fragment = document.createDocumentFragment();
  for (const [round, column] of columns.entries()) {
    const complete = column.filter(match => match.winner).length;
    const roundName = Bracket.rounds[round];
    roundNav.children[round].textContent = roundName + (column.length ? ' · ' + complete + '/' + column.length : '');
    roundNav.children[round].disabled = !column.length;
    if (!column.length) continue;
    const title = document.createElement('h2');
    title.className = 'round-title';
    title.textContent = roundName;
    position(title, x(round), 16);
    fragment.append(title);
    for (const match of column) {
      const center = y(round, match.index) + (match.id === 'third' ? 132 : 0);
      const parentIndex = Math.floor(match.index / 2);
      const parentId = (round + 1) + '-' + parentIndex;
      if (round < 5 && !match.empty && columns[round + 1].some(item => item.id === parentId) &&
          !Object.hasOwn(assignments, Bracket.slotKey(parentId, match.index % 2))) {
        const target = y(round + 1, parentIndex);
        const from = document.createElement('div');
        from.className = 'connector';
        position(from, x(round) + 220, Math.min(center, target));
        from.style.width = '23px';
        from.style.height = Math.abs(center - target) + 'px';
        from.style.borderRightWidth = '1px';
        from.style[center < target ? 'borderTopWidth' : 'borderBottomWidth'] = '1px';
        fragment.append(from);
        if (match.index % 2 === 0 || Object.hasOwn(assignments, Bracket.slotKey(parentId, 0)) ||
            !column.some(item => item.index === match.index - 1 && !item.empty)) {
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
      if (state.pdfDraw) labels.push(Bracket.codeFor(match, true));
      if (match.id === 'third') labels.push('Perebutan juara 3');
      if (match.bye) labels.push('Bye');
      if (match.empty) labels.push('Kosong');
      const isActive = match.id === state.active;
      if (isActive && !match.winner) labels.push('Terpilih');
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
        const number = document.createElement('span');
        number.className = 'seed';
        number.textContent = seed ?? '–';
        const name = document.createElement('span');
        name.className = 'team-name';
        const vacant = match.empty || Object.hasOwn(assignments, Bracket.slotKey(match.id, slot));
        name.textContent = seed ? state.names[seed - 1] : vacant ? 'Slot kosong' : 'Menunggu pemenang';
        button.title = name.textContent;
        button.append(number, name);
        const score = document.createElement('span');
        score.className = 'row-score';
        const game = state.games[match.id];
        score.textContent = game ? MatchPlay.scores(game)[slot] : !match.winner && match.teams.every(Boolean) ? 0 : '–';
        button.append(score);
        button.classList.toggle('winner', seed !== null && seed === match.winner);
        button.setAttribute('aria-label', name.textContent + ', ' + (match.winner ? 'hasil pertandingan' :
          isActive ? 'pertandingan terpilih' : 'buka pertandingan'));
        button.onclick = () => { location.hash = arenaLink('referee', match.id); };
        card.append(button);
      }
      const feeders = Bracket.handoffFeeders(match);
      if (feeders.length && !state.games[match.id] && !match.winner) {
        const edit = document.createElement('button');
        edit.id = 'handoff-' + match.id;
        edit.className = 'handoff-button';
        edit.textContent = match.teams.every(Boolean) ? 'Ubah peserta' : 'Isi peserta';
        edit.setAttribute('aria-label', edit.textContent + ' M' + match.code);
        edit.disabled = !editableStorage();
        edit.onclick = () => editHandoff(match, feeders);
        card.append(edit);
      }
      fragment.append(card);
    }
  }
  board.replaceChildren(fragment);
  const champion = matches.find(match => match.id === '5-0')?.winner;
  const completed = matches.filter(match => match.winner).length;
  get('summary-label').textContent = champion ? 'JUARA' : 'PERTANDINGAN SELESAI';
  get('summary').textContent = champion ? state.names[champion - 1] : completed + ' / ' + total;
  get('progress').max = total;
  get('progress').value = completed;
}

function applyZoom(scale) {
  const height = y(0, 31) + 57;
  board.style.width = width() + 'px';
  board.style.height = height + 'px';
  board.style.transform = 'scale(' + scale + ')';
  surface.style.width = width() * scale + 'px';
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
  state.zoom = next;
  try { storage.setItem(store.key + '-zoom', String(next)); } catch { /* Zoom remains available in this tab. */ }
  applyZoom(next / 100);
  viewport.scrollTo(left, top);
}

get('out').onclick = () => zoom(state.zoom - 25);
get('in').onclick = () => zoom(state.zoom + 25);
get('reset').onclick = () => zoom(100);

get('export-all').onclick = () => downloadExcel();
get('reset-score').onclick = async () => {
  if (!editableStorage()) return;
  const { arena, revision } = state;
  const status = get('reset-score-status');
  const participants = arena === 1 ? ' Peserta manual M23 dan M24 juga dihapus.' : '';
  if (!confirm(`Reset skor Arena ${arena}?\n\nSemua skor, hasil, dan riwayat timer di arena ini akan dihapus.${participants}\n\nTindakan ini tidak dapat dibatalkan.`)) return;
  status.textContent = '';
  const saved = await action('reset-arena', { expectedRevision: revision });
  if (route()[0] === arena) {
    status.textContent = saved ? `Arena ${arena} sudah direset.` : get('warning').textContent || 'Reset gagal.';
  }
};

function loadZoom() {
  try {
    const zoom = Number(storage.getItem(store.key + '-zoom'));
    state.zoom = [25, 50, 75, 100, 125, 150].includes(zoom) ? zoom : 100;
  } catch { state.zoom = 100; }
}
