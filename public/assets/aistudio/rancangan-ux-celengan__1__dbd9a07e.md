# Rancangan Perbaikan UX: Celengan Kekayaan

Tujuan: pengguna cukup tahu **berapa yang boleh dibelanjakan hari ini** dan **apakah keuangannya aman**. Istilah dan pilihan yang tidak perlu disembunyikan sampai dibutuhkan.

## 1. Masalah yang terlihat dari kode

| Sumber kebingungan | Contoh di aplikasi |
|---|---|
| Istilah teknis | "Base", "sisa kemarin", "carry", "non-harian", "kantong utama", "Tracking saja / Batas Budget / Target tabungan" |
| Rumus batas harian tidak terlihat | Hero menampilkan "Base + sisa kemarin + non-harian dibagi sisa hari" dalam satu baris kecil |
| Aturan harian bertingkat | Harian ditentukan dari kategori, bisa ditimpa per transaksi (ikuti kategori / masuk / bukan), lalu ada 3 mode akumulasi |
| Penyesuaian saldo tidak intuitif | Ada di tombol ⚙️ dompet, tidak bisa diedit, dan harus dihapus lalu dibuat ulang |
| Dua konsep "tabungan" | Tipe dompet "Tabungan", kantong bertipe saving/emergency yang terkunci, dan target tabungan |
| Menu "Lainnya" menampung banyak fitur | Analisis, wishlist, piutang, tagihan berulang, laporan PDF, pengaturan |
| Pengaturan kompleks di satu tempat | Banner, mode akumulasi, dan pengaturan lain bercampur |

## 2. Prinsip desain

1. **Satu layar, satu pertanyaan.** Beranda hanya menjawab "berapa boleh belanja hari ini?"
2. **Bahasa sehari-hari.** Gunakan "Boleh dibelanjakan hari ini", bukan "Batas harian aman"; "Sudah keluar hari ini", bukan "Terpakai".
3. **Progressive disclosure.** Rumus dan rincian ditampilkan saat diminta, misalnya ketuk "Kenapa angka ini?".
4. **Default yang benar.** Pengguna baru tidak perlu mengatur apa pun agar aplikasi berfungsi.
5. **Kesalahan bisa diperbaiki langsung.** Penyesuaian dan edit tidak boleh memaksa hapus-buat ulang.

## 3. Rencana bertahap

### Fase 1: Perjelas beranda (dampak tertinggi, risiko rendah)
- Ganti hero dengan satu angka besar "Boleh belanja hari ini" dan satu kalimat status: "Aman", "Hati-hati", atau "Jatah habis".
- Pindahkan rincian rumus ke lembar bawah yang bisa dibuka ("Kenapa angka ini?") dengan bahasa biasa, misalnya: "Saldo Rp X dibagi Y hari tersisa, ditambah sisa kemarin Rp Z."
- Tampilkan total saldo sebagai angka kedua yang lebih kecil, bukan tercampur di hero.
- Gunakan satu ikon dan warna per status agar pengguna tidak perlu membaca label.

### Fase 2: Sederhanakan input transaksi
- Pada form pengeluaran, tampilkan hanya **jumlah, kategori, dan dompet**. Sembunyikan kantong, harian/non-harian, dan tagihan di bawah "Opsi lain".
- Jika kategori sudah menentukan harian atau tidak, jangan tanyakan lagi. Pilihan per transaksi hanya muncul saat dibuka.
- Ganti tiga pilihan "Ikuti kategori / Masuk / Bukan" menjadi satu toggle "Hitung ke batas harian" yang mengikuti kategori secara default.

### Fase 3: Penyesuaian saldo yang jelas
- Pindahkan "Penyesuaian saldo" dari modal edit dompet ke aksi tersendiri bernama **"Cocokkan saldo"**.
- Tampilkan selisih secara langsung, misalnya "Aplikasi Rp 1.000.000 → Fisik Rp 950.000 (kurang Rp 50.000)", lalu tombol Simpan.
- Beri penjelasan satu baris: "Koreksi ini tidak dihitung sebagai pengeluaran." (Sejalan dengan perbaikan pada prompt sebelumnya.)
- Riwayat penyesuaian bisa diedit catatannya, tanpa harus menghapus dan membuat ulang.

### Fase 4: Rapikan istilah dan kategori
- Buat glosarium singkat di menu Bantuan: dompet, kantong, tabungan, wishlist, piutang, dan tagihan.
- Sederhanakan perilaku kategori menjadi dua pilihan: **"Ada batasnya"** (budget) dan **"Catat saja"** (tracking). Target tabungan dipindah ke bagian Kantong atau Wishlist.
- Untuk "Akumulasi tanpa batas" dan "maksimal 3×", beri default yang jelas dan sembunyikan pilihan lanjutan.

### Fase 5: Navigasi dan menu "Lainnya"
- Batasi tab bawah menjadi 4 sampai 5 item utama: Beranda, Riwayat, Dompet, Anggaran, dan Lainnya.
- Kelompokkan isi "Lainnya" menjadi bagian bernama, misalnya "Perencanaan" (wishlist, tagihan, piutang) dan "Laporan" (analisis, PDF). Tambahkan pencarian jika daftarnya panjang.
- Pengaturan cukup berisi preferensi umum. Opsi teknis dipindah ke "Lanjutan".

### Fase 6: Onboarding dan data contoh
- Aplikasi sudah punya data contoh dan banner demo. Tambahkan panduan 3 langkah singkat: isi saldo awal, catat pengeluaran pertama, lalu lihat angka hari ini.
- Setelah pengguna punya data nyata, tawarkan untuk menghapus data contoh dalam satu klik.

## 4. Fokus khusus: Dompet

Tab Dompet adalah tempat pengguna paling sering bingung, karena di sini bercampur konsep dompet, kantong, tabungan, transfer, dan penyesuaian saldo.

### 4.1 Kondisi saat ini

Setiap kartu dompet menampilkan nama, badge tipe, "Saldo Total", dan baris aksi berisi Transfer, Kantong (jumlah), ⚙️, dan 🗑. Kantong dibuka di dalam kartu. Dompet default dibuat dengan saldo 0 (Tunai, Rekening Utama, Dompet Digital, Rekening Operasional, Tabungan).

| Temuan | Dampak bagi pengguna | Lokasi di kode (perkiraan) |
|---|---|---|
| Ada beberapa angka saldo: "Saldo Total" per dompet, "Total saldo" di beranda, "Saldo dihitung" di hero, dan "Kantong utama" | Pengguna tidak tahu angka mana yang "uangnya benar-benar bisa dipakai" | Kartu dompet, hero, dan `mainBal()` |
| "Saldo Total" sudah termasuk uang yang terkunci, tetapi label "🔒 Terkunci" muncul terpisah tanpa penjelasan | Pengguna mengira saldo masih bisa dibelanjakan | `renderWallet`, baris `w-locked` |
| Istilah kantong, dompet bertipe Tabungan, dan kantong bertipe saving/emergency saling tumpang tindih | Pengguna bingung membedakan "tabungan" sebagai dompet atau sebagai kantong | Dropdown tipe dompet, tipe kantong |
| Tiga aksi mirip: Transfer (antar dompet), Pindah antar kantong, dan "Sisihkan sisa hari ini" | Pengguna tidak tahu harus memakai yang mana | `trW`, `pk`, dan modal `sv()` |
| Tombol ⚙️ dan 🗑 tanpa label | Fungsi tidak jelas, risiko salah tekan | Baris `w-actions` |
| Hapus dompet ditolak jika saldo belum nol, dengan pesan yang meminta pengguna mengosongkan dompet secara manual | Pengguna harus memindahkan saldo sendiri lewat beberapa langkah | `xW` |
| Pengecualian batas harian untuk tipe Tabungan hanya tertulis di form tambah dompet | Pengguna tidak tahu dompet mana yang dihitung ke batas harian | Form tambah dompet |
| Saldo dompet bisa negatif setelah penyesuaian, dan tanda minus muncul tanpa peringatan khusus | Angka negatif terasa seperti kesalahan aplikasi | `w.balance < 0` di tampilan |

### 4.2 Model mental yang disarankan

Gunakan satu kalimat yang diulang di seluruh aplikasi:

> **Dompet** adalah tempat uangmu berada. **Kantong** adalah pos di dalam dompet untuk tujuan tertentu.

Turunannya:
- Setiap dompet punya **satu angka utama**, yaitu "Bisa dibelanjakan".
- Uang di kantong terkunci ditampilkan sebagai "Disisihkan" di bawahnya, bukan sebagai bagian dari angka utama.
- Total semua dompet selalu sama dengan jumlah "Bisa dibelanjakan" dan "Disisihkan". Ini harus bisa dibuktikan pengguna dengan melihat layar.

### 4.3 Rancangan kartu dompet

- **Header:** ikon, nama, dan label tipe yang ramah ("Tunai", "Bank", "E-wallet", "Tabungan"), bukan istilah internal.
- **Angka utama:** "Bisa dibelanjakan Rp X" dalam ukuran besar.
- **Baris kedua:** "Disisihkan Rp Y 🔒" hanya muncul jika nilainya lebih dari nol.
- **Aksi utama:** dua tombol, yaitu "Pindahkan" dan "Kantong".
- **Menu ⋯:** Ubah nama/ikon, Cocokkan saldo, dan Hapus dompet. Tombol hapus tidak boleh langsung tampil di kartu.

### 4.4 Satu pintu untuk memindahkan uang

Gabungkan Transfer, Pindah antar kantong, dan Sisihkan menjadi satu lembar "Pindahkan uang" dengan dua tab:
- **Ke dompet lain:** dari dompet ini ke dompet lain. Penjelasan singkat: "Total saldo tidak berubah."
- **Ke kantong:** dari bagian "Bisa dibelanjakan" ke kantong. Penjelasan singkat: "Uang tetap di dompet ini, hanya dipisahkan."

Sisihkan sisa jatah harian tetap ada di beranda, tetapi memakai lembar yang sama dengan tujuan kantong sudah dipilih.

### 4.5 Membuat dompet baru

- Gunakan dua langkah: (1) nama dan jenis dari pilihan kartu bergambar, (2) saldo awal.
- Jenis dompet menentukan default "Hitung ke batas harian". Tampilkan toggle ini di langkah kedua dengan penjelasan satu baris. Dompet Tabungan default-nya tidak dihitung.
- Setelah dibuat, arahkan pengguna ke "Isi saldo awal" jika saldonya masih nol.

### 4.6 Menghapus dompet tanpa error buntu

Jika saldo belum nol, jangan tolak langsung. Tawarkan pilihan:
- "Pindahkan Rp X ke [dompet lain]" dengan pilihan dompet tujuan.
- Otomatis memindahkan kantong yang ada ke dompet tujuan, atau menanyakan jika ada kantong terkunci.
- Konfirmasi akhir yang menyebut jumlah yang akan dipindahkan.

### 4.7 Saldo negatif

- Tampilkan ikon peringatan dan teks "Saldo kurang Rp X dari catatan".
- Sertakan tombol "Cocokkan saldo" langsung di peringatan itu, sejalan dengan Fase 3.
- Jangan tampilkan tanda minus polos tanpa konteks.

### 4.8 Kantong di dalam dompet

- Ganti tombol "👝 Kantong (n)" dengan label "Kantong" dan ringkasan, misalnya "3 kantong · Rp Y disisihkan".
- Nama tipe kantong dibuat sederhana: "Tabungan", "Dana darurat", dan "Pengeluaran". Kantong yang terhubung ke wishlist ditampilkan sebagai "Untuk: [nama wishlist]".
- Kantong yang terkunci diberi keterangan singkat: "Tidak dihitung ke batas harian."

### 4.9 Keadaan awal (empty state)

Dompet default dengan saldo nol membuat layar terlihat kosong. Tampilkan satu kartu panduan di atas daftar dompet: "Isi saldo awal dompetmu", dengan tombol yang mengarah langsung ke Cocokkan saldo.

### 4.10 Urutan pengerjaan untuk dompet

1. Perbaiki label angka saldo dan tambahkan baris "Disisihkan" (dampak tinggi, risiko rendah).
2. Beri label pada tombol ⚙️ dan 🗑, dan pindahkan hapus ke menu ⋯.
3. Gabungkan aksi pemindahan menjadi satu lembar.
4. Perbaiki alur hapus dompet dan peringatan saldo negatif.
5. Rapikan form tambah dompet dan empty state.

## 5. Ukuran keberhasilan

- Waktu dari buka aplikasi sampai tahu angka "boleh belanja hari ini" (target di bawah 3 detik, tanpa perlu membaca).
- Jumlah langkah untuk mencatat pengeluaran (target 3 ketukan atau kurang).
- Jumlah pengguna yang membuka bantuan atau "Kenapa angka ini?" (menunjukkan istilah masih membingungkan).
- Jumlah koreksi saldo yang dilakukan dengan hapus-buat ulang (target nol setelah Fase 3).

## 6. Urutan kerja yang disarankan

Mulai dari **Fase 1 dan Fase 3**, karena keduanya paling sering dilihat pengguna dan paling kecil risikonya. Fase 2 dan 5 sebaiknya dikerjakan setelah ada umpan balik dari pemakaian nyata.
