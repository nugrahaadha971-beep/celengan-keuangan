# Laporan Perubahan & Audit — Celengan Kekayaan

Tanggal: 28 Desember 2026  
Lingkungan: Node.js `v22.24.0`, penyimpanan `localStorage` (`celengan_kekayaan_v4`)

---

## 1. Ringkasan Eksekutif

Seluruh 4 bagian tugas telah diselesaikan langsung di proyek `celengan-keuangan` tanpa membuat aplikasi baru:

1. **Batas Mingguan Aman (Bagian 1):** Sistem batas harian diganti menjadi batas mingguan Senin–Minggu yang dipotong di awal/akhir bulan (`weekBounds()` & `safe()`), lengkap dengan perhitungan anti-hitung-ganda, kartu hero baru, modal penjelasan `ACT.whyWeekly()`, simulasi target `ACT.sim()`, dan pembaruan teks maskot/form. Flag `daily` pada dompet, kategori, dan transaksi tetap dipertahankan sebagai konsep terpisah.
2. **Audit Keamanan, Tanggal, & Kode Mati (Bagian 2):** Seluruh output HTML dinamis sensitif di-escape (`esc()` pada `ACT.ab()`, `ACT.sim()`, `wOpt()`, `cOpt()`, serta seluruh atribut `data-id` dan `data-fold`), validasi `validBackup()` diperketat terhadap tipe string opsional dan *prototype pollution*, pemulihan cadangan (`ACT.rs()`) wajib konfirmasi modal terlebih dahulu, penanganan error `localStorage` dibedakan (`QuotaExceededError` & `SecurityError`), dan kode mati terkait batas harian telah dibersihkan.
3. **Persiapan Capacitor Android (Bagian 3):** `capacitor.config.json`, dependency Capacitor 8, script `cap:add`/`cap:sync`/`cap:open`, guard native (lewati SW, PDF via `Filesystem` + `Share`, tombol Back Android), dan `CAPACITOR.md` telah ditambahkan.
4. **Build, Sinkronisasi `www/`, & Pengujian (Bagian 4):** `npm run build:www` selesai (`www/` identik dengan sumber), versi cache `sw.js` dinaikkan ke `celengan-v54`, dan **16/16 tes otomatis lulus** (`npm test`).

---

## 2. Daftar File yang Diubah, Dibuat, atau Dihapus

**Diubah:**
- `index.html` (6.893 baris; `weekBounds()`, `safe()`, `save()`, `validBackup()`, `wOpt()`, `cOpt()`, `heroHTML()`, `ACT.whyWeekly()`, `ACT.help()`, `ACT.rs()`, `ACT.sim()`, `ACT.ab()`, escaping `data-id`/`data-fold`, form/label UI batas mingguan, skrip maskot, guard native Capacitor untuk PDF/SW/Back Button, meta description)
- `package.json` (description, dependency Capacitor 8, script `cap:add`, `cap:sync`, `cap:open`)
- `sw.js` (versi cache `celengan-v53` → `celengan-v54`)
- `manifest.webmanifest` (pembaruan `description` ke batas mingguan aman)
- `test/app-logic.test.js` (penambahan mock VM `btoa`/`Capacitor`/`onSetItem`/`swRegister` + 7 tes baru untuk batas mingguan, keamanan, konfirmasi restore, XSS, `QuotaExceededError`, dan guard native Capacitor)
- `www/*` (diperbarui otomatis via `npm run build:www`)

**Dibuat:**
- `capacitor.config.json`
- `CAPACITOR.md`
- `REPORT.md`

**Dihapus:**
- Tidak ada file tambahan yang dihapus pada giliran ini. (File AI lama `ai.js`, `ai-client.js`, `www/ai-client.js`, `lib/ai-logic.js`, `test/ai.test.js`, `test/ai-client.test.js`, `.env.example` telah dihapus pada giliran sebelumnya dan diverifikasi oleh tes #2.)

---

## 3. Detail Rumus Batas Mingguan & Contoh Hitungan

### Periode Minggu (`weekBounds()`, `index.html:1482`)
- Menggunakan minggu kalender **Senin–Minggu**, dipotong ke `[1, daysInMonth]` bulan berjalan.
- Nilai yang dikembalikan: `start`, `end`, `today`, `startDay`, `endDay`, `daysInMonth`, `daysLeftMonth`, `weekDays`, `weekDaysLeft`, `futureWeekDays`.

### Rumus Anti-Hitung-Ganda (`safe()`, `index.html:1516`)
Karena `S.wallets[i].balance` menyimpan **saldo sekarang** (sudah dikurangi transaksi yang tercatat), pengeluaran harian minggu ini (`weekSpent`) ditambahkan kembali ke `pool` lalu dibagi jumlah hari tersisa bulan sejak awal minggu (`daysFromWeekStart`):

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

Pengeluaran **non-harian** (`!isDaily(t)`) tidak masuk ke `weekSpent`, sehingga langsung menurunkan `pool` dan tersebar rata sepanjang `daysFromWeekStart`.

### Contoh Hitungan Konkret (Senin, 28 Desember 2026)
- Kondisi: saldo bebas `Rp1.000.000`, tagihan bulan ini `Rp200.000`, periode minggu terpotong akhir bulan **28–31 Des 2026** (`weekDays = 4`, `daysFromWeekStart = 4`, `weekDaysLeft = 4`, `futureWeekDays = 3`).
- **Sebelum belanja hari ini (`weekSpent = 0`):**
  - `pool = 1.000.000 + 0 - 200.000 = Rp800.000`
  - `baseDaily = 800.000 / 4 = Rp200.000`
  - `weekLimit = Rp800.000` · `weekRemaining = Rp800.000`
  - `dailyAllow = Rp200.000/hari` · `todayLimit = Rp200.000` · `todayRemaining = Rp200.000`
- **Setelah belanja harian `Rp50.000` pada Senin (`bal = 950.000`, `weekSpent = 50.000`):**
  - `pool = 950.000 + 50.000 - 200.000 = Rp800.000`
  - **`weekLimit` tetap `Rp800.000`** (terbukti tidak terhitung dua kali)
  - `weekRemaining = Rp750.000` · `dailyAllow = Rp187.500/hari`
  - `todayLimit = Rp200.000` · `todayRemaining = Rp150.000`
- **Jika boros `Rp300.000` pada Senin (`bal = 700.000`, `weekSpent = 300.000`):**
  - `weekLimit = Rp800.000` · `weekRemaining = Rp500.000`
  - `todayRemaining = −Rp100.000` · `tomorrowPerDay = round(500.000 / 3) = Rp166.667/hari`
- **Hari berikutnya (Selasa 29 Des, setelah Senin `Rp50.000`, Selasa `Rp0`):**
  - `weekDaysLeft = 3`, `prevWeekSpent = 50.000`
  - `weekLimit = Rp800.000` · `weekRemaining = Rp750.000`
  - `dailyAllow = Rp250.000/hari` · `todayLimit = Rp250.000` · `todayRemaining = Rp250.000` (sisa otomatis terbagi rata).

*(Seluruh angka di atas juga diverifikasi otomatis oleh tes #10 dan #11.)*

---

## 4. Audit Keamanan, Tanggal, `localStorage`, & Kode Mati

### Keamanan (XSS & Validasi Data)
- **`ACT.ab()` (`index.html:4884`):** `${r.icon}` diperbaiki menjadi `${esc(r.icon)}` (mencegah injeksi HTML via ikon kategori dari cadangan JSON).
- **`ACT.sim()` (`index.html:4864, 4867`):** Handler inline `oninput="wcCalc('${t.id}')"` diperbaiki menjadi `oninput="wcCalc(${esc(JSON.stringify(t.id))})"`.
- **`wOpt()` & `cOpt()` (`index.html:2281, 2284`):** Atribut `value="${w.id}"` / `value="${c.id}"` kini memakai `esc()`.
- **Sapuan atribut `data-id` & `data-fold` (`index.html:2708–4446`):** Seluruh interpolasi `data-id` dan `data-fold` yang sebelumnya mentah kini dibungkus `esc()`.
- **`validBackup()` (`index.html:2218`):** Ditambahkan pemeriksaan `optStr` untuk seluruh field string opsional (`icon`, `type`, `title`, `note`, `walletId`, `toWalletId`, `categoryId`, `pocketId`, `person`, `stage`, `freq`, `nextDate`, `deadline`, `createdAt`, `completedAt`, serta array legacy `recurring` & `wishlist`) dan `hasBadKey` untuk menolak kunci `__proto__`, `constructor`, dan `prototype` (termasuk di dalam `config` dan `c.bm`).
- **Konfirmasi Restore (`ACT.rs()`, `index.html:4723`):** Sebelum menimpa data, modal `info()` menampilkan ringkasan jumlah dompet, transaksi, kategori, kantong, target & wishlist, serta tagihan & rutin. State `S` hanya ditimpa setelah pengguna menekan konfirmasi (`YES`).

### Tanggal & `localStorage`
- **Tenggat Target (`index.html:4336`):** Selisih tanggal `deadline` kini dikurangi tengah malam lokal (`new Date(today() + 'T00:00:00')`), bukan timestamp jam berjalan.
- **Filter prefix tanggal:** `spentByCat`, `totalBalanceCard`, `render` (`mtx`), dan `safe()` menjaga `String(t.date || '')` agar tidak melempar error bila ada record rusak.
- **`save()` (`index.html:1167`):** Menangkap error `localStorage.setItem` dengan pesan spesifik untuk `QuotaExceededError` ("Penyimpanan penuh...") dan `SecurityError` ("Penyimpanan lokal diblokir (mode privat)..."), serta mengaktifkan flag `SAVE_FAILED = true`.

### Kode Mati
- **Dihapus:** `untilPayday()`, `billDue()`, `billDay()`, `dayOut()`, `rollCarry()`, `cashCard()`, opsi/penyimpanan `rollMode` pada `FORMS.set()`, `ACT.whyDaily()` (diganti `ACT.whyWeekly()`), dan variabel `mt` tidak terpakai di `budgetMood()`.
- **Sengaja dipertahankan:**
  - `BLN_FULL`, `BILL_TPL` (dipakai pada form/laporan).
  - `migCat`, `migBud`, `dropBdg`, `migInc`, `migPlan`, `renameKouta`, `runSchedules` (dibutuhkan untuk kompatibilitas migrasi cadangan lama).
  - Kunci internal `S.config.showDailyLimit` (label UI diubah ke *"Boleh belanja minggu ini"*) agar `localStorage`/backup lama tetap kompatibel.
  - Flag `daily` pada dompet, kategori, dan transaksi (konsep terpisah sesuai spesifikasi).
  - Komentar CSS lama `/* v10: batas harian + saldo jadi satu highlight */` (`index.html:5780`) dan blok duplikat CSS `.pl-sum` tidak disentuh agar diff tetap minimal.
- **Grep konfirmasi sisa referensi lama:** `grep -nE 'untilPayday|rollCarry|dayOut|whyDaily|rollMode|cashCard|billDue|billDay|batas harian|jatah hari|harian aman|batas hari' index.html` hanya menyisakan 1 komentar CSS baris 5780.

---

## 5. Persiapan Capacitor (Android)

- **Alasan versi Capacitor 8:** Diperiksa langsung lewat npm registry — Capacitor 9 (`@capacitor/cli@9.2.1`) mensyaratkan `node >= 24.0.0`, sedangkan lingkungan ini memakai **Node `v22.24.0`**. Karena itu dipasang seri stabil **Capacitor 8** yang kompatibel dengan Node `>= 22.0.0`:
  - Runtime: `@capacitor/core@^8.7.2`, `@capacitor/android@^8.7.2`, `@capacitor/app@^8.1.3`, `@capacitor/filesystem@^8.1.7`, `@capacitor/share@^8.0.4`
  - Dev: `@capacitor/cli@^8.7.2`
- **Konfigurasi:** `capacitor.config.json` berisi `appId: "com.celengan.kekayaan"`, `appName: "Celengan Kekayaan"`, `webDir: "www"`.
- **Script `package.json`:** `cap:add`, `cap:sync` (`npm run build:www && npx cap sync android`), `cap:open`, dan `build:www`.
- **Guard Native (`window.Capacitor.isNativePlatform()`):**
  - Melewati registrasi Service Worker (`index.html:6573`).
  - Ekspor & buka PDF memakai `Filesystem.writeFile({ directory: 'CACHE' })` lalu `Share.share()` (`index.html:6506–6543`).
  - Tombol Back Android menutup overlay/modal teratas (`#pks`, `#pki`, `#cv`, `#ov`) terlebih dahulu, atau memanggil `App.minimizeApp()` jika tidak ada modal terbuka (`index.html:6576–6586`).
- **Panduan:** Ditulis lengkap dalam Bahasa Indonesia di `CAPACITOR.md`.

---

## 6. Hasil `npm run build:www` & Konsistensi `www/`

Perintah yang dijalankan:
```bash
npm run build:www && diff -q index.html www/index.html && diff -q sw.js www/sw.js && diff -q manifest.webmanifest www/manifest.webmanifest
```
Hasil: **exit code 0** (`ALL_WWW_IDENTICAL`).
- `index.html`: 6.893 baris
- `www/index.html`: 6.893 baris (identik byte-per-byte)
- `sw.js` & `www/sw.js`: identik (`V = 'celengan-v54'`)
- `manifest.webmanifest` & `www/manifest.webmanifest`: identik

---

## 7. Hasil `npm test` (Output Penuh)

```text
> celengan-keuangan@1.0.0 test
> node --test test/app-logic.test.js

TAP version 13
ok 1 - All inline scripts in index.html parse cleanly without syntax errors (17.09ms)
ok 2 - AI files and references are completely removed from client & server (1.85ms)
ok 3 - App boots cleanly without ReferenceError and renders tabs/modals (57.19ms)
ok 4 - A1: calculateBudgetFunding ignores tracking/income categories and sums per-category remaining (7.54ms)
ok 5 - A2, A5, A6: evalAB uses proportional rounding, clamps down, and includes zero-spend months in divisor (9.02ms)
ok 6 - A3 & A4: ACT.apAB and FORMS.ecat store monthly budgets in c.bm[m] without mutating historical c.budget (11.18ms)
ok 7 - A7 & A8: budgetFundingCardHTML hides unallocated status on past months & ACT.sweep confirms mid-month (11.69ms)
ok 8 - A9 & A10: trendCard, REP, and histAnalyticsView use pro-rata comparison and unified calendar days (12.37ms)
ok 9 - server.js serves built www/ and returns 404 for missing static assets and /api/ai/* (235.61ms)
ok 10 - weekBounds clips Monday-Sunday window at month start and end (7.60ms)
ok 11 - safe() computes weekly limit without double counting and handles overspend, redistribution, zero balance, bills, and non-daily spend (48.13ms)
ok 12 - Security: validBackup rejects non-string optional fields and prototype keys; accepts valid legacy backup (9.08ms)
ok 13 - ACT.rs confirms before overwriting data, then restores on ACT.yes() (11.26ms)
ok 14 - XSS & UI: ACT.ab escapes icon/name, and ACT.whyWeekly/ACT.sim render weekly metrics cleanly (13.31ms)
ok 15 - save() catches QuotaExceededError and sets SAVE_FAILED with user-facing toast (9.10ms)
ok 16 - Capacitor native guards skip SW, share PDF via Filesystem+Share, and handle backButton (40.08ms)
1..16
# tests 16
# suites 0
# pass 16
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 680.344141
```

Catatan pembaruan tes: 9 tes lama tetap utuh dan lulus tanpa ada yang dihapus. 7 tes baru ditambahkan (#10–#16).

---

## 8. Pengujian Browser

**tidak diuji di browser** — pemeriksaan shell (`which chromium chromium-browser google-chrome firefox` dan cek modul `playwright`) mengembalikan `NO_BROWSER` / `NO_PW`. Pengujian render/logika telah dilakukan melalui lingkungan `vm` Node.js di `test/app-logic.test.js` dan build server diverifikasi terkompilasi.

---

## 9. Hal yang Belum Terverifikasi & Risiko/Rekomendasi

### Belum Terverifikasi
- **Tampilan & console di browser nyata** (Chromium/Safari/WebView Android).
- **Build APK & uji di perangkat Android nyata** (folder `android/` belum digenerate dan belum dibuka di Android Studio).
- **Migrasi dengan file cadangan asli pengguna** (hanya diuji memakai objek backup legacy sintetis di tes #12).
- **Audit kerentanan dependensi (`npm audit`)** — file `package-lock.json` tidak ditemukan (`NO_LOCK`) di lingkungan ini.

### Risiko & Rekomendasi (≤ 5)
1. **Jalankan `npm install` + `npm audit` di mesin lokal** agar `package-lock.json` terbentuk dan status keamanan dependensi dapat diperiksa.
2. **Cadangkan data asli sebelum membuka versi baru** (`Cadangkan → Salin JSON`) lalu uji impor di browser terlebih dahulu.
3. **Uji tampilan kartu hero batas mingguan di layar ponsel sempit** (≤ 360px) untuk memastikan grid `.hero-week-grid` tidak memotong nominal besar.
4. **Hapus komentar/duplikat CSS lama pada iterasi terpisah** (mis. baris 5780 dan blok `.pl-sum` ganda) jika nanti ingin merapikan stylesheet.
5. **Uji alur PDF + tombol Back di perangkat Android fisik** setelah `cap:sync` dan build APK dari Android Studio.

---

## 10. Langkah Manual untuk Pengguna

1. Jalankan di terminal lokal: `npm install`, `npm run cap:add` (sekali saja), lalu `npm run cap:sync`.
2. Buka proyek di Android Studio dengan `npm run cap:open`, tunggu Gradle sync, lalu build APK melalui **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
3. Sebelum mengganti aplikasi lama di HP/browser, salin cadangan JSON dari menu **Cadangkan**.
4. Di browser web (PWA), muat ulang halaman agar Service Worker memperbarui cache ke `celengan-v54`.

---

## Daftar periksa untuk Claude

- [x] Batas mingguan Senin–Minggu terpotong di awal dan akhir bulan (`weekBounds()`)
- [x] Pengeluaran harian minggu ini tidak terhitung dua kali di `safe()` (dibuktikan dengan contoh Rp1.000.000 / tagihan Rp200.000 / belanja Rp50.000)
- [x] Flag `daily` pada dompet, kategori, dan transaksi tetap dipertahankan
- [x] Kartu hero, `ACT.whyWeekly()`, `ACT.sim()`, form, dan maskot diperbarui ke batas mingguan
- [x] Sisa referensi fungsi/label batas harian dibersihkan (1 komentar CSS lama dicatat)
- [x] Output dinamis sensitif (`ACT.ab()`, `ACT.sim()`, `wOpt()`, `cOpt()`, `data-id`, `data-fold`) sudah di-escape
- [x] `validBackup()` memeriksa field string opsional & menolak kunci prototype pollution
- [x] `ACT.rs()` meminta konfirmasi modal sebelum menimpa data
- [x] Error `localStorage` (`QuotaExceededError` & `SecurityError`) tertangani dengan toast
- [x] `capacitor.config.json`, dependensi Capacitor 8 (kompatibel Node 22), script `cap:*`, guard native, dan `CAPACITOR.md` tersedia
- [x] `sw.js` dinaikkan ke `celengan-v54` dan `www/` identik dengan sumber setelah `npm run build:www`
- [x] Seluruh 16/16 tes di `test/app-logic.test.js` lulus
- [ ] Uji langsung di browser nyata (tidak tersedia di lingkungan ini — ditandai `"tidak diuji di browser"`)
- [ ] Build APK & uji di perangkat Android nyata (perlu dilakukan pengguna via Android Studio)
- [ ] Uji impor memakai file cadangan JSON asli pengguna
- [ ] Jalankan `npm audit` setelah `package-lock.json` tersedia
