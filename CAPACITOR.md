# Panduan Capacitor (Android) — Celengan Kekayaan

Aplikasi ini menggunakan **Capacitor 8** (kompatibel dengan Node.js `>= 22.0.0`).
> Catatan: Capacitor 9 membutuhkan Node.js `>= 24.0.0`, sehingga proyek ini sengaja menggunakan versi stabil Capacitor 8 (`@capacitor/core@^8.7.2`, `@capacitor/android@^8.7.2`, `@capacitor/app@^8.1.3`, `@capacitor/filesystem@^8.1.7`, `@capacitor/share@^8.0.4`, `@capacitor/cli@^8.7.2`) agar selaras dengan lingkungan Node 22 dan saling kompatibel.

## Prasyarat
- Node.js `>= 22`
- Android Studio (beserta Android SDK & JDK 17/21 sesuai panduan Capacitor 8)

## Langkah Build APK Android

1. **Pasang dependency** (sekali atau saat `package.json` berubah):
   ```bash
   npm install
   ```

2. **Tambahkan platform Android** (sekali saja):
   ```bash
   npm run cap:add
   ```
   Perintah ini akan membuat folder `android/`.

3. **Sinkronkan kode web ke Android** (jalankan setiap kali mengubah `index.html`, `sw.js`, atau aset lain):
   ```bash
   npm run cap:sync
   ```
   Perintah ini otomatis menjalankan `npm run build:www` (menyalin aset ke `www/`) lalu `npx cap sync android`.

4. **Buka di Android Studio**:
   ```bash
   npm run cap:open
   ```

5. **Build APK di Android Studio**:
   - Tunggu proses Gradle sync selesai.
   - Pilih menu **Build → Build Bundle(s) / APK(s) → Build APK(s)** (atau jalankan langsung ke emulator/perangkat).
   - Untuk rilis Play Store / instalasi pribadi permanen, gunakan **Build → Generate Signed Bundle / APK**.

## Perilaku Khusus di Android Native
Ketika berjalan di dalam wrapper native (`window.Capacitor.isNativePlatform() === true`):
- **Service Worker** tidak didaftarkan (aset sudah dibundel lokal di dalam APK).
- **Ekspor / Buka PDF** menyimpan file ke `Directory.Cache` (`@capacitor/filesystem`) lalu membuka dialog bagikan/simpan native (`@capacitor/share`).
- **Tombol Kembali (Back Button)** menutup modal/dialog yang sedang terbuka terlebih dahulu; jika tidak ada modal terbuka, aplikasi diminimize (`App.minimizeApp()`).

## Cadangkan Data Sebelum Memperbarui
Data tersimpan di `localStorage` perangkat (`celengan_kekayaan_v4`). Sebelum memasang pembaruan besar atau mengganti `appId`/signing key, buka menu **Cadangkan → Salin JSON** dan simpan di tempat aman.
