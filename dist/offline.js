function showOfflineStatus(message) {
  for (const status of document.querySelectorAll('#offline-status, #arena-offline-status')) status.textContent = message;
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    showOfflineStatus('Siap digunakan offline');
  }).catch(() => {
    showOfflineStatus('Aset offline belum tersimpan. Muat ulang saat online.');
  });
} else {
  showOfflineStatus('Gunakan HTTPS untuk menyiapkan aplikasi offline.');
}
