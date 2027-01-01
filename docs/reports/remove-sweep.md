# Laporan Penghapusan Fitur Sweep Sisa Anggaran

Tanggal: 31 Desember 2026  
Proyek: Celengan Kekayaan (`celengan-keuangan`)

## 1. Ringkasan Penghapusan

Seluruh UI, CSS, state sementara, helper, dan handler **Sweep Sisa Anggaran** telah dihapus dari `index.html` dan disinkronkan ke `www/index.html`. Seluruh perbaikan **Batas Belanja Mingguan** (`pocketPart`, `safe()`, `catRow()`, `syncTxDaily()`, `FORMS.cat()`, `isDaily()`), fitur **Impor JSON Anggaran**, serta pembacaan kompatibilitas riwayat lama (`isBudgetSweep: true` / `sweptAmount`) tetap dipertahankan.

## 2. Daftar Fungsi & Baris yang Dihapus / Diubah

| File | Bagian / Fungsi | Baris (sebelum penghapusan) | Tindakan |
| --- | --- | --- | --- |
| `index.html` | CSS `.bf-sweep`, `.bf-sweep-info` | `422–426` | Dihapus seluruhnya (tidak dipakai elemen lain) |
| `index.html` | State sementara `SWP = null` | `1153` | Dihapus dari deklarasi variabel modul |
| `index.html` | `sweepPlan(m, f, opts = {})` | `1697–1711` | Dihapus seluruhnya |
| `index.html` | `buildSweepTransferPayload(...)` | `1713–1726` | Dihapus seluruhnya |
| `index.html` | `budgetFundingCardHTML()` (`plan`, `sweepHTML`, `.bf-sweep`, tombol `data-a="sweep"`) | `4077–4099`, `4126` | Dihapus seluruhnya; indikator read-only `Disweep` tetap muncul hanya jika ada transaksi historis `isBudgetSweep: true` |
| `index.html` | `ACT.swPickFrom`, `ACT.swPickTo`, `ACT.sweep` | `4892–4917` | Dihapus seluruhnya |
| `index.html` | `renderSweepModal()` | `5228–5298` | Dihapus seluruhnya |
| `sw.js` | `V` | `2` | Dinaikkan `'celengan-v57'` → `'celengan-v58'` |
| `test/app-logic.test.js` | Test A7 & A8 | `328–363` (sesudah ubahan) | Diperbarui menjadi assertion bahwa `ACT.sweep`, `ACT.swPickFrom`, `ACT.swPickTo`, `sweepPlan`, `buildSweepTransferPayload`, dan `renderSweepModal` bernilai `undefined`, `budgetFundingCardHTML()` tidak memuat `data-a="sweep"` maupun `.bf-sweep`, dan transaksi lama `isBudgetSweep: true` tetap terbaca di `budgetFundingSnapshot().sweptAmount` |
| `test/app-logic.test.js` | Test lama `sweepPlan` & modal sweep (#27 sebelumnya) | `1165–1245` (sebelum penghapusan) | Dihapus |

## 3. Kompatibilitas Data & Fitur yang Dipertahankan

- **Transaksi historis:** `S.transactions` tidak dimodifikasi; transfer lama dengan `isBudgetSweep: true` tetap utuh agar saldo dompet tidak berubah.
- **`calculateBudgetFunding()` & `budgetFundingSnapshot()`:** Tidak memiliki ketergantungan ke `sweepPlan()`; pembacaan `sweptAmount` (default `0`) dipertahankan untuk kompatibilitas riwayat lama, tes A1, dan Impor JSON Anggaran (`curSnap.sweptAmount`).
- **Batas Belanja Mingguan:** `pocketPart()`, `safe()`, `catRow()`, `syncTxDaily()`, `FORMS.cat()`, dan fallback `isDaily()` tidak diubah.
- **Impor JSON Anggaran:** `parseBudgetImportJSON()`, `applyBudgetImport()`, dan `renderAbModal()` tidak diubah.

## 4. Hasil Verifikasi

Perintah:
```bash
npm run build:www && npm run build && npm test && diff -q index.html www/index.html && diff -q sw.js www/sw.js && echo "SYNC_OK"
```

Hasil:
- `npm run build:www`: **PASS**
- `npm run build` (`node --check server.js && node --check sw.js`): **PASS**
- `npm test` (`node --test test/app-logic.test.js`): **PASS — 27/27 tests pass, 0 fail** (termasuk A1, A7, A8, `weekBounds`, `safe()`, PDF, Budget JSON, `pocketPart`, dan `catRow`/`syncTxDaily`/`isDaily`)
- `diff -q index.html www/index.html` & `diff -q sw.js www/sw.js`: **PASS (`SYNC_OK`)**
- Sisa referensi `sweep`/`SWP`/`swPick`/`swAmt`/`bf-sweep` di `index.html` dan `www/index.html`: hanya 1 baris tampilan read-only `Disweep` saat `f.sweptAmount > 0` untuk kompatibilitas transaksi lama `isBudgetSweep: true` (nol fungsi/handler/tombol sweep aktif).
