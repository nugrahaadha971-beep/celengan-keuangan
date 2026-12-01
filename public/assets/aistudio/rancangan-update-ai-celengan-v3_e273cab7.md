# Rancangan Fitur AI di Dalam Aplikasi (Celengan Kekayaan)

**Revisi v2.** Versi sebelumnya mengira "mode max" di Google AI Studio adalah pengaturan kekuatan berpikir model. Setelah dicek, "Max" adalah mode kerja agen di Build AI Studio (`Default`, `Plan`, `Max`) yang membuat agen bekerja lebih lama untuk hasil yang lebih teliti. Bagian tentang "tingkat berpikir" sudah dihapus. Dokumen ini sekarang hanya membahas fitur AI di dalam aplikasi.

## 1. Kondisi saat ini

- Aplikasi berupa satu file `index.html` (vanilla JS, data di memori dan penyimpanan lokal) dengan server Express kecil di `server.js` yang menyajikan file statis.
- Belum ada pemanggilan AI, dan satu-satunya dependensi adalah `express`.
- Aplikasi bekerja offline. Fitur AI bersifat tambahan dan tidak boleh menjadi syarat untuk mencatat transaksi.

## 2. Prinsip utama

1. **Kunci API tidak pernah dikirim ke browser.** Pemanggilan AI dilakukan dari `server.js`, dan kunci dibaca dari variabel lingkungan `GEMINI_API_KEY`.
2. **Data keuangan minimal.** Kirim hanya data yang dibutuhkan untuk satu tugas, misalnya teks deskripsi transaksi, bukan seluruh riwayat.
3. **Opt-in dan transparan.** Pengguna tahu kapan data dikirim ke layanan AI dan bisa mematikan fitur ini.
4. **Offline tetap berfungsi.** Jika tidak ada koneksi atau kunci API, semua fitur dasar tetap jalan.
5. **Hitungan tetap di kode biasa.** Selisih, total, dan persentase dihitung oleh kode yang bisa diuji. Model hanya menjelaskan dan memberi saran.

## 3. Arsitektur

```
Browser (index.html)
   │  POST /api/ai/<fitur>  { data minimal }
   ▼
server.js (Express)
   │  validasi input, batas panjang, rate limit sederhana
   │  pilih model sesuai fitur
   ▼
Gemini API (kunci dari env)
   │
   ▼
Respons JSON berskema tetap → validasi → tampil di UI
```

### 3.1 Endpoint

- `POST /api/ai/categorize`: mengusulkan kategori dari teks pengeluaran.
- `POST /api/ai/summary`: ringkasan bulanan dalam bahasa biasa dari data agregat.
- `POST /api/ai/anomaly`: menjelaskan temuan pengeluaran yang tidak biasa. Perbandingannya dihitung di kode.
- `GET /api/ai/status`: memberi tahu UI apakah fitur AI tersedia.

### 3.2 Format respons

Minta model mengembalikan JSON dengan skema tetap, lalu validasi di server sebelum dikirim ke UI. Jika validasi gagal, tampilkan pesan ramah dan jangan tampilkan keluaran mentah.

## 4. Pemilihan model per fitur

Setiap fitur memakai konfigurasi di server, misalnya:

```js
const AI_CONFIG = {
  categorize: { model: '<model-cepat>',  timeoutMs: 5000,  maxOutputTokens: 200 },
  summary:    { model: '<model-seimbang>', timeoutMs: 15000, maxOutputTokens: 800 },
  anomaly:    { model: '<model-lebih-kuat>', timeoutMs: 30000, maxOutputTokens: 1200 },
};
```

- Tugas sederhana seperti kategorisasi cukup memakai model yang cepat dan murah.
- Tugas yang butuh penjelasan lebih panjang memakai model yang lebih kuat.
- Nama model dan parameter konfigurasi harus dicek di dokumentasi Gemini API pada saat implementasi, karena dapat berubah.
- Ukur waktu respons dan biaya per fitur sebelum menetapkan default.

## 5. Fitur dan urutan pengerjaan

### Fase 1: Fondasi (tanpa fitur terlihat)
- Tambahkan SDK Gemini ke `package.json` dan buat `.env.example` berisi `GEMINI_API_KEY=`.
- Buat modul `ai.js` untuk klien, konfigurasi model, validasi input, dan penanganan error.
- Tambahkan `GET /api/ai/status`.
- Pastikan `.env` masuk `.gitignore`.

### Fase 2: Kategorisasi otomatis
- Di form pengeluaran, saat pengguna mengetik deskripsi, tampilkan saran kategori dengan tombol "Pakai" atau abaikan.
- Pilihan manual pengguna selalu menang.
- Kirim hanya teks deskripsi dan daftar nama kategori, bukan jumlah atau data dompet.

### Fase 3: Ringkasan bulanan
- Kirim data agregat (total per kategori, total harian, tren), bukan transaksi satu per satu.
- Tampilkan ringkasan dalam bahasa biasa dengan tautan "lihat angka asalnya".

### Fase 4: Penjelasan anomali
- Aplikasi menghitung pengeluaran bulan ini dibanding rata-rata beberapa bulan sebelumnya, lalu hanya temuan yang sudah dihitung yang dikirim ke model untuk dijelaskan.
- Perhitungan selisih tetap berada di kode biasa agar bisa diuji.

### Fase 5: Tanya-jawab (opsional)
- Dikerjakan setelah fase 2 sampai 4 stabil. Gunakan data agregat dan tampilkan angka sumber yang dipakai.

## 6. Privasi dan keamanan

- Sebelum fitur pertama aktif, tampilkan persetujuan yang menjelaskan data apa yang dikirim dan ke layanan mana.
- Sediakan tombol "Matikan fitur AI" di pengaturan yang menghentikan semua pemanggilan.
- Jangan menyimpan isi transaksi di log server. Log hanya berisi status, waktu, dan ukuran permintaan.
- Batasi jumlah permintaan per sesi dan validasi panjang input.

## 7. Dampak ke UX

- Saran AI muncul sebagai elemen kecil di tempat pengguna sedang bekerja, bukan halaman terpisah.
- Hindari istilah teknis di antarmuka. Gunakan "Saran", "Ringkasan", dan "Tanya" sebagai label.
- Saran AI selalu bisa diabaikan tanpa mengganggu alur mencatat transaksi.
- Keadaan gagal harus jelas: "Saran tidak tersedia saat ini. Anda tetap bisa memilih kategori sendiri."

## 8. Pengujian

- Uji unit untuk validasi respons dan perhitungan selisih (kode biasa).
- Uji dengan `GEMINI_API_KEY` kosong untuk memastikan aplikasi tetap berjalan.
- Uji dengan respons yang tidak sesuai skema agar UI tidak rusak.
- Catat waktu respons dan biaya per fitur.

## 9. Keputusan

Keputusan sudah ditetapkan:

1. **Fitur AI diaktifkan manual.** Pengguna harus menyalakannya sendiri di pengaturan. Status awal selalu nonaktif.
2. **Memakai layanan gratis (tier gratis Gemini API).** Dampaknya dibahas di bagian 9.1.
3. **Aplikasi akan di-deploy.** Dampaknya dibahas di bagian 9.2.

### 9.1 Konsekuensi memakai tier gratis

- **Kuota terbatas.** Jumlah permintaan per menit dan per hari dibatasi, dan batasnya bisa berubah. Cek batas terbaru di dokumentasi resmi sebelum merancang alur pemanggilan.
- **Penanganan kuota habis wajib ada.** Saat kuota habis, UI harus menampilkan "Saran AI sedang tidak tersedia, coba lagi nanti" dan aplikasi tetap berfungsi.
- **Data mungkin dipakai untuk peningkatan produk.** Menurut ketentuan layanan Google untuk tier gratis, permintaan dapat dipakai untuk meningkatkan produk. Karena ini data keuangan, aturan berikut berlaku:
  - Jangan mengirim nama, nomor rekening, atau nama dompet. Kirim hanya deskripsi transaksi tanpa identitas, misalnya "makan siang" atau "bensin motor", dan nama kategori.
  - Jangan mengirim total saldo atau data agregat yang bisa mengungkap kondisi keuangan seseorang untuk fitur ringkasan. Pertimbangkan untuk tidak mengaktifkan fitur ringkasan di tier gratis, atau hanya memakai angka persentase dan kategori.
  - Tampilkan keterangan jelas di layar persetujuan bahwa layanan AI memakai tier gratis dan dapat memproses data sesuai ketentuan layanan tersebut.
  - Cek ketentuan terbaru di halaman resmi Google sebelum rilis, karena ketentuan ini dapat berubah.

### 9.2 Konsekuensi deploy

Karena aplikasi akan di-deploy, server menjadi dapat diakses publik. Ini menambah beberapa kewajiban:

- **Kunci API hanya di variabel lingkungan platform hosting.** Jangan pernah menulisnya di kode atau di `.env` yang ikut ter-commit.
- **Endpoint AI harus dilindungi dari penyalahgunaan.** Karena kuota gratis terbatas, orang lain yang menemukan endpoint bisa menghabiskan kuota Anda. Tambahkan:
  - rate limit per IP (misalnya beberapa permintaan per menit dan batas harian),
  - pengecekan bahwa fitur AI diaktifkan oleh pengguna di sisi klien sebelum permintaan diterima,
  - batas ukuran isi permintaan dan batas `maxOutputTokens`.
- **Data keuangan tetap di perangkat pengguna.** Aplikasi menyimpan data di penyimpanan lokal browser. Server hanya menerima data minimal untuk setiap permintaan AI dan tidak menyimpan isinya. Pastikan ini tetap benar setelah deploy dan jangan menambahkan database sebelum keputusan privasinya dibahas ulang.
- **Gunakan HTTPS** dari platform hosting, dan pastikan server membaca `PORT` dari variabel lingkungan. `server.js` sudah melakukan ini.
- **Cek ulang `Cache-Control` pada service worker** (`sw.js`) setelah deploy, agar pembaruan aplikasi terlihat pengguna.

### 9.3 Perubahan pada rencana

- **Fase 1 ditambah:** pemeriksaan rate limit dan pengaturan variabel lingkungan di platform hosting.
- **Fase 2 dan 3:** tombol aktivasi manual di pengaturan dan penanganan kuota habis wajib dibuat sebelum fitur dirilis.
- **Fase 3 (ringkasan):** diberi catatan privasi khusus seperti di bagian 9.1, dan dapat ditunda sampai keputusan tentang tier berbayar diambil.
- **Pengujian tambahan:** uji endpoint dengan permintaan berulang untuk memastikan rate limit bekerja, dan uji perilaku saat kuota habis.

## 10. Cara mengerjakan rancangan ini di Build

- **Default** cukup untuk perubahan kecil, misalnya menambahkan satu endpoint atau satu tombol.
- **Plan** cocok untuk meminta agen menyusun rencana terlebih dahulu. Tinjau rencananya sebelum agen mengubah file.
- **Max** cocok untuk fase yang besar, misalnya Fase 1 yang menyentuh `package.json`, `server.js`, dan modul baru.
- Kerjakan **satu fase per jalan**, lalu periksa daftar file yang diubah sebelum lanjut ke fase berikutnya.
