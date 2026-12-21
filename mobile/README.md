# Amanah Smart Android
Flutter native app, connected to the same Cloudflare Worker and Neon Postgres as the foundation website.
Users are invited using Admin → Jadwal, Absensi & Aplikasi → Akun aplikasi. Activation link is one-use/24h.
No public signup, no Gemini API key or server credential in the app. Access is revoked when the account or guardian relationship is disabled.
The signed release APK is distributed via GitHub Releases after CI verification, antivirus scan, and emulator install/launch. It is not a Play Store release.

## Notifications
- The notification center reads recent attendance events for linked children and published school/foundation posts (up to 100, 30 days); mark as read is per account.
- Teachers can opt into local, audible Android reminders on the notification page, 5 minutes before and at the start of a class; the app syncs a rolling seven-day horizon in WIB. No special exact-alarm permission is requested. Android may deliver inexact alerts late, especially during battery-saving; force-stop/reboot may cancel them. Open/refresh the app daily and after a schedule change or reboot. The alarm payload does not include private student names.
- Remote push support uses Firebase Cloud Messaging HTTP v1 with token registration scoped to the active app session, an outbox, retry leases and current permissions checked before delivery. Messages on a lockscreen are generic; open the app to view details. New accounts must opt in. No remote push is active until Firebase is configured.
- Server migration `db/004_notifications.sql`, preview Worker secret `FCM_SERVICE_ACCOUNT_JSON`, Worker var `FCM_PROJECT_ID`; use a dedicated service account with the Firebase Cloud Messaging API role only, never commit its key.
- Android package `id.yayasanamanahummah.amanah_smart` is registered in Firebase project `amanah-smart`. The public Android SDK configuration exported from Firebase Console is versioned as `mobile/firebase-client.json` (Firebase app identifiers and Firebase client API key only; no private credentials). The build helper copies it to the generated app's `android/app/google-services.json`, registers the Google services Gradle plugin, and generates matching Dart defines. This ensures native and Flutter configuration agree, including at cold start. To update the client config, replace this file with a fresh Android export from the same Firebase project. No service account key or Gemini key belongs here.
- After credentials and app configuration are tested, set the Worker cron trigger (e.g. every 5 minutes during school operating hours) for retries. Cron is intentionally not enabled before configuration to prevent unnecessary compute/requests. New attendance events/published news wake delivery immediately; the scheduled handler retries queued deliveries. Delivery may be duplicated after network/process failure; notifications expire after a short window. Test end-to-end with real authorized accounts and Android devices before going live.

## Other limitations
Pull-to-refresh updates parent status and school news. Staff self-reported attendance is explicitly labeled, not verified by QR. School staff must confirm pickup events. No live location tracking. Full signed release, security/privacy review, and actual device testing remain necessary.

## v0.5.0 — Antarmuka premium
- Palet khas Amanah Smart: charcoal/hitam, silver/abu-abu dan ungu plum.
- Desain orisinal dengan kartu ringkasan, menu cepat, navigasi bawah, dashboard sesuai peran, serta tema yang konsisten pada login, jadwal, perizinan, notifikasi dan Humas AI.
- Tidak mengubah endpoint, hak akses, penyimpanan sesi, atau mekanisme pengiriman notifikasi. Data ditampilkan dari akun yang aktif, bukan angka contoh.
- APK ini masih preview debug. Uji tampilan dan interaksi di perangkat sebelum distribusi produksi.

## v0.6.0 — Scanner absensi QR
Ketika unit sudah mengaktifkan kebijakan QR, guru/karyawan memindai kode sekolah yang berubah berkala, dengan GPS saat masuk/pulang. Setelah masuk terverifikasi, guru dapat memindai QR siswa pada kelas yang ditugaskan; petugas piket dapat mencatat kedatangan, siap dijemput, dan penjemputan setelah verifikasi manual. Server memvalidasi seluruh transisi, izin/cuti, sekolah, jadwal, dan duplikasi. Tidak ada pelacakan lokasi latar belakang. Kamera dan GPS perlu diuji langsung di HP.

## v0.7.1 — Perbaikan stabilitas dan rilis
- Penanganan respons API non-JSON, status sesi kedaluwarsa, dan Unicode.
- Mencegah operasi dashboard bertumpuk; pengingat dan notifikasi jarak jauh diproses terpisah.
- Tema graphite, silver, dan tombol oranye; perbaikan layout tanggal izin dan pesan error QR setelah refresh.
- Build release menggunakan sertifikat yayasan yang sama. Uji biometrik, kamera, GPS, dan notifikasi di HP fisik tetap diperlukan sebelum penyebaran luas.


## v0.7.2 — Absensi kerja dan scan siswa
- Beranda guru menampilkan dua menu terpisah: Absen Saya dan Scan QR Siswa, termasuk saat QR unit belum dikonfigurasi.
- Jika QR unit nonaktif, absensi mandiri masuk/pulang tetap tersedia. Untuk mengaktifkan QR, admin harus menetapkan koordinat sekolah, radius, jam masuk, menyiapkan QR dinamis karyawan dan kartu siswa serta jadwal/penugasan.
- Scanner siswa hanya menerima mode yang diizinkan server setelah petugas absen masuk terverifikasi. Pemindaian berikutnya tersedia setelah hasil pemindaian.
