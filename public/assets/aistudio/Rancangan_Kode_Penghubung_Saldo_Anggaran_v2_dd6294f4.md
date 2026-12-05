# Rancangan Kode: Penghubung Saldo Dompet & Anggaran (*Safe-to-Budget*)

**Revisi v2.** Dokumen ini diperbarui agar sesuai dengan implementasi di `index.html`. Perubahan utama dari v1:

- Rumus *Dana belum dianggarkan* memakai **sisa plafon**, bukan total plafon (v1 salah setelah ada pengeluaran).
- `remainingOperationalCash` tidak lagi mengurangi pengeluaran dua kali.
- Tidak menambah field `includeInBudget`; aplikasi sudah memakai flag `daily` (lihat bagian 1).
- Penyimpanan tetap **localStorage** (bukan IndexedDB).
- Kartu dirender sebagai string HTML, bukan lewat `getElementById`.
- Aturan sweep dan dampaknya terhadap angka dijelaskan secara eksplisit (bagian 3).

---

## 1. Flag Dompet Operasional vs Terkunci

Aplikasi sudah memiliki flag `daily` pada dompet dan fungsi `isWalletDaily`:

```javascript
const isWalletDaily = w => w ? (w.daily !== undefined ? !!w.daily : w.type !== 'Tabungan') : true;
```

Flag ini sekaligus menentukan apakah saldo dompet masuk ke **batas harian** dan ke **dana anggaran**. Tidak ada field baru yang ditambahkan, sehingga tidak ada dua sumber kebenaran.

**Label di UI** (form tambah dan ubah dompet):

- Label: *Ikutkan dalam Dana Anggaran*
- Keterangan: *Aktif = saldo dompet ini dipakai untuk jatah harian dan anggaran. Matikan jika dompet ini khusus Dana Darurat atau Tabungan Terkunci.*

Dompet lama tanpa field `daily` tetap diperlakukan dengan aturan default di `isWalletDaily`, sehingga tidak perlu migrasi.

---

## 2. Fungsi Perhitungan (`calculateBudgetFunding`)

Fungsi murni tanpa akses ke DOM atau state global.

```javascript
/**
 * @param {Object} params
 * @param {Array}  params.wallets      - [{ id, balance, includeInBudget }]  balance = saldo di luar kantong
 * @param {Array}  params.categories   - [{ kind, budget }]  budget = plafon bulan aktif
 * @param {Array}  params.transactions - transaksi aplikasi
 * @param {string} params.period       - "YYYY-MM"
 * @param {number} params.sweptAmount  - total sweep yang sudah dilakukan pada periode ini
 */
function calculateBudgetFunding({ wallets = [], categories = [], transactions = [], period, sweptAmount = 0 }) {
  let operationalBalance = 0;
  let lockedSavingsBalance = 0;
  for (const w of wallets) {
    const bal = Number(w.balance) || 0;
    if (w.includeInBudget !== false) {
      operationalBalance += Math.max(0, bal);   // sama dengan safe(): saldo negatif tidak dihitung
    } else {
      lockedSavingsBalance += bal;
    }
  }

  const expenseCategories = categories.filter(c => (c.kind || 'expense') === 'expense');
  const totalBudgeted = expenseCategories.reduce((s, c) => s + (Number(c.budget) || 0), 0);

  const totalSpent = transactions
    .filter(t => t.type === 'expense' && String(t.date || '').startsWith(period))
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);

  // Saldo operasional SUDAH berkurang oleh pengeluaran, jadi yang dibandingkan
  // dengan saldo adalah sisa plafon, bukan total plafon.
  const remainingBudget = Math.max(0, totalBudgeted - totalSpent - sweptAmount);
  const unallocatedFunds = operationalBalance - remainingBudget;

  let status = 'balanced';
  if (unallocatedFunds > 0) status = 'surplus';
  if (unallocatedFunds < 0) status = 'over_allocated';

  return {
    operationalBalance,
    lockedSavingsBalance,
    totalBudgeted,
    totalSpent,
    sweptAmount,
    remainingBudget,
    unallocatedFunds,          // Dana belum dianggarkan (negatif = kekurangan)
    remainingOperationalCash: operationalBalance,
    status
  };
}
```

### 2.1 Contoh hasil

| Kondisi | Saldo operasional | Plafon | Terpakai | Sisa plafon | Dana belum dianggarkan | Status |
|---|---|---|---|---|---|---|
| Awal bulan | 1.000.000 | 600.000 | 0 | 600.000 | 400.000 | surplus |
| Sudah belanja 200.000 | 800.000 | 600.000 | 200.000 | 400.000 | 400.000 | surplus |
| Saldo kurang | 300.000 | 600.000 | 0 | 600.000 | -300.000 | over_allocated |

Baris kedua menunjukkan perbaikan dari v1: rumus lama akan menampilkan 200.000.

---

## 3. Adapter dan Aturan Sweep

### 3.1 Adapter ke state aplikasi

```javascript
function budgetFundingSnapshot(m) {
  const wallets = S.wallets.map(w => ({
    id: w.id,
    includeInBudget: isWalletDaily(w),
    balance: mainBal(w)            // di luar kantong (kantong terkunci tidak dihitung sebagai kas operasional)
  }));
  const categories = S.categories.map(c => ({ ...c, budget: bud(c, m) }));
  const swept = sum(
    S.transactions.filter(t => t.type === 'transfer' && t.isBudgetSweep && String(t.date || '').startsWith(m)),
    t => t.amount
  );
  return calculateBudgetFunding({ wallets, categories, transactions: S.transactions, period: m, sweptAmount: swept });
}
```

### 3.2 Payload transfer sweep

Field mengikuti format transaksi aplikasi (`walletId` / `toWalletId`, bukan `fromWalletId` / `toWalletId`).

```javascript
function buildSweepTransferPayload({ fromWalletId, toSavingsWalletId, amount, dateStr, note = 'Sweep sisa anggaran bulanan' }) {
  const cleanAmount = Math.max(0, Math.round(Number(amount) || 0));
  if (!fromWalletId || !toSavingsWalletId || fromWalletId === toSavingsWalletId || cleanAmount <= 0) return null;
  return {
    id: uid('t'),
    date: dateStr,               // dari nowL(), format "YYYY-MM-DDTHH:mm"
    type: 'transfer',
    walletId: fromWalletId,
    toWalletId: toSavingsWalletId,
    amount: cleanAmount,
    title: note,
    isBudgetSweep: true
  };
}
```

### 3.3 Aturan sweep

- Sweep hanya tersedia untuk **bulan berjalan** dan hanya jika ada sisa plafon.
- Sumber: dompet operasional dengan saldo (`mainBal`) terbesar.
- Tujuan: dompet pertama yang bukan operasional (`!isWalletDaily`).
- Jumlah: `min(sisa plafon, saldo sumber)`.
- Sweep **tidak mengubah** angka *Dana belum dianggarkan*, karena saldo turun dan sisa plafon juga turun dengan jumlah yang sama (lihat `sweptAmount`).
- Jika belum ada dompet tabungan, tampilkan petunjuk alih-alih tombol.

```javascript
function sweepPlan(m, f) {
  if (m !== ymOf() || f.remainingBudget <= 0) return null;
  const to = S.wallets.find(w => !isWalletDaily(w));
  const from = S.wallets.filter(isWalletDaily).sort((a, b) => mainBal(b) - mainBal(a))[0];
  const amount = Math.round(Math.min(f.remainingBudget, from ? Math.max(0, mainBal(from)) : 0));
  return { from, to, amount };
}
```

Aksi tombol memakai mekanisme `data-a` yang sudah ada (`ACT.sweep`). Sebelum transfer dibuat, rencana dihitung ulang dari kondisi terbaru, dan dibatalkan jika sudah berubah.

---

## 4. Kartu Ringkasan di Halaman Anggaran & Kategori

Kartu disisipkan tepat di bawah kolom *Cari kategori*. Kartu dirender ulang bersama daftar setiap perubahan, sehingga tidak perlu fungsi pembaruan terpisah.

```javascript
function budgetFundingCardHTML() {
  const m = MF === 'all' ? ymOf() : MF;
  if (!S.categories.some(c => (c.kind || 'expense') === 'expense' && bud(c, m) > 0)) return '';
  const f = budgetFundingSnapshot(m);
  const pct = f.totalBudgeted > 0 ? Math.min(100, Math.round((f.totalSpent / f.totalBudgeted) * 100)) : 0;
  // ... banner sesuai f.status, tombol sweep bila sweepPlan(m, f) valid ...
  // Seluruh angka uang memakai fmtT() agar mode privasi ikut berlaku.
}
```

Pada implementasi, kartu memakai nilai variabel CSS (`var(--soft)`, `var(--bd)`) agar mengikuti tema terang dan gelap.

Di bawah kartu masih tampil ringkasan lama *Total Dianggarkan* dari aplikasi. Keduanya menampilkan angka serupa; ringkasan lama dapat dihapus jika dianggap berlebihan.

---

## 5. Pengujian

Fungsi murni diuji langsung di Node tanpa browser:

| Skenario | Yang diverifikasi |
|---|---|
| Awal bulan tanpa pengeluaran | Dana belum dianggarkan = saldo − plafon |
| Setelah belanja | Sisa plafon, bukan total plafon, yang dikurangkan |
| Saldo kurang dari sisa plafon | Status `over_allocated` dengan nilai negatif |
| Dompet terkunci | Tidak masuk saldo operasional |
| Transaksi bulan lain | Tidak dihitung |
| Sweep | Sisa plafon turun, dana belum dianggarkan tetap |
| Payload sweep | Memakai `walletId`/`toWalletId`; ditolak jika dompet sama atau nominal 0 |

Hasil: seluruh skenario lolos. Pemeriksaan sintaks untuk seluruh skrip inline juga lolos.

**Belum diuji:** tampilan kartu dan tombol sweep di browser, termasuk mode gelap dan mode privasi.

---

## 6. Batasan yang Diketahui

- Pengeluaran dari dompet tabungan tetap masuk ke *Terpakai* kategori. Angka *Dana belum dianggarkan* tidak mengurangi pengeluaran tersebut dari saldo operasional, karena saldonya memang tidak berasal dari dompet operasional.
- Sweep hanya ke satu dompet tujuan (dompet bukan operasional pertama). Jika ada beberapa dompet tabungan, pemilihan tujuan belum bisa diatur pengguna.
- Sweep mengandalkan bulan berjalan. Sweep bulan sebelumnya tidak ditawarkan.
