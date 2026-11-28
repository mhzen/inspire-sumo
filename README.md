# Robot Sumo · INSPIRE 2026

## Jalankan aplikasi

Sajikan folder `dist/` melalui hosting statis HTTPS. Buka alamatnya sekali saat online dan tunggu **Siap digunakan offline**. Setelah itu, aplikasi bisa dibuka kembali tanpa internet dari alamat yang sama. Gunakan satu profil Chrome atau Edge untuk wasit dan proyektor.

Untuk pratinjau pengembangan lewat localhost, `node serve.cjs` menyajikan file statis di [http://127.0.0.1:8010](http://127.0.0.1:8010). Node.js tidak diperlukan untuk versi yang dihosting.

## Tiga tampilan

1. **Bagan.** Klik kartu untuk membuka pertandingan. Geser kanvas dengan klik-tahan dan tarik, atau pilih babak untuk langsung membukanya.
2. **Wasit.** Buka pertandingan dan klik **Aktifkan pertandingan**. Pilih fase, lalu klik angka timer saat berhenti untuk memasukkan jumlah detik. Misalnya, `90` ditampilkan sebagai `01:30`. Tombol **+1** dan **−1** mengubah total skor pertandingan, termasuk saat berganti ronde. Klik **Sahkan hasil** untuk menyimpan pemenang. Pindah ke pertandingan lain akan menjeda dan menyimpan pertandingan aktif.
3. **Proyektor.** Klik **Buka proyektor**, pindahkan jendela ke layar proyektor, lalu pilih **Layar penuh**. Saat wasit melepas pilihan, proyektor menahan tampilan pertandingan terakhir sampai pertandingan berikutnya diaktifkan.

## Dua arena

Pilih **Arena 1** di laptop pertama untuk M1–M28 dan **Arena 2** di laptop kedua untuk M29–M47. Tiap arena mulai dari bagan resmi tanpa hasil. Pilihan arena dan hasil tersimpan di browser yang dipakai. Data versi lama tetap tersimpan di kunci aslinya. Menghapus data situs akan menghapus data turnamen di browser itu.

Di Arena 2, buka **Pemenang untuk Arena 1** setelah M44–M47 selesai. Teruskan nama pemenangnya ke operator Arena 1. Di Arena 1, klik **Isi peserta** pada M23 untuk pemenang M44 dan M45, lalu pada M24 untuk pemenang M46 dan M47. Peserta bisa diperbaiki sebelum pertandingan diaktifkan.

Gunakan **Ekspor Excel** di pertandingan atau **Ekspor arena ke Excel** di bagan untuk mengunduh file `.xlsx`. Reset timer mempertahankan total waktu aktif. Kolom persiapan dipisahkan dari total durasi pertandingan.

Tes dengan `node tournament.test.cjs`, `node projector.test.cjs`, `node bracket.test.cjs`, dan `node match.test.cjs`. Saat merilis versi baru, naikkan nomor cache di `dist/sw.js` sebelum mengunggah folder `dist/`.
