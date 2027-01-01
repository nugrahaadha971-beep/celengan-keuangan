# Laporan Patch: Sweep Sisa Anggaran & Batas Belanja Mingguan

Tanggal: 31 Desember 2026  
Proyek: Celengan Kekayaan (`celengan-keuangan`)  
Basis audit: `docs/reports/audit-sweep-and-weekly-limit.md`

## 1. Ringkasan Perubahan

1. **Perbaikan inflasi batas mingguan oleh kantong `spending` (`pocketPart` di `safe()`)**
   - Menambahkan helper `pocketPart(t)` yang menghitung `pocketAmt` untuk **semua** tipe kantong (`saving`, `emergency`, dan `spending`), sementara `lockedPart(t)` tetap dipertahankan tanpa dihapus.
   - Mengganti `lockedPart(t)` menjadi `pocketPart(t)` pada perhitungan `weekSpent`, `todaySpent`, dan `nd` di `safe()` agar pengeluaran dari kantong `spending` (baik tertutup penuh maupun overflow sebagian) tidak lagi menggelembungkan `pool`, `weekLimit`, dan `dailyAllow`.

2. **Pengaman cadangan & modal interaktif Sweep Sisa Anggaran**
   - `sweepPlan(m, f, opts = {})` menghitung:
     - `billsReserve = Math.max(0, sf.bills)`
     - `weekReserve = Math.max(0, sf.weekRemaining)`
     - `safeReserve = billsReserve + weekReserve`
     - `rawFromBal = from ? Math.max(0, mainBal(from)) : 0`
     - `maxSafeFrom = Math.max(0, rawFromBal - safeReserve)`
     - `amount = Math.round(Math.min(f.remainingBudget, maxSafeFrom))`
   - `budgetFundingCardHTML()` menampilkan info cadangan aman saat sweep tersedia, serta menonaktifkan tombol **Sweep Sisa Anggaran** dengan pesan `"Saldo operasional perlu dicadangkan untuk tagihan & jatah minggu ini"` ketika `plan.to && plan.amount <= 0 && plan.rawFromBal > 0`.
   - `ACT.sweep()` membuka `renderSweepModal()` (state sementara `SWP`, **tanpa** `<select>` di dalam `.mod` agar tidak bentrok dengan `MutationObserver` `#pks`) menggunakan tombol pill `button.pl-pill` (`swPickFrom`, `swPickTo`) untuk memilih dompet sumber (`isWalletDaily`) dan tujuan (`!isWalletDaily`), input `#swAmt` tervalidasi (`> 0` dan `<= mainBal(from)`), peringatan awal bulan (`now.getDate() < dim`), serta mempertahankan alur konfirmasi `YES` dan format transaksi sweep (`type: 'transfer'`, `isBudgetSweep: true`).

3. **Transparansi & fallback kategori batas mingguan**
   - `catRow()` menampilkan badge ringkas **`Mingguan`** / **`Non-mingguan`** langsung di `.fold-head` (terlihat tanpa membuka Edit atau expand).
   - `syncTxDaily()` dan teks statis `#dlHint` diseragamkan ke `"Masuk batas mingguan"` / `"Tidak masuk batas mingguan"`.
   - `FORMS.cat()` mengosongkan centang `daily` secara default dengan label `Hitung ke batas mingguan (default non-mingguan)`.

4. **Service worker & unit test**
   - Versi cache `sw.js` dinaikkan dari `'celengan-v56'` ke `'celengan-v57'`.
   - Menambahkan 3 unit test baru di `test/app-logic.test.js` (total 28 test, termasuk test regresi A1–A10, `weekBounds`, `safe()`, PDF, dan Budget JSON Import).

## 2. Fungsi & Nomor Baris yang Diubah

| File | Fungsi / Bagian | Baris | Perubahan |
| --- | --- | --- | --- |
| `index.html` | `isDaily(t)` | `997–1003` | Fallback `!KNOWN_CATS.has(c.name)` diubah dari `true` ke `false` |
| `index.html` | `SWP` (state sementara) | `1153` | Ditambahkan di samping `AB` dan `BJ` (tidak disimpan ke `S`) |
| `index.html` | `lockedPart(t)` / `pocketPart(t)` | `1446–1453` | Menambah `pocketPart(t)` untuk seluruh tipe kantong |
| `index.html` | `safe(extra = 0)` | `1520–1575` | Menggunakan `pocketPart(t)` pada `weekSpent`, `todaySpent`, dan `nd` |
| `index.html` | `sweepPlan(m, f, opts = {})` | `1697–1711` | Menambah `safeReserve`, opsi `fromId`/`toId`, dan pembatasan `amount` |
| `index.html` | `syncTxDaily(f, resetAuto)` | `2546–2555` | Copy hint diseragamkan ke `Masuk batas mingguan` / `Tidak masuk batas mingguan` |
| `index.html` | `#dlHint` statis | `2658`, `3569` | Diselaraskan dengan istilah `batas mingguan` |
| `index.html` | `FORMS.cat()` | `3008–3023` | Checkbox `name="daily"` tidak tercentang default (`default non-mingguan`) |
| `index.html` | `budgetFundingCardHTML()` | `4053–4128` | Info `Cadangan aman` & state tombol disabled saat saldo perlu dicadangkan |
| `index.html` | `catRow(c, mtx, PL)` | `4164–4193` | Badge `.pl-badge` `Mingguan` / `Non-mingguan` di `.fold-head` |
| `index.html` | `ACT.swPickFrom`, `ACT.swPickTo`, `ACT.sweep` | `4892–4917` | Pemilihan dompet & pembukaan modal sweep |
| `index.html` | `renderSweepModal()` | `5228–5298` | Modal sweep dengan `pl-pill`, `#swAmt`, validasi, dan callback `execSweep` via `YES` |
| `sw.js` | `V` | `2` | Bump cache `'celengan-v56'` → `'celengan-v57'` |
| `test/app-logic.test.js` | Test #26–#28 | `1118–1294` | Test `pocketPart` (full & overflow), `sweepPlan`/modal, dan `catRow`/`syncTxDaily`/`isDaily` |

## 3. Keputusan Fallback Kategori Kustom / Renamed

- **Keputusan:** `isDaily(t)` mengembalikan **`false`** (non-mingguan) untuk kategori tanpa `c.daily` eksplisit yang namanya tidak ada di `KNOWN_CATS` (`!KNOWN_CATS.has(c.name)`).
- **Alasan:** Mencegah kategori kustom atau hasil rename (mis. tabungan khusus, cicilan baru, proyek, hobi) diam-diam ikut memakan jatah belanja mingguan.
- **Dampak data lama:** 6 kategori bawaan pada `DAILY_DEF` (`Makan & Minum`, `Jajan`, `Ngedate/ngafe`, `Dapur/Groceries`, `BENSIN`, `Parkir`) tetap default **`true`**, dan kategori yang sudah memiliki `c.daily` eksplisit (`true`/`false`) tidak terpengaruh.

## 4. Kompatibilitas & Batasan

- Skema `S.transactions`, `S.categories`, `S.wallets`, dan `S.pockets` **tidak berubah**.
- Logika Impor JSON Anggaran (`parseBudgetImportJSON`, `applyBudgetImport`, `renderAbModal`) **tidak diubah**.
- Modal sweep bebas dari `<select>` (menggunakan `button.pl-pill`) sehingga aman terhadap `MutationObserver` `#pks`.
- Format transaksi sweep (`type: 'transfer'`, `isBudgetSweep: true`) dan alur konfirmasi `YES` tetap dipertahankan.

## 5. Hasil Verifikasi

Perintah:
```bash
npm run build:www && npm run build && npm test && diff -q index.html www/index.html && diff -q sw.js www/sw.js && echo "SYNC_OK"
```

Hasil:
- `npm run build:www`: **PASS**
- `npm run build` (`node --check server.js && node --check sw.js`): **PASS**
- `npm test` (`node --test test/app-logic.test.js`): **PASS — 28/28 tests pass, 0 fail** (termasuk test A1, A7, A8, `weekBounds`, `safe()`, PDF #17, Budget JSON #25, dan 3 test baru #26–#28)
- Sinkronisasi `diff -q index.html www/index.html` & `diff -q sw.js www/sw.js`: **`SYNC_OK`**
