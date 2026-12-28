# Laporan Perubahan & Audit — Celengan Kekayaan

Tanggal: 28 Desember 2026  
Lingkungan: Node.js `v22.24.0`, penyimpanan `localStorage` (`celengan_kekayaan_v4`)

---

## 1. Ringkasan Eksekutif

Pembaruan terbaru berfokus pada **perbaikan dan perancangan ulang laporan PDF on-device (`report(per)` di `index.html`)** tanpa menambahkan pustaka luar dan tanpa mengubah format data tersimpan, melengkapi hasil perbaikan sebelumnya (batas mingguan aman, audit keamanan, dan persiapan Capacitor Android):

1. **Bug #1 (`"naik 0%"`):** Diperbaiki lewat `comparePrevText()`. Bila selisih terhadap pembanding `< 1%`, laporan menampilkan `"relatif sama (turun Rp 37.355)"` / `"relatif sama (naik Rp ...)"` / `"sama persis"`, bukan `"naik 0%"`.
2. **Bug #2 (kategori lewat anggaran & `100%`):** `overBud` menampilkan **seluruh** kategori yang melewati anggaran (tanpa memotong diam-diam seperti `Hiburan` `Rp 170.340 / Rp 170.000`), serta memakai `fmtPctOver()` sehingga nilai `sp > B` yang terbulat menjadi `100` selalu ditampilkan sebagai `>100%`.
3. **Struktur PDF 4 Halaman (meluas rapi bila data banyak):**
   - **Hal 1 — Ringkasan:** Status `AMAN`/`WASPADA`/`KRITIS` (`% hari berjalan` vs `% total anggaran terpakai`), 6 kartu KPI (Masuk, Keluar, Selisih, Total saldo, Perubahan saldo bulan lalu jika akurat, Batas belanja per hari/minggu dari fungsi `safe()` yang sama dengan Beranda), panel minggu berjalan & daya beli nyata, tren 6 bulan, dan catatan cepat.
   - **Hal 2 — Anggaran:** Grafik pengeluaran harian (ringkasan bulanan untuk `3m`/`all`), tabel Anggaran vs Realisasi urut `%` tertinggi dengan kategori `0%` diringkas 1 baris, daftar lengkap kategori lewat anggaran, dan grafik donat porsi pengeluaran.
   - **Hal 3 — Uang Ada di Mana:** Pengelompokan murni berbasis flag `isWalletDaily(w)` dan `p.type` (**bukan nama**): `Operasional`, `Terkunci / Komitmen`, `Tabungan`, dengan cek kecocokan jumlah = total dompet, rincian saldo bebas & tiap kantong, pemasukan per kategori, dan ringkasan transfer antar dompet (tidak dihitung sebagai pemasukan/pengeluaran).
   - **Hal 4 — Target & Rencana Aksi:** Dana target (`dayaBeli` dikurangi sisa anggaran kategori belum habis tanpa hitung ganda tagihan yang sudah masuk kategori berbatas), alokasi **waterfall** berurutan mengikuti urutan target di aplikasi, 10 pengeluaran terbesar, dan 2–3 tindakan konkret.
4. **Build & Pengujian:** `sw.js` dinaikkan ke `celengan-v55`, `www/` tersinkronisasi identik, dan **20/20 tes otomatis lulus** (`npm test`).

*(Perubahan giliran sebelumnya — batas mingguan aman `weekBounds()`/`safe()`, audit XSS & `validBackup()`, konfirmasi restore `ACT.rs()`, error `localStorage`, Capacitor 8 Android, serta penghapusan AI — tetap utuh dan seluruh tesnya tetap lulus.)*

---

## 2. Daftar File yang Diubah, Dibuat, atau Dihapus

**Diubah (giliran laporan PDF):**
- `index.html` (~7.393 baris):
  - Fungsi/helper baru & diperbarui: `sec`, `pageHdr`, `rpSign`, `fmtPctOver`, `wrapTxt`, `comparePrevText`, `drawBarRow`, `report(per)` (mengembalikan `{ bytes, name, meta }`)
  - Hook verifikasi: `window.__genReport = report;`
  - Deskripsi modal ekspor PDF: `ACT.rep()`
  - Perbaikan edge case periode `'all'` dengan 1 bulan transaksi (`isExplicitMonth` dan `singleMonth` mencegah panggilan `mlab('all')` yang menghasilkan `"undefined all"`)
  - Perbaikan bug label subtitle kartu Hal 3 (`k[2]` kode warna hex → `k[3]` teks keterangan)
  - Penyesuaian lebar/ukuran/margin kanan pada Hal 1 (baris status), Hal 2 (daftar lewat anggaran), dan Hal 3 (saldo dompet & total transfer) agar tetap rapi di dalam kotak/tabel termasuk saat dirender dengan font pengganti yang lebih lebar
- `sw.js` (versi cache `celengan-v54` → `celengan-v55`)
- `test/app-logic.test.js` (penambahan helper `decodePdf()`, `assertValidPdf()`, serta tes #17–#20 untuk skenario referensi Des 2026, anti-hitung-ganda tagihan, awal bulan/bulan lalu/`3m`/`all`/kosong/pool negatif, dan paginasi 30+ kategori & 30+ kantong)
- `www/*` (disinkronkan via `npm run build:www`)
- `REPORT.md` (diperbarui dengan hasil audit PDF)

**File giliran sebelumnya (tetap aktif):**
- `package.json`, `manifest.webmanifest`, `capacitor.config.json`, `CAPACITOR.md`

**Dihapus:**
- Tidak ada file proyek yang dihapus pada giliran ini. Berkas bantu sementara inspeksi visual (`.pdf-check/`, `/tmp/cek-des2026.pdf`, `/tmp/Fontmap.GS`) telah dihapus setelah pemeriksaan selesai.

---

## 3. Aturan Ambang Status, Rumus, & Contoh Hitungan (Referensi 28 Des 2026)

### A. Aturan Perbaikan Bug #1 & #2
- **Bug #1 (`comparePrevText`):**
  - Menghitung `diff = exT - compPrev`, `pct = (diff / compPrev) * 100`.
  - Untuk bulan berjalan (`isCur`), pembanding adalah laju pro-rata hari yang sama bulan lalu: `prevExp * (days / daysInYm(prevYm))`.
  - Jika `|pct| < 1%`: tulis `"relatif sama (turun Rp X)"` atau `"relatif sama (naik Rp X)"` (atau `"sama persis"` jika `diff === 0`).
  - Jika `|pct| >= 1%`: tulis `"naik N%"` atau `"turun N%"` dengan `Math.abs(Math.round(pct))`.
  - **Uji referensi Des 2026:** `Rp 8.795.211` vs laju 28 hari Nov `Rp 8.832.566` → `diff = -37.355` (`-0,42%`) → tampil **`"relatif sama (turun Rp 37.355)"`**, tidak pernah `"naik 0%"`.
- **Bug #2 (`fmtPctOver` & `overBud`):**
  - `fmtPctOver(sp, B)`: jika `sp > B && Math.round(sp / B * 100) <= 100`, kembalikan `">100%"`.
  - `overBud`: seluruh kategori `limit` dengan `sp > B` diurutkan berdasarkan `%` tertinggi.
  - Pada Catatan Cepat Hal 1 ditampilkan hingga 12 kategori inline lalu `"+N lainnya"` bila melebihi 12; pada Hal 2 **seluruh** kategori lewat anggaran dicetak penuh (otomatis lanjut halaman bila perlu).
  - **Uji referensi Des 2026:** `Hiburan` (`Rp 170.340 / Rp 170.000`, `100,2%`) tampil **`>100%`** dan tercantum bersama 6 kategori over-budget lainnya (total 7).

### B. Ambang Status Keuangan (Hal 1)
- **`BELUM ADA DATA`**: `inc === 0 && exT === 0 && tx.length === 0`.
- **`KRITIS`**: salah satu terpenuhi:
  - `net < 0` (pengeluaran melebihi pemasukan), ATAU
  - `isCur && dayaBeli < 0` (daya beli negatif setelah tagihan rutin), ATAU
  - `budPct > 100` (total pemakaian anggaran melampaui 100%), ATAU
  - `isCur && (budPct - timePct) >= 20` (laju anggaran ≥ 20 poin di atas hari berjalan).
- **`WASPADA`**: tidak Kritis, dan salah satu terpenuhi:
  - `budPct >= 85`, ATAU
  - `isCur && (budPct - timePct) >= 10`, ATAU
  - `overBud.length > 0` (ada minimal 1 kategori melewati anggaran), ATAU
  - `inc > 0 && sr < 10` (rasio tabungan di bawah 10%).
- **`AMAN`**: kondisi selain di atas.
- **Uji referensi Des 2026 (28/31 hari = `90,3%`):** `budPct = 8.789.165 / 11.185.000 = 78,6%`, `net = +4.293.215`, `dayaBeli = +4.276.215`, `overBud = 7` → status **`WASPADA`**.

### C. Batas Per Hari & Per Minggu (`safe()`, sama persis dengan Beranda)
```text
daysFromWeekStart = daysInMonth - startDay + 1
pool              = bal + weekSpent - bills - extra
baseDaily         = max(0, pool / daysFromWeekStart)
weekLimit         = max(0, round(baseDaily * weekDays))
weekRemaining     = weekLimit - weekSpent
dailyAllow        = max(0, round(max(0, weekRemaining) / weekDaysLeft))
todayLimit        = max(0, round(max(0, weekLimit - prevWeekSpent) / weekDaysLeft))
todayRemaining    = todayLimit - todaySpent
tomorrowPerDay    = futureWeekDays > 0 ? max(0, round(max(0, weekRemaining) / futureWeekDays)) : 0
```
Hanya ditampilkan untuk bulan berjalan (`isCur`). Untuk bulan lalu, `'3m'`, dan `'all'`, batas per hari/minggu dan sisa hari disembunyikan dan diganti rata-rata pengeluaran per hari + catatan periode.

### D. Perubahan Total Saldo dari Bulan Lalu (Hal 1)
Ditampilkan hanya bila `isCur === true`, terdapat transaksi bulan sebelumnya (`ym < cm`), dan tidak ada transaksi `adjust` dengan judul mengandung `"saldo awal"` pada bulan berjalan. Rumus: `balDelta = inc - exT - curGoals + balDeltaAdj`. Bila syarat tidak terpenuhi, ditampilkan **`"belum tersedia"`** beserta alasan singkat.

### E. Pengelompokan Saldo Berbasis Flag (Hal 3)
Tidak pernah membaca nama dompet atau kantong:
- **`Operasional`** = `mainBal(w)` untuk `isWalletDaily(w)` + kantong `spending` di dalam dompet `isWalletDaily(w)`.
- **`Terkunci / Komitmen`** = semua kantong `emergency` + kantong `spending` di dalam dompet `!isWalletDaily(w)`.
- **`Tabungan`** = `mainBal(w)` untuk `!isWalletDaily(w)` + semua kantong `saving`.
- Dijamin: `Operasional + Terkunci/Komitmen + Tabungan === totalSaldo`.

### F. Dana Target & Alokasi Waterfall (Hal 4)
Rumus menghindari hitung ganda tagihan rutin yang sudah termasuk di dalam kategori `limit`:
```text
billsDueList        = jadwal aktif expense dengan nextDate <= bulan berjalan
billsLeft           = sum(billsDueList.amount)
dayaBeli            = net - billsLeft
billCoveredByBudget = jumlah bagian tagihan pada kategori limit yang masih punya sisa anggaran
extraRemBud         = max(0, remBudNotExhausted - billCoveredByBudget)
targetPool          = isCur ? (dayaBeli - extraRemBud) : dayaBeli
```
**Contoh hitungan Des 2026 (tagihan `Biaya Admin` `Rp 17.000` bertipe `tracking`):**
- `inc = Rp 13.088.426`, `exT = Rp 8.795.211`, `net = Rp 4.293.215`
- `totalBudgeted = Rp 11.185.000`, `totalLimitSpent = Rp 8.789.165`, `remBudNotExhausted = Rp 2.996.175`
- `billsLeft = Rp 17.000`, `billCoveredByBudget = Rp 0` (karena `Biaya Admin` bertipe `tracking`)
- `dayaBeli = 4.293.215 - 17.000 = Rp 4.276.215`
- `targetPool = 4.276.215 - 2.996.175 = Rp 1.280.040`
- **Alokasi waterfall berurutan (sisa target: Ganti Ban Motor `Rp 800.000`, Sepatu Lari `Rp 1.000.000`, Headset Baru `Rp 500.000`):**
  1. `Ganti Ban Motor`: alokasi `Rp 800.000` → sisa pool `Rp 480.040`, est. `ceil(800.000 / 1.280.040) = 1 bln` (**Terpenuhi**)
  2. `Sepatu Lari`: alokasi `Rp 480.040` → sisa pool `Rp 0`, kumulatif `1.800.000` → est. `ceil(1.800.000 / 1.280.040) = 2 bln` (**Bertahap**)
  3. `Headset Baru`: alokasi `Rp 0`, kumulatif `2.300.000` → est. `ceil(2.300.000 / 1.280.040) = 2 bln` (**Antre**)
- Jika `targetPool <= 0`, alokasi `0` dan estimasi tertulis **`"belum bisa diperkirakan"`**.
- *(Kasus tagihan di dalam kategori `limit` diverifikasi terpisah oleh tes #18: `2.000.000 - 600.000 = 1.400.000`, bukan `1.100.000`.)*

---

## 4. Hasil `npm run build:www` & Konsistensi `www/`

```bash
npm run build:www && diff -q index.html www/index.html && diff -q sw.js www/sw.js && diff -q manifest.webmanifest www/manifest.webmanifest
```
Hasil: **exit code 0** — seluruh file di `www/` identik byte-per-byte dengan sumber (`sw.js`: `celengan-v55`).

---

## 5. Hasil `npm test` (Output Penuh — 20/20 Lulus)

```text
> celengan-keuangan@1.0.0 test
> node --test test/app-logic.test.js

TAP version 13
ok 1 - All inline scripts in index.html parse cleanly without syntax errors (16.55ms)
ok 2 - AI files and references are completely removed from client & server (1.86ms)
ok 3 - App boots cleanly without ReferenceError and renders tabs/modals (47.89ms)
ok 4 - A1: calculateBudgetFunding ignores tracking/income categories and sums per-category remaining (7.44ms)
ok 5 - A2, A5, A6: evalAB uses proportional rounding, clamps down, and includes zero-spend months in divisor (8.83ms)
ok 6 - A3 & A4: ACT.apAB and FORMS.ecat store monthly budgets in c.bm[m] without mutating historical c.budget (10.93ms)
ok 7 - A7 & A8: budgetFundingCardHTML hides unallocated status on past months & ACT.sweep confirms mid-month (13.36ms)
ok 8 - A9 & A10: trendCard, REP, and histAnalyticsView use pro-rata comparison and unified calendar days (12.42ms)
ok 9 - server.js serves built www/ and returns 404 for missing static assets and /api/ai/* (210.84ms)
ok 10 - weekBounds clips Monday-Sunday window at month start and end (9.52ms)
ok 11 - safe() computes weekly limit without double counting and handles overspend, redistribution, zero balance, bills, and non-daily spend (51.29ms)
ok 12 - Security: validBackup rejects non-string optional fields and prototype keys; accepts valid legacy backup (8.23ms)
ok 13 - ACT.rs confirms before overwriting data, then restores on ACT.yes() (10.31ms)
ok 14 - XSS & UI: ACT.ab escapes icon/name, and ACT.whyWeekly/ACT.sim render weekly metrics cleanly (12.54ms)
ok 15 - save() catches QuotaExceededError and sets SAVE_FAILED with user-facing toast (9.08ms)
ok 16 - Capacitor native guards skip SW, share PDF via Filesystem+Share, and handle backButton (39.13ms)
ok 17 - PDF report: Dec 2026 reference scenario fixes Bug #1 (no "naik 0%") and Bug #2 (Hiburan >100%) and matches target pool (52.83ms)
ok 18 - PDF report: unpaid bill inside limit category is NOT double-counted in targetPool (14.94ms)
ok 19 - PDF report: start of month with no expenses, past month, 3m, all, empty data, and negative target pool (93.63ms)
ok 20 - PDF report: 30+ categories and 30+ pockets paginate cleanly without clipping (64.26ms)
1..20
# tests 20
# suites 0
# pass 20
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 857.321995
```

---

## 6. Hasil Pemeriksaan Visual PDF per Halaman

PDF referensi Des 2026 (4 halaman) dirender ke PNG menggunakan **Ghostscript 9.55.0** (lewat `Fontmap.GS` sementara yang memetakan `Helvetica`/`Helvetica-Bold` ke `/usr/share/fonts/truetype/dejavu/DejaVuSans*.ttf` karena berkas font `NimbusSans` tidak terpasang di container):

- **Hal 1 — Ringkasan:** Header hijau tua & garis emas rapi, banner status `WASPADA` beserta bar `Hari berjalan: 90%` dan `Anggaran terpakai: 79% (Rp 8.789.165 / Rp 11.185.000)` berada di dalam kotak krem, 6 kartu KPI sejajar, panel batas mingguan & daya beli terbaca jelas, grafik tren 6 bulan tidak bertabrakan, dan 3 poin Catatan Cepat terbungkus rapi (`relatif sama (turun Rp 37.355)` serta 7 kategori lewat anggaran termasuk `Hiburan (>100%)`).
- **Hal 2 — Anggaran:** Grafik pengeluaran harian jelas (`Puncak: Rp 4.000.000`), tabel Anggaran vs Realisasi terurut `%` tertinggi dengan `Hiburan >100%` dan `1 kategori 0% belum terpakai (Pendidikan)` diringkas 1 baris, seluruh 7 item `Kategori Lewat Anggaran` muat rapi di batas kanan, dan grafik donat + legenda seimbang.
- **Hal 3 — Uang Ada di Mana:** 3 kartu kelompok menampilkan keterangan teks yang benar (`Dompet harian & kantong belanja`, `Kantong darurat & komitmen non-harian`, `Dompet non-harian & kantong tabungan` — perbaikan dari bug kode warna hex), baris cek kecocokan hijau = total dompet, tabel rincian dompet & kantong serta `Total dipindahkan` rata kanan rapi, dan pemasukan per kategori bersih.
- **Hal 4 — Target & Rencana Aksi:** Kotak rumus dana target (`Rp 1.280.040`) bersih, tabel alokasi waterfall 3 target lengkap (`Terpenuhi` / `Bertahap` / `Antre`), 10 pengeluaran terbesar terurut rapi, dan 3 tindakan konkret bernomor jelas.

*Catatan font:* DejaVuSans memiliki lebar karakter lebih besar daripada Helvetica bawaan PDF; karenanya pada viewer native (Chrome, Adobe, Android/iOS) ruang kosong kanan akan terasa sedikit lebih lega.

---

## 7. Hal yang Belum Terverifikasi & Asumsi

### Belum Terverifikasi
- **Render dengan font native `Helvetica`** di viewer PDF nyata (Adobe, Chrome PDF viewer, iOS/Android Preview) — container hanya menyediakan Ghostscript dengan substitusi `DejaVuSans`.
- **Inspeksi visual PDF 5+ halaman (30+ kategori & 30+ kantong)** — paginasi dan validitas stream sudah diuji otomatis di tes #20, tetapi tidak dirender ke PNG satu per satu.
- **Alur ekspor/bagikan PDF di perangkat Android/iOS fisik & browser nyata** (tidak ada browser/emulator di lingkungan ini).
- **Data cadangan JSON asli pengguna** — pengujian memakai skenario referensi sintetis.
- **Audit `npm audit`** — belum ada `package-lock.json` di lingkungan ini.

### Asumsi yang Dipakai
- Kategori `Biaya Admin` diasumsikan bertipe `tracking` (sesuai konfigurasi bawaan aplikasi), sehingga tagihan `Rp 17.000` tidak mengurangi sisa anggaran kategori `limit`.
- Kantong bertipe `spending` di dalam dompet non-harian (`!isWalletDaily(w)`) dikelompokkan ke `Terkunci / Komitmen`.
- Perubahan total saldo dari bulan lalu hanya ditampilkan untuk bulan berjalan bila sudah ada data bulan lalu dan tidak ada transaksi `adjust` berjudul `"saldo awal"`.
- Alokasi waterfall mengikuti urutan array `S.targets` yang aktif (`stage !== 'done'`).
- Sisa dana target yang dipakai mengestimasi jumlah bulan pelunasan memakai nilai `targetPool` periode yang sedang dilaporkan secara konstan (bukan simulasi bunga atau kenaikan penghasilan).
