# Robot Sumo · INSPIRE 2026

## Jalankan aplikasi

Dengan Node.js terpasang, buka terminal di folder proyek dan jalankan:

```sh
node serve.cjs
```

Buka [http://127.0.0.1:8010](http://127.0.0.1:8010) di browser.

## Tiga tampilan

1. **Bagan.** Klik **Ubah tim** untuk mengedit nama atau **Muat bagan bawaan** untuk memuat undian 47 tim. Klik pertandingan yang siap untuk membuka tampilan wasit.
2. **Wasit.** Klik **Aktifkan pertandingan**, lalu **Mulai**. Saat pemanggilan dan persiapan, gunakan **Jeda**, **Atur ulang ke 1:00**, atau **Lewati ke 0:00** sesuai kebutuhan. Klik **Sahkan hasil pertandingan** untuk memajukan pemenang.
3. **Proyektor.** Klik **Buka tampilan proyektor** dari tampilan wasit. Pindahkan jendela ke layar proyektor, lalu klik **Layar penuh**. Gunakan laptop dan profil browser yang sama.

Data tersimpan di browser. Buka kembali alamat yang sama dengan profil browser yang sama untuk melanjutkan.

## TODO

- [ ] Dukung dua arena yang berjalan bersamaan.
- [ ] Permudah pemindahan posisi tim di bagan jika tim tidak menjawab panggilan.
