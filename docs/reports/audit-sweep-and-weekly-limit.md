# Audit Teknis (Read-Only): Sweep Sisa Anggaran & Batas Belanja Mingguan/Harian

- **Tanggal audit:** 31 Desember 2026
- **Status:** Selesai — **read-only**, tidak ada kode aplikasi yang diubah, dihapus, atau ditulis ulang.
- **File diperiksa:** `index.html`, `www/index.html`, `sw.js`, `www/sw.js`, `test/app-logic.test.js`.
- **Sinkronisasi build:** `index.html` ↔ `www/index.html` identik (`exit 0`, `7.817` baris), `sw.js` ↔ `www/sw.js` identik (`exit 0`, `celengan-v56`).

> **Catatan nomor baris:** Karena penambahan fitur Impor JSON Anggaran sebelumnya, posisi fungsi sedikit bergeser dibanding audit lama. Semua nomor baris di bawah mengacu pada `index.html` aktual saat ini.

---

## 1. Audit Logika Sweep Sisa Anggaran

### Lokasi Aktual & Rumus
| Fungsi | Baris | Logika / Rumus Aktual |
|---|---|---|
| `calculateBudgetFunding(...)` | `1620–1674` | `operationalBalance = Σ max(0, bal)` untuk `w.includeInBudget !== false`; `totalBudgeted = Σ b` kategori `expense` `type !== 'tracking'` `b > 0`; `sumLimitCategoryRemaining = Σ max(0, b - sp)`; `remainingBudget = max(0, sumLimitCategoryRemaining - sweptAmount)`; `unallocatedFunds = operationalBalance - remainingBudget`. |
| `budgetFundingSnapshot(m)` | `1676–1691` | Memetakan dompet ke `includeInBudget: isWalletDaily(w)` dan **`balance: mainBal(w)`** (saldo di luar seluruh kantong); memetakan kategori `tracking` ke `budget: 0`, lainnya `bud(c, m)`; menghitung `sweptAmount` dari transaksi `t.type === 'transfer' && t.isBudgetSweep` di bulan `m`. |
| `sweepPlan(m, f)` | `1693–1699` | Hanya mengembalikan `null` jika `m !== ymOf() || !f || f.remainingBudget <= 0`. Memilih `to = S.wallets.find(w => !isWalletDaily(w))` (dompet non-harian **pertama**), `from = S.wallets.filter(isWalletDaily).sort((a, b) => mainBal(b) - mainBal(a))[0]` (**satu** dompet operasional dengan `mainBal` terbesar), dan **`amount = Math.round(Math.min(f.remainingBudget, from ? Math.max(0, mainBal(from)) : 0))`**. |
| `buildSweepTransferPayload(...)` | `1701–1714` | Membuat objek `{ id: uid('t'), date: dateStr, type: 'transfer', walletId: fromWalletId, toWalletId: toSavingsWalletId, amount: cleanAmount, title: 'Sweep sisa anggaran bulanan', isBudgetSweep: true }`. |
| `budgetFundingCardHTML()` | `4041–4111` | Merender panel `.bf-sweep` dan tombol `<button data-a="sweep">Sweep Sisa Anggaran</button>` kapan pun `isCurrentMonth && f.remainingBudget > 0` dan `plan.to && plan.amount > 0` (`4067–4072`). |
| `ACT.sweep()` | `4871–4913` | Menghitung ulang `sweepPlan()`. Jika `now.getDate() < dim`, membuka modal konfirmasi *"Sweep Sebelum Akhir Bulan?"* (`4897–4910`). Saat dikonfirmasi, menjalankan `execSweep()` → hitung ulang `freshPlan` → `addTx(tx)` → `toast(...)`. |

### Pengaman yang Sudah Ada vs Belum Ada
- **Sudah ada:**
  - Tidak muncul pada bulan lampau atau `MF === 'all'` (bila bukan bulan berjalan).
  - Menolak nominal `<= 0` dan dompet sumber/tujuan yang sama (`1703`).
  - Meminta konfirmasi modal sebelum akhir bulan (`now.getDate() < dim`, `4897`).
  - Menghitung ulang `freshPlan` sesaat sebelum `addTx(tx)` (`4880–4881`).
  - Menolak transfer jika `wallet.balance < amount` (`addTx`, `1473`).
- **BELUM ada (risiko utama):**
  1. **Tidak diblokir / dibatasi di awal bulan:** `sweepPlan()` tidak memeriksa sisa hari bulan. Pada tanggal 1 saat `spent === 0`, `remainingBudget ≈ totalBudgeted`, sehingga tombol **Sweep Sisa Anggaran** langsung menawarkan **`min(totalBudgeted, mainBal(dompetTerbesar))`** — **berpotensi menyedot saldo penuh satu dompet operasional terbesar (mis. `Bank BNI`)**.
  2. **Tidak menyisihkan tagihan rutin (`S.schedules`) belum dibayar:** Uang yang sebenarnya sudah dipesan oleh `safe().bills` tetap dianggap boleh disweep.
  3. **Tidak menyisihkan jatah belanja minggu berjalan (`safe().weekLimit`) maupun `safe().todayRemaining`.**
  4. **Pemilihan dompet kaku:** `from` selalu 1 dompet terbesar (padahal `operationalBalance` adalah gabungan semua dompet harian), dan `to` selalu dompet `!isWalletDaily` pertama di array tanpa opsi memilih tujuan.
  5. **Potensi mismatch `mainBal` vs `wallet.balance`:** `addTx()` (`1473`) mengecek `wallet.balance < needed`, bukan `mainBal(wallet) < needed` (meski `sweepPlan()` sendiri sudah membatasi ke `mainBal(from)`).

### Dampak Transaksi Sweep ke `safe()` dan Laporan PDF
- **Pencatatan:** `type: 'transfer'`, `isBudgetSweep: true`. Jika dihapus dari Riwayat, `eff(t, -1)` mengembalikan saldo dan `sweptAmount` otomatis turun kembali.
- **Dampak ke `safe()` (`1516–1588`):** **LANGSUNG MENURUNKAN batas mingguan & harian**, karena `from` adalah dompet harian (`isWalletDaily(from) === true`). Mengurangi `from.balance` menurunkan `mainBal(from)` → `bal` → `pool` → `weekLimit` dan `dailyAllow`.
- **Dampak ke PDF `report()` (`6756–7420`):**
  - Tidak dihitung sebagai pemasukan (`inc`) maupun pengeluaran (`exT`), sehingga `net`, `dayaBeli`, `targetPool`, dan `balDelta` tetap bersih.
  - Muncul di **Hal 3** pada *Ringkasan Transfer Antar Dompet* dan menggeser saldo dari kelompok `Operasional` ke `Tabungan`.

---

## 2. Audit Penentuan Batas Mingguan & Kategori yang Masuk

### Rumus Lengkap `safe(extra = 0)` (`1516–1588`) & `weekBounds()` (`1482–1501`)
Jendela waktu: minggu kalender **Senin–Minggu**, dipotong ke `[1, daysInMonth]` bulan berjalan.

```text
daysFromWeekStart = max(1, wb.daysInMonth - wb.startDay + 1)
bal               = Σ max(0, mainBal(w)) untuk w dengan isWalletDaily(w)
bills             = Σ s.amount untuk S.schedules (active !== false, type === 'expense', nextDate.slice(0,7) <= cm)
dailyTxWeek       = transaksi expense, tanpa billId/scheduleId, isDaily(t) === true, date ∈ [wb.start, wb.today]
weekSpent         = Σ max(0, t.amount - lockedPart(t)) untuk dailyTxWeek
todaySpent        = Σ max(0, t.amount - lockedPart(t)) untuk dailyTxWeek bertanggal hari ini
prevWeekSpent     = max(0, weekSpent - todaySpent)
nd                = Σ max(0, t.amount - lockedPart(t)) untuk expense non-harian hari ini (hanya info di whyWeekly)
short             = Σ max(0, locked(w.id) - w.balance) untuk dompet harian (hanya peringatan hero)

pool              = bal + weekSpent - bills - extra
baseDaily         = max(0, pool / daysFromWeekStart)
weekLimit         = max(0, round(baseDaily * wb.weekDays))
weekRemaining     = weekLimit - weekSpent
dailyAllow        = max(0, round(max(0, weekRemaining) / wb.weekDaysLeft))
todayLimit        = max(0, round(max(0, weekLimit - prevWeekSpent) / wb.weekDaysLeft))
todayRemaining    = todayLimit - todaySpent
tomorrowPerDay    = wb.futureWeekDays > 0 ? max(0, round(max(0, weekRemaining) / wb.futureWeekDays)) : 0
```

> **Catatan `extra`:** Hanya dipakai pada kalkulator simulasi target (`ACT.sim()`), bernilai `0` di Beranda (`heroHTML`), `ACT.whyWeekly()`, dan PDF `report()`.

### Aturan Fallback `isDaily(t)` (`995–1003`)
Urutan prioritas:
1. Override per transaksi: jika `t.daily === true` atau `t.daily === false` → pakai `t.daily`.
2. Jika kategori `t.categoryId` **tidak ditemukan** (`!c`) → **fallback `true`** (masuk hitungan harian).
3. Override per kategori: jika `c.daily === true` atau `c.daily === false` → pakai `c.daily`.
4. Jika nama kategori ada di `KNOWN_CATS` (27 kategori bawaan `NEWCATS`) → cek `DAILY_DEF.has(c.name)`.
5. **Jika kategori buatan pengguna / hasil rename yang belum punya `c.daily`** → **fallback `true` (otomatis masuk hitungan harian!)**.

Pada form `FORMS.cat()` (`3011`), checkbox `daily` juga **default `checked`** (`true`). Pada `FORMS.ecat()` (`3375`, `3386`), saat disimpan nilainya dipersist sebagai boolean eksplisit `c.daily = !!v.daily`.

### Daftar Lengkap Kategori Bawaan (`NEWCATS` `943–952` & `INC_CATS` `962–965`)

**Status Harian — Masuk Batas Mingguan (`DAILY_DEF`, 6 kategori):**
| # | Kategori | Grup (`GORD`) | Tipe Bawaan |
|---|---|---|---|
| 1 | `Makan & Minum` | Makan & Harian | `limit` |
| 2 | `Dapur/Groceries` | Makan & Harian | `limit` |
| 3 | `Jajan` | Makan & Harian | `limit` |
| 4 | `Ngedate/ngafe` | Makan & Harian | `limit` |
| 5 | `BENSIN` | Transportasi | `limit` |
| 6 | `Parkir` | Transportasi | `limit` |

**Status Non-Harian — Dikecualikan dari `weekSpent` (21 kategori expense):**
| # | Kategori | Grup (`GORD`) | Tipe Bawaan |
|---|---|---|---|
| 1 | `Service Motor` | Transportasi | `limit` |
| 2 | `Rumah` | Rumah & Tagihan | `limit` |
| 3 | `Listrik Rumah` | Rumah & Tagihan | `limit` |
| 4 | `Kuota/Pulsa` | Rumah & Tagihan | `limit` |
| 5 | `Biaya Admin` | Rumah & Tagihan | `tracking` |
| 6 | `Jasa/Service` | Rumah & Tagihan | `limit` |
| 7 | `ISTRI` | Keluarga & Sosial | `limit` |
| 8 | `OrangTua/Saudara/Keluarga` | Keluarga & Sosial | `limit` |
| 9 | `Sadaqah/Donasi` | Keluarga & Sosial | `limit` |
| 10 | `Belanja` | Gaya Hidup | `limit` |
| 11 | `Hiburan/Subscription/Permainan` | Gaya Hidup | `limit` |
| 12 | `HOBI BREW dan RUNNING dan GIM` | Gaya Hidup | `limit` |
| 13 | `Olahraga` | Gaya Hidup | `limit` |
| 14 | `Personal Care` | Gaya Hidup | `limit` |
| 15 | `Liburan — Makan & Aktivitas` | Liburan | `tracking` |
| 16 | `Liburan — Tiket & Akomodasi` | Liburan | `tracking` |
| 17 | `Kesehatan` | Kesehatan & Edukasi | `limit` |
| 18 | `Pendidikan` | Kesehatan & Edukasi | `limit` |
| 19 | `Profesi` | Kesehatan & Edukasi | `limit` |
| 20 | `Lainnya/Darurat` | Lainnya | `limit` |
| 21 | `lupa` | Lainnya | `tracking` |

*(6 kategori pemasukan di `INC_CATS` — `Gaji`, `Bonus & Tunjangan`, `Hadiah`, `Hasil Investasi`, `Pengembalian / Refund`, `Pemasukan Lainnya` — selalu `kind: 'income'` sehingga tidak masuk `safe()`.)*

> **Kategori custom pengguna** (mis. `DATEEE`, `BUFFER`, atau hasil rename `Listrik Rumah` → `Listrik`) **tidak ada di `KNOWN_CATS`**, sehingga tanpa `c.daily: false` eksplisit akan otomatis dianggap **`daily: true`**!

### Pengaruh Pagu (`c.bm[m]`) dan Saldo Kantong (`DATEEE`, `Listrik`, `BUFFER`, dll.)
1. **Perubahan pagu kategori (`c.bm[m]` / `c.budget`):** **TIDAK memengaruhi** `safe()` (`weekLimit`, `dailyAllow`, `todayLimit`) baik di Beranda (`heroHTML`) maupun di PDF (`report()`). Pagu hanya dipakai oleh `budgetFundingCardHTML`, `catRow`, `homeHTML` rings, `budgetMood`, dan PDF Hal 1/2/4.
2. **Saldo kantong (`S.pockets`):** **MEMENGARUHI `safe()` secara langsung** lewat `mainBal(w) = w.balance - Σ semua p.balance` (`1436–1438`):
   - Memasukkan uang ke kantong **apa pun** (`saving`, `emergency`, maupun `spending` seperti `DATEEE`/`Listrik`/`BUFFER`) langsung menurunkan `mainBal(w)` → menurunkan `safe().bal`, `weekLimit`, dan `dailyAllow`.
3. **TEMUAN BUG LOGIKA pada pengeluaran dari kantong `spending` (`1446–1449`, `1459–1465`, `1534`, `1552`):**
   - `lockedPart(t)` **hanya** mengembalikan `t.pocketAmt` untuk kantong `p.type === 'saving' || p.type === 'emergency'`.
   - Untuk kantong **`p.type === 'spending'`**, `lockedPart(t)` mengembalikan **`0`**.
   - Akibatnya, saat pengguna mencatat pengeluaran **harian** (`isDaily(t) === true`) yang dibayar dari kantong `spending`:
     1. `eff()` mengurangi `w.balance` **dan** `pk.balance` secara bersamaan → **`mainBal(w)` tetap sama** (uang berasal dari kantong, bukan saldo bebas).
     2. Namun di `safe()`, `weekSpent` tetap bertambah **`+t.amount`** (karena `lockedPart(t) === 0`).
     3. Maka **`pool = bal + weekSpent - bills` justru NAIK sebesar `+t.amount`**, sehingga menggelembungkan `weekLimit` dan `dailyAllow` secara keliru!
   - *(Sebaliknya, jika `p.type === 'saving' || 'emergency'`, `lockedPart(t)` sudah menguranginya sehingga tidak menggelembung.)*

### Ketidaksesuaian UI (`Anggaran & Kategori`)
- **`catRow()` (`4147–4172`) tidak menampilkan indikator/badge `Harian` vs `Non-harian` sama sekali!** Baris hanya menampilkan `Ada batasnya` atau `Catat saja` (`typeLbl`, `4153`). Pengguna tidak bisa melihat kategori mana yang masuk batas mingguan tanpa membuka *Edit* (`FORMS.ecat()`) satu per satu.
- Selain itu, label grup `🍽️ Makan & Harian` (`972`) berpotensi membingungkan karena `BENSIN` dan `Parkir` (keduanya harian) berada di `🚗 Transportasi`, sementara kategori custom di grup mana pun default-nya `daily: true`.
- Checkbox di `FORMS.ecat()` (`3375`) berlabel `"Hitung ke batas mingguan"` tetapi hint di `syncTxDaily()` (`2542`) masih memakai istilah `"Masuk hitungan harian"` / `"Tidak masuk hitungan harian"` (inkonsistensi terminologi ringan).

---

## 3. Titik Integrasi Tes & Rekomendasi Patch Minimal

### Unit Test Existing (`test/app-logic.test.js`) yang Wajib Dijaga/Diperbarui
| Tes | Baris | Aspek yang Diuji |
|---|---|---|
| A1 | `240–268` | `calculateBudgetFunding` mengabaikan `tracking`/`income` dan menjumlah sisa per kategori. |
| A7 & A8 | `328–350` | `budgetFundingCardHTML()` menyembunyikan status unallocated bulan lalu & `ACT.sweep()` wajib konfirmasi sebelum akhir bulan (tgl 10 Des → menunggu `ACT.yes()`, assert `isBudgetSweep === true`). |
| `weekBounds` | `405–435` | Pemotongan jendela Senin–Minggu di awal/akhir bulan. |
| `safe()` | `437–517` | Anti-hitung-ganda, overspend, redistribusi, saldo 0, tagihan, dan pengeluaran non-harian. *(Belum ada tes untuk pengeluaran dari kantong `spending`!)* |
| PDF #17 | `701–820` | Memastikan angka batas harian/mingguan di Hal 1 PDF sama persis dengan `safe()` dan `balOperasional`/`balTabungan` berbasis flag dompet/kantong. |
| Budget JSON #25 | `1063–1116` | Memastikan `budgetFundingCardHTML()` berubah ke `over_allocated` setelah impor JSON. |

### Rekomendasi Skema Perbaikan Minimal (Tanpa Ubah Skema Transaksi Existing)
1. **Perbaiki bug `lockedPart(t)` di `safe()` (`1446–1449` atau `1534`):**
   - Karena `mainBal(w)` mengecualikan **semua** kantong (`saving`, `emergency`, `spending`), buat helper khusus di `safe()` (mis. `pocketPart(t) = p ? (t.pocketAmt || 0) : 0`) agar pengeluaran dari kantong `spending` tidak menggelembungkan `pool` di `safe()`. *(Jangan ubah `lockedPart(t)` jika ada tempat lain yang memang hanya ingin kantong terkunci — cek dulu pemanggilnya; saat ini satu-satunya pemanggil adalah `safe()`.)*
2. **Perketat `sweepPlan()` & `ACT.sweep()` (`1693–1699`, `4871–4913`):**
   - Hitung cadangan wajib sebelum sweep: `safeReserve = bills + Math.max(0, safe().weekRemaining)` (atau sembunyikan/beri peringatan kuat tombol sweep bila `now.getDate() < dim - 3`, kecuali user memilih mode manual).
   - Batasi nominal default `sweepable = max(0, min(f.remainingBudget, mainBal(from) - safeReserve))`.
   - Di modal konfirmasi `ACT.sweep()`, tambahkan pilihan dompet **sumber (`from`)**, dompet **tujuan (`to`)**, dan **input nominal** (tidak memaksa 100% `mainBal` dompet terbesar).
   - Pertahankan alur konfirmasi `YES` dan transaksi `transfer` + `isBudgetSweep: true` agar tes A8 & riwayat tetap kompatibel.
3. **Transparansi & kontrol kategori harian (`catRow()`, `isDaily()`, `FORMS.cat()`):**
   - Tambahkan badge ringkas `Harian` (atau `Mingguan`) vs `Non-harian` di `catRow()` (`4153–4163`) agar pengguna langsung melihat kategori mana yang masuk hitungan `safe()`.
   - Pertimbangkan mengubah default fallback kategori custom baru (`!KNOWN_CATS.has(c.name)`) menjadi `false` **atau** menampilkan penanda jelas `Belum diatur (ikut mingguan)` di UI agar tidak ada kategori tagihan/custom seperti `Listrik`/`BUFFER`/`DATEEE` yang diam-diam masuk `weekSpent`.
   - Tambahkan ringkasan/panel cepat di modal `whyWeekly()` atau `Anggaran & Kategori` untuk melihat & men-toggle daftar kategori yang masuk batas mingguan.
   - Samakan terminologi di `syncTxDaily()` (`2542`) dari `"Masuk hitungan harian"` ke `"Masuk batas mingguan"`.
4. **Tambahkan unit test baru saat patch dikerjakan:**
   - Pengeluaran harian dari kantong `spending` tidak menaikkan `safe().weekLimit`.
   - `sweepPlan()` tidak menguras saldo yang dibutuhkan tagihan/sisa jatah minggu berjalan di awal bulan.
   - Kategori custom tanpa `c.daily` berperilaku sesuai aturan fallback baru dan badge tampil di `catRow()`.
