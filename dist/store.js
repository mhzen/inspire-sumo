const Store = ((Tournament, storage, locks, channel, arena) => {
  const key = 'robot-sumo-turnamen-v1' + (arena ? '-arena-' + arena : '');
  const canWrite = Boolean(locks);
  function read() {
    const saved = storage.getItem(key);
    if (saved === null) return Tournament.fresh(arena);
    const state = JSON.parse(saved);
    if (state?.version !== 1 || !Number.isSafeInteger(state.revision) || state.revision < 0 ||
        !Array.isArray(state.names) || state.names.length !== 64 || !state.games || !state.winners ||
        state.arena !== arena || (arena && !state.pdfDraw)) {
      throw new Error('Data turnamen tersimpan tidak dapat dibaca.');
    }
    return state;
  }
  async function action(type, fields, revision) {
    if (!canWrite) throw new Error('Buka aplikasi melalui HTTPS di browser yang mendukung Web Locks.');
    return locks.request(key, () => {
      const current = read();
      if (current.revision !== revision || (type === 'import' && revision !== 0)) {
        throw new Error('Data turnamen telah berubah. Periksa tampilan terbaru.');
      }
      const next = Tournament.apply(current, { type, ...fields }, Date.now());
      next.revision = current.revision + 1;
      try { storage.setItem(key, JSON.stringify(next)); }
      catch { throw new Error('Perubahan gagal disimpan. Data terakhir tetap digunakan.'); }
      channel?.postMessage(key);
      return next;
    });
  }
  return { key, canWrite, read, action };
});

if (typeof module !== 'undefined') module.exports = Store;
