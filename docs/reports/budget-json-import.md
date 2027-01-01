# Laporan Implementasi: Impor `.json` Anggaran

- **Tanggal:** 31 Desember 2026
- **Basis audit:** `docs/reports/audit-budget-json-import.md`
- **Status:** Selesai — **25/25 tes lulus**, build & lint sukses, `www/` identik dengan sumber (`sw.js`: `celengan-v56`).

---

## 1. File yang Diubah / Dibuat

**Diubah:**
- `index.html`: state modul `BJ` (`BJ_MODE`, `BJ_RAW`, `BJ_OPEN`), helper murni impor/template/validasi JSON, ekstraksi `renderAbModal(m)`, panel UI **Impor JSON Anggaran** di dalam modal **Evaluasi Budget**, 5 handler baru di `ACT`, dan listener `change` untuk `#budJsonFile`.
- `sw.js`: versi cache `celengan-v55` → `celengan-v56`.
- `test/app-logic.test.js`: 5 suite test baru (#21–#25) mencakup seluruh skenario validasi, keamanan, isolasi arsip, pembekuan historis, perhitungan `over_allocated`, dan keamanan UI modal.
- `www/*`: disinkronkan ulang melalui `npm run build:www`.

**Dibuat:**
- `docs/reports/budget-json-import.md` (laporan ini).

**Tidak Diubah (sesuai batasan ketat):**
- `ACT.apAB()` (tetap utuh, hanya menulis `c.bm[m]`).
- Skema `S.categories` (tidak ada field baru).
- Logika `evalAB()` & `evalABWindow()`.
- `sweepPlan()` & `ACT.sweep()`.

---

## 2. Daftar Fungsi & Nomor Baris (`index.html`)

| Simbol / Bagian | Baris | Peran |
|---|---|---|
| `BJ`, `BJ_MODE`, `BJ_RAW`, `BJ_OPEN` | `1153` | State preview sementara di luar `S` (aman terhadap auto-`save(); render();` pada klik `[data-a]`). |
| `hasUnsafeJsonKey(obj)` | `2091–2100` | Cek rekursif penolakan kunci `__proto__`, `constructor`, `prototype` (`Object.getOwnPropertyNames`). |
| `parseBudgetNumber(v)` | `2102–2119` | Validasi nominal: utamakan `typeof v === 'number' && Number.isFinite(v) && v >= 0`; fallback string via `ev(v)` setelah regex whitelist; menolak negatif, `NaN`, kosong, dan non-numerik. |
| `buildBudgetTemplateJSON(m)` | `2121–2130` | Menghasilkan JSON template rapi `{ month, budgets }` untuk seluruh kategori `expense` dengan `type !== 'tracking'`. |
| `parseBudgetImportJSON(raw, targetYm)` | `2132–2287` | Validasi `JSON.parse`, anti-prototype pollution, dukungan 2 format (terstruktur & map langsung), pencocokan `id` lalu fallback `nz(name)`, lewati `income`/`tracking`, tidak auto-create kategori, dan simulasi `summary` (termasuk status `over_allocated`) memakai `budgetFundingSnapshot()` + `calculateBudgetFunding()` tanpa memodifikasi `S`. |
| `applyBudgetImport(items, targetYm, mode)` | `2289–2317` | `mode === 'month'` menulis `c.bm[targetYm]`; `mode === 'global'` membekukan bulan transaksi historis `pm < targetYm` yang belum punya `c.bm[pm]` (`c.bm[pm] = c.budget`) sebelum memperbarui `c.budget` dan `c.bm[targetYm]`. |
| `ACT.ab()` | `5100–5107` | Reset state preview `BJ` dan memanggil `renderAbModal(m)`. |
| `ACT.pickBudJson()` | `5109–5112` | Memicu `#budJsonFile.click()`. |
| `ACT.dlBudTpl()` | `5113–5140` | Unduh `template-anggaran-YYYY-MM.json` di web (`Blob` + `URL.createObjectURL`); di Android Capacitor (`window.Capacitor.isNativePlatform()`) menyalin ke clipboard & membuka kotak textarea JSON dengan template. |
| `ACT.setBudJsonMode(b)` | `5141–5148` | Ganti segmented pill `month` / `global` tanpa menghapus teks di `#budJsonText`. |
| `ACT.parseBudJson()` | `5149–5167` | Pratinjau JSON dari textarea tempel manual. |
| `ACT.apBudJson()` | `5168–5182` | Terapkan `BJ.items` ke `S.categories`, reset `BJ`, tutup modal, tampilkan toast; listener global `[data-a]` lalu menjalankan `save(); render();`. |
| `renderAbModal(m)` | `5224–5334` | Merender isi modal `Evaluasi Budget` (saran `evalAB()` + panel `Impor JSON Anggaran` yang tetap tampil walau `AB.length === 0`) tanpa `<select>`, tanpa `<table>` (semua preview memakai kartu `.it.c`), dan seluruh string dinamis di-`esc()`. |
| Listener `change` `#budJsonFile` | `5675–5697` | Membaca file via `file.text()`, mem-parse JSON, merender ulang `renderAbModal(m)`, dan mereset `e.target.value = ''`. |

---

## 3. Contoh Skema JSON Final

### Format A — Terstruktur (hasil tombol **Template JSON**)
```json
{
  "month": "2027-01",
  "budgets": [
    { "id": "k1", "name": "Makan & Minum", "budget": 1800000 },
    { "id": "k2", "name": "Kuota/Pulsa", "budget": 150000 }
  ]
}
```

### Format B — Map Langsung
```json
{
  "k1": 1800000,
  "Makan & Minum": "1.800.000",
  "Kuota/Pulsa": "150k"
}
```

---

## 4. Output Verifikasi

Perintah: `npm run build:www && npm run build && npm test && diff -q index.html www/index.html && diff -q sw.js www/sw.js`

```text
> celengan-keuangan@1.0.0 build:www
> ... copy index.html, manifest.webmanifest, sw.js, icons -> www/

> celengan-keuangan@1.0.0 build
> node --check server.js && node --check sw.js

> celengan-keuangan@1.0.0 test
> node --test test/app-logic.test.js

TAP version 13
ok 1 - All inline scripts in index.html parse cleanly without syntax errors (19.15ms)
ok 2 - AI files and references are completely removed from client & server (1.93ms)
ok 3 - App boots cleanly without ReferenceError and renders tabs/modals (61.61ms)
ok 4 - A1: calculateBudgetFunding ignores tracking/income categories and sums per-category remaining (9.21ms)
ok 5 - A2, A5, A6: evalAB uses proportional rounding, clamps down, and includes zero-spend months in divisor (12.21ms)
ok 6 - A3 & A4: ACT.apAB and FORMS.ecat store monthly budgets in c.bm[m] without mutating historical c.budget (11.23ms)
ok 7 - A7 & A8: budgetFundingCardHTML hides unallocated status on past months & ACT.sweep confirms mid-month (15.58ms)
ok 8 - A9 & A10: trendCard, REP, and histAnalyticsView use pro-rata comparison and unified calendar days (9.73ms)
ok 9 - server.js serves built www/ and returns 404 for missing static assets and /api/ai/* (222.11ms)
ok 10 - weekBounds clips Monday-Sunday window at month start and end (9.07ms)
ok 11 - safe() computes weekly limit without double counting and handles overspend, redistribution, zero balance, bills, and non-daily spend (59.48ms)
ok 12 - Security: validBackup rejects non-string optional fields and prototype keys; accepts valid legacy backup (11.89ms)
ok 13 - ACT.rs confirms before overwriting data, then restores on ACT.yes() (11.72ms)
ok 14 - XSS & UI: ACT.ab escapes icon/name, and ACT.whyWeekly/ACT.sim render weekly metrics cleanly (11.86ms)
ok 15 - save() catches QuotaExceededError and sets SAVE_FAILED with user-facing toast (7.84ms)
ok 16 - Capacitor native guards skip SW, share PDF via Filesystem+Share, and handle backButton (43.07ms)
ok 17 - PDF report: Dec 2026 reference scenario fixes Bug #1 (no "naik 0%") and Bug #2 (Hiburan >100%) and matches target pool (51.51ms)
ok 18 - PDF report: unpaid bill inside limit category is NOT double-counted in targetPool (19.25ms)
ok 19 - PDF report: start of month with no expenses, past month, 3m, all, empty data, and negative target pool (94.69ms)
ok 20 - PDF report: 30+ categories and 30+ pockets paginate cleanly without clipping (68.39ms)
ok 21 - Budget JSON import: valid structured & direct map match by id and nz(name), and template JSON works (10.58ms)
ok 22 - Budget JSON import: rejects malformed JSON and prototype pollution keys (5.90ms)
ok 23 - Budget JSON import: rejects negative, NaN, and non-numeric values; skips tracking & income (7.88ms)
ok 24 - Budget JSON import: month mode isolates past archives and global mode freezes historical months (7.45ms)
ok 25 - Budget JSON import: preview computes over_allocated accurately and modal stays safe (no select/table, escaped XSS) (9.49ms)
1..25
# tests 25
# suites 0
# pass 25
# fail 0
# duration_ms 954.130114
SYNC_OK
```

- `diff -q index.html www/index.html`: identik (exit 0)
- `diff -q sw.js www/sw.js`: identik (exit 0, `celengan-v56`)

---

## 5. Catatan Risiko & Belum Terverifikasi
- File picker native & download Blob di perangkat Android Capacitor / browser nyata belum diuji langsung di lingkungan ini (hanya terverifikasi lewat Node VM test dan static check).
- Risiko terpisah `Sweep Sisa Anggaran` tetap tercatat di `docs/reports/audit-budget-json-import.md` dan sengaja tidak diubah sesuai batasan tugas.
