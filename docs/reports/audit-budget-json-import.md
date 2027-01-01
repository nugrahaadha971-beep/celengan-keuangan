# Audit Teknis (Read-Only): Titik Integrasi Impor `.json` Anggaran

- **Tanggal audit:** 31 Desember 2026
- **Status:** Selesai — **read-only**, tidak ada kode aplikasi yang diubah, dihapus, atau ditulis ulang.
- **File diperiksa:** `index.html`, `www/index.html`, `sw.js`, `www/sw.js`, `manifest.webmanifest`, `www/manifest.webmanifest`, `package.json`, `test/app-logic.test.js`.

---

## 1. Struktur UI & Modal Evaluasi Anggaran

### Lokasi Aktual di `index.html`
| Komponen | Lokasi / Baris | Detail Aktual |
|---|---|---|
| Tab **Anggaran & Kategori** (`OP.has('categories')`) | `index.html:4140–4158` | Header kartu menampilkan judul `"Anggaran & Kategori"` dan dua tombol: `<button data-a="ab">Evaluasi</button>` (`4143`) dan `<button data-a="f" data-v="cat">+</button>` (`4144`). |
| Pintu masuk kedua ke Evaluasi (`analyze3()`) | `index.html:2136` | Tombol `<button data-a="ab">Lihat saran budget</button>` di dalam modal *Analisa 3 Bulan*. |
| Pencarian, kartu total & daftar grup | `index.html:3885–3944` | `catBody()` (`3910–3917`) merender `<input name="cq">`, `budgetFundingCardHTML()` (`3914`), dan `#cl` berisi `catInner()` (`3885–3908`). |
| Filter bulan aktif | Global `MF` (`1154`) | Bernilai `'YYYY-MM'` atau `'all'`. Di tab Anggaran/Evaluasi, `'all'` selalu dinormalisasi ke `ymOf()` (`3131`, `3814`, `3887`, `4873`, `4896`). |
| Fungsi hitung evaluasi | `evalABWindow()` (`2057–2064`) & `evalAB(targetYm)` (`2066–2089`) | Menghitung jendela maks. 3 bulan selesai (`[-3, -2, -1]` dari `ymOf()`, termasuk bulan Rp 0). Mengembalikan array `{ id, name, icon, old, nb, avg, code, n, fromYm, toYm }`. |
| Handler modal Evaluasi Budget | `ACT.ab()` (`4872–4894`) | Menyimpan hasil ke variabel global `AB` (`1153`), lalu memanggil `info('Evaluasi Budget', ...)` (`4879`). Tidak ada `<form>`; tombol `<button data-a="apAB">Terapkan semua</button>` (`4890`) hanya dirender bila `AB.length > 0`. |
| Handler Terapkan evaluasi | `ACT.apAB()` (`4895–4908`) | Melakukan loop `AB`, menulis `c.bm = c.bm || {}; c.bm[m] = r.nb;`, memanggil `closeM()`, dan `toast(...)`. |
| Wadah & CSS modal | `.ov` / `.mod` (`568–586`, `655–656`, `574–577`, `7107–7108`) | Desktop/tablet: `max-width: 480px; max-height: 88vh; overflow-y: auto`. Mobile: *bottom sheet* `max-height: min(92vh, calc(var(--vvh, 100vh) - 8px))`. |

### Rekomendasi Penempatan UI Minimal (Aman di Mobile & Tablet)
Di dalam `ACT.ab()` (`4879–4893`), pisahkan menjadi **dua bagian visual di dalam satu modal** agar pengguna tetap bisa mengimpor JSON meskipun riwayat bulan lalu kosong (`AB.length === 0`):
1. **Atas (opsional collapsible / blok ringkas):** Saran otomatis `evalAB()` beserta tombol `Terapkan semua` (`data-a="apAB"`).
2. **Bagian Impor JSON Anggaran (di bawah saran otomatis, di atas keterangan rumus baris `4892`):**
   - Baris aksi 2 kolom memakai class `.g2` (`584–585`) atau flex-wrap: tombol **Impor JSON** (`<input type="file" accept=".json,application/json" hidden>` terhubung ke tombol) dan tombol **Template JSON** (unduh atau salin ke clipboard/textarea fallback untuk Android/Capacitor).
   - Opsi **cakupan bulan** (`<select>` atau segmented control):
     - Default: **Bulan terpilih saja (`m`)** — menulis ke `c.bm[m]` (aman bagi arsip bulan lalu).
     - Opsional sekunder (berperingatan tegas): **Juga jadikan bawaan bulan mendatang** (lihat risiko bagian 2).
     - *Catatan teknis:* Setiap `<select>` baru di dalam `.mod` otomatis di-enhance oleh `MutationObserver` (`4943–4985`) menjadi bottom-sheet picker (`#pks`, `z-index: 90`). Gunakan segmented pill (`<button type="button" class="pl-pill">`) bila ingin pilihan 2 opsi cepat tanpa overlay bertumpuk.
   - **Textarea cadangan (opsional collapsible `<details class="opt-fold">`)** untuk tempel JSON manual jika file picker diblokir atau di WebView Android.
   - **Tabel/kartu preview perubahan** memakai pola kartu ringkas `.it.c` (seperti baris saran `4883–4888`, bukan `<table>` lebar) agar tidak memicu *horizontal scroll* pada layar 360px: tampilkan nama kategori (di-`esc()`), pagu lama → pagu baru, selisih, status kecocokan (`Cocok ID`, `Cocok Nama`, `Tidak ditemukan`, `Dilewati/tracking`), serta ringkasan **Total Dianggarkan baru & dampak vs Dana Operasional** (`over_allocated` jika melebihi).
   - Tombol **Terapkan Impor** terpisah (`data-a="apBudJson"`), *disabled* selama belum ada item valid yang ter-preview.

---

## 2. Skema Data & Penyimpanan Anggaran

### Struktur Objek Kategori (`S.categories[]`)
Berdasarkan `NC()` (`1020–1031`), `incMk()` (`1016–1018`), `FORMS.cat()` (`2768–2797`), dan `FORMS.ecat()` (`3128–3180`):

```js
{
  id: 'k1',                  // string unik (seed: 'k1'..'k27', income: 'ik1'..'ik6', baru: uid('c'))
  name: 'Makan & Minum',     // string (cek unik case-insensitive per kind saat tambah manual)
  icon: '🍽️',                // string emoji
  kind: 'expense',           // 'expense' | 'income' (fallback: c.kind || 'expense')
  type: 'limit',             // 'limit' | 'tracking' (kategori tracking tidak masuk total anggaran)
  budget: 1500000,           // number — pagu DEFAULT GLOBAL (fallback jika c.bm[m] tidak ada)
  bm: { '2026-12': 1600000 },// OPSIONAL object map YYYY-MM -> number (pagu khusus bulan m)
  daily: true,               // OPSIONAL boolean (ikut batas mingguan/harian; fallback DAILY_DEF)
  group: '...'               // OPSIONAL string (fallback GRP[c.name] || GORD[7])
}
```

### Persistensi Data
- **Mekanisme:** `localStorage` murni (tidak menggunakan `IndexedDB` / `Dexie`).
- **Kunci:** `K = 'celengan_kekayaan_v4'` (`871`), migrasi legacy `K_LEGACY` dihapus saat `save()`, dan versi skema `APPV = 4` (`873`).
- **Fungsi simpan:** `save()` (`1167–1184`) mereset cache `_SPC = null`, menyetel `S.config.ver = APPV`, lalu `localStorage.setItem(K, JSON.stringify(S))`. Error `QuotaExceededError` & `SecurityError` sudah ditangani dengan `SAVE_FAILED = true` dan `toast(...)`.
- **Auto-save global:** Listener klik `[data-a]` (`5073–5079`) dan submit `#mf` (`5081–5096`) **otomatis memanggil `save(); render();`** setelah setiap handler `ACT[...]` selesai dieksekusi.
  - *Peringatan penting:* Karena klik tombol yang membuka file picker atau membatalkan aksi juga memicu `[data-a]` → `save(); render();`, hindari menyimpan state sementara preview ke dalam `S`; simpan di variabel modul (mis. `BJ_PREVIEW`) seperti pola `AB` (`1153`).

### Pagu Bulan Terpilih (`c.bm[m]`) vs Pagu Default Global (`c.budget`)
Helper tunggal pembaca pagu (`1600`):
```js
const bud = (c, m) => (m && m !== 'all' && c.bm && c.bm[m] != null) ? c.bm[m] : c.budget;
```
- **Menulis ke bulan terpilih (`c.bm[m]`):** Pola aman yang sudah dipakai oleh `ACT.apAB()` (`4901–4902`) dan `FORMS.ecat()` (`3172`). Arsip bulan lain tidak ikut berubah.
- **RISIKO ARSIP bila mengubah `c.budget`:** Jika suatu bulan lalu (mis. `'2026-10'`) **belum pernah** memiliki kunci `c.bm['2026-10']`, maka `bud(c, '2026-10')` otomatis jatuh ke `c.budget`. Mengubah `c.budget` langsung akan **mengubah angka anggaran historis bulan lalu secara retroaktif** di tab Anggaran, `evalAB()`, `REP()`, dan PDF `report()`.
  - **Rekomendasi:** Mode default impor **wajib** hanya menulis ke `c.bm[m]`. Jika pengguna memilih *"Jadikan juga default global"*, bekukan terlebih dahulu bulan-bulan historis yang sudah punya transaksi dengan mengisi `c.bm[pm] = c.budget` (hanya bila `c.bm[pm] == null`) sebelum memperbarui `c.budget` — atau kunci fitur default global agar hanya menulis ke `c.bm[m]` untuk bulan target dan bulan-bulan ke depan.
- **Catatan kategori `tracking`:** Di `FORMS.ecat()` (`3160–3161`), kategori `type === 'tracking'` diset `c.bm[m] = 0` dan diabaikan oleh `calculateBudgetFunding()` (`1633`), `budgetFundingSnapshot()` (`1684`), `homeHTML()` (`3494`), `catInner()` (`3897`), dan `report()` (`6383`). Saat impor JSON, kategori `tracking` atau `kind === 'income'` sebaiknya **dilewati dengan catatan** (bukan diam-diam diubah menjadi `limit`).

---

## 3. Alur Perhitungan & Re-render Setelah Pagu Berubah

Listener global (`5073–5079`) memanggil `save(); render();` setelah `ACT.*()`. Cakupan dampak setelah `c.bm[m]` diperbarui:

| Metrik / UI | Fungsi Sumber | Ikut Sinkron? | Catatan |
|---|---|---|---|
| **Dana Operasional** (`operationalBalance`) | `budgetFundingSnapshot(m)` (`1676–1691`) → `calculateBudgetFunding()` (`1620–1674`) | **Tetap** (berbasis `mainBal(w)` dompet `isWalletDaily(w)`) | Tidak berubah saat pagu berubah; hanya berubah saat saldo/flag dompet/kantong berubah. |
| **Total Dianggarkan** (`totalBudgeted`) | `budgetFundingSnapshot(m)` → `budgetFundingCardHTML()` (`3813–3883`) | **Ya, otomatis** lewat `render()` | Menjumlahkan kategori `expense`, `type !== 'tracking'`, `bud(c, m) > 0`. |
| **Sisa Plafon** (`remainingBudget`) | `calculateBudgetFunding()` (`1646–1655`) | **Ya, otomatis** | `max(0, sum(max(0, b - sp)) - sweptAmount)`. |
| **Peringatan Over-allocated** (`status`, `unallocatedFunds`) | `calculateBudgetFunding()` (`1656–1660`) & `budgetFundingCardHTML()` (`3830–3835`, `3876–3880`) | **Ya, otomatis** (hanya tampil bila `m === ymOf()`) | Status `'over_allocated'` aktif saat `operationalBalance - remainingBudget < 0`. |
| **Header grup kategori & baris progres** | `catInner()` (`3885–3908`), `catRow()` (`3919–3944`), `tempo()` (`1602–1618`) | **Ya, otomatis** | `catInner()` memakai `spentByCat(m)` dan `bud(c, m)`. |
| **Ringkasan Home, maskot & laporan PDF** | `homeHTML()` (`3491–3527`), `budgetMood()` (`5562–5570`), `REP()` (`2168–2202`), `report()` (`6332–6992`) | **Ya, otomatis** | Seluruhnya membaca `bud(c, m)` secara langsung tanpa cache tambahan. (`_SPC` hanya menyimpan cache transaksi per bulan dan selalu direset di awal `save()` dan `render()`.) |
| **Batas Belanja Mingguan/Harian** (`heroHTML`) | `safe()` (`1516–1588`) | **TIDAK bergantung pada pagu** | **Temuan penting:** `safe()` menghitung batas mingguan/harian murni dari `mainBal(dailyWallets) + weekSpent - bills - extra` dan flag `isDaily(t)`. Mengubah `c.bm[m]` **tidak** mengubah angka *Boleh Belanja Minggu Ini* maupun *Boleh / Hari* di Beranda. |

> **Catatan `render()` & `ACT.apAB()`:** Karena `render()` juga memanggil `placePeeks()` hanya saat inisialisasi/observer — pastikan tidak ada cache terpisah untuk nilai `bud()`. Tidak ada cache pagu terpisah yang ditemukan di `index.html`.

### Catatan Risiko Terpisah: `Sweep Sisa Anggaran` (`sweepPlan` & `ACT.sweep`)
Hasil pemeriksaan `sweepPlan()` (`1693–1699`), `budgetFundingCardHTML()` (`3837–3854`), dan `ACT.sweep()` (`4643–4685`):
1. **Ya — masih berpotensi menyedot saldo penuh dompet operasional terbesar (mis. Bank BNI) di awal bulan.**
   - `sweepPlan()` hanya memeriksa `m === ymOf() && f.remainingBudget > 0`, **tanpa** memeriksa tanggal akhir bulan, tagihan rutin belum terbayar (`S.schedules`), atau jatah belanja minggu berjalan (`safe().weekLimit`).
   - Rumus aktual (`1696–1697`):
     ```js
     const from = S.wallets.filter(isWalletDaily).sort((a, b) => mainBal(b) - mainBal(a))[0];
     const amount = Math.round(Math.min(f.remainingBudget, from ? Math.max(0, mainBal(from)) : 0));
     ```
   - Di awal bulan (saat `spent ≈ 0`), `f.remainingBudget` hampir sama dengan seluruh `totalBudgeted`, sehingga nominal yang ditawarkan untuk disweep menjadi `min(totalBudgeted, mainBal(dompetTerbesar))` — dapat mengosongkan `mainBal` satu dompet operasional terbesar.
2. **Pengaman yang sudah ada:** `ACT.sweep()` (`4669–4683`) menampilkan modal konfirmasi *"Sweep Sebelum Akhir Bulan?"* jika `now.getDate() < dim`, sehingga tidak langsung mentransfer tanpa klik konfirmasi.
3. **Risiko tambahan:** `to` selalu memilih dompet non-operasional **pertama** (`S.wallets.find(w => !isWalletDaily(w))`) tanpa dropdown pilihan tujuan, dan `from` hanya 1 dompet terbesar walau `operationalBalance` merupakan gabungan seluruh dompet harian.
4. **Implikasi terhadap Impor JSON Anggaran:** Jika pengguna mengimpor pagu lebih besar di awal bulan, `remainingBudget` ikut naik sehingga nominal tombol *Sweep Sisa Anggaran* otomatis makin besar — layak diberi catatan peringatan atau diperbaiki di task terpisah.

---

## 4. Helper JSON / File / Validasi Existing (Bisa Di-*reuse* vs Perlu Baru)

### Bisa Langsung Di-*reuse*
- **`esc(s)` (`877–879`):** Wajib untuk semua nama kategori, ikon, pesan error, dan preview HTML (konsisten dengan tes keamanan #14).
- **`ev(s)` (`1260–1273`):** Parser angka & ekspresi Indonesia (mendukung `'1.500.000'`, `'1,5jt'`, `'500rb'`, `'50k'`, `'Rp 200.000'`). *(Catatan: untuk JSON angka murni, cek `typeof v === 'number' && Number.isFinite(v)` terlebih dahulu sebelum fallback `ev(v)`, dan tolak angka negatif / `NaN`.)*
- **`requirePositive(v, label)` (`2333–2340`):** Cocok untuk validasi nominal > 0 (catatan: memicu `toast()`, jadi untuk preview batch gunakan validator murni yang mengembalikan objek `{ ok, value, reason }`).
- **`nz(s)` (`1276`) & `pickBy(arr, q, f)` (`1278–1283`):** Normalisasi pencocokan nama kategori case/symbol-insensitive (sudah punya alias `kouta` → `kuota`!).
- **`validBackup(o)` (`2218–2251`):** Pola keamanan `hasBadKey()` (tolak `__proto__`, `constructor`, `prototype`) dan `num()` (`typeof n === 'number' && isFinite(n)`). *Catatan: `hasBadKey` bersifat lokal di dalam `validBackup()`; ekstrak atau salin pola 1 barisnya saat memvalidasi objek JSON anggaran.*
- **`bud(c, m)` (`1600`), `budgetFundingSnapshot(m)` (`1676–1691`), `calculateBudgetFunding(...)` (`1620–1674`):** Untuk menghitung pratinjau dampak total anggaran & status `over_allocated` sebelum diterapkan.
- **`info(title, html, fn)` (`2264–2273`), `closeM()` (`2275–2278`), `toast(m)` (`1186–1192`), `fmt(n)` (`886–888`), `fmtT(n)` (`1730`), `fmask(n)` (`903`).**
- **`isNativeCap()` (`6995`), `bytesToBase64()` (`6996–7003`), `ACT.cp()` (`4708–4722`):** Untuk fallback unduh/salin Template JSON di Android Capacitor & web.

### Belum Tersedia (Perlu Helper Baru Kecil)
- **Tidak ada** `<input type="file">`, `FileReader`, atau `file.text()` di seluruh `index.html`. Backup & Restore saat ini sepenuhnya memakai `<textarea id="t2">` (`3397`) + `JSON.parse($('#t2').value)` (`4725`).
- **Tidak ada** helper unduh file `.json` umum (`URL.createObjectURL(blob)` hanya ada di dalam IIFE PDF `7026–7042`, di luar scope `ACT`).

---

## 5. Sinkronisasi Build & Pengujian

- **`diff -q index.html www/index.html`:** Identik (`exit 0`, masing-masing **7.392 baris** newline / 7.393 baris editor, `408.637` byte).
- **`diff -q sw.js www/sw.js`:** Identik (`exit 0`, versi cache `V = 'celengan-v55'`).
- **`diff -q manifest.webmanifest www/manifest.webmanifest`:** Identik (`exit 0`).
- **Perintah sinkronisasi & cek di `package.json`:**
  - `npm run build:www` (`package.json:10`) — menghapus lalu menyalin ulang `index.html`, `manifest.webmanifest`, `sw.js`, dan ikon PNG ke `www/`.
  - `npm run build` / `npm run lint` (`9`, `14`) — menjalankan `node --check server.js && node --check sw.js`.
  - `npm test` (`15`) — menjalankan `node --test test/app-logic.test.js` (memuat tes #4–#8, #14 untuk `evalAB`/`ACT.ab`/`ACT.apAB`/XSS, dan #17–#20 untuk PDF).
  - `npm run cap:sync` (`12`) — `npm run build:www && npx cap sync android`.
- **Saat implementasi nanti:** Wajib menaikkan versi cache `sw.js` (mis. `celengan-v55` → `celengan-v56`), menjalankan `npm run build:www`, dan menjalankan `npm test`.

---

## 6. Rekomendasi Titik Patch Minimal (Untuk Tahap Implementasi)

1. **Helper murni (dekat `evalAB()` sekitar baris `2090`):**
   - `buildBudgetTemplateJSON(m)`: menghasilkan JSON template berisi bulan, daftar kategori `expense` bertipe `limit` (`id`, `name`, `budget`, `currentMonth`), siap diunduh/disalin.
   - `parseBudgetImportJSON(raw, targetYm, opts)`: validasi anti-prototype-pollution, mendukung pencocokan `id` lebih dulu lalu fallback `nz(name)`, menolak nilai negatif/non-numerik/`NaN`, melewati `income`/`tracking` dengan alasan jelas, serta mengembalikan `{ items, skipped, errors, summary }`.
   - `applyBudgetImport(items, targetYm, mode)`: default hanya menulis `c.bm[targetYm] = item.nextBudget`; untuk mode global opsional wajib membekukan bulan transaksi historis tanpa `c.bm[pm]` terlebih dahulu.
2. **State modul sementara (dekat `AB`, baris `1153`):**
   - `let BJ = null;` untuk menyimpan hasil preview impor tanpa memodifikasi `S`.
3. **UI Modal `ACT.ab()` (`4872–4894`) & aksi baru di `ACT`:**
   - Sisipkan panel **Impor JSON Anggaran** di dalam `ACT.ab()` (tetap tampil walau `AB.length === 0`).
   - Tambah handler `ACT.dlBudTpl`, `ACT.pickBudJson`, `ACT.parseBudJson`, dan `ACT.apBudJson`, plus listener `change` untuk `<input type="file" id="budJsonFile">` (di dekat listener global `change` `5273–5352`).
   - Hindari menyentuh `ACT.apAB()` dan struktur `r.icon`/`r.name` escaping di `ACT.ab()` agar tes #5, #6, dan #14 tetap lulus.
4. **Hati-hati dengan `info()` & `YES`:**
   - `info()` (`2264–2273`) selalu menimpa `#md.innerHTML` dan mereset `SUB = null; YES = fn;`. Simpan seluruh alur *Impor → Preview → Terapkan* dengan fungsi render ulang modal (mis. `renderAbModal()`) agar tidak bentrok dengan tombol konfirmasi `YES`.
5. **Pengujian baru di `test/app-logic.test.js`:**
   - Parsing JSON valid (match `id` & fallback `name`), JSON rusak / prototype pollution (`__proto__`), nilai negatif/string, kategori `tracking`/`income` dilewati, isolasi arsip bulan lalu (`c.bm[m]`), dan re-render `budgetFundingCardHTML()` menjadi `over_allocated` jika total melebihi dana operasional.
