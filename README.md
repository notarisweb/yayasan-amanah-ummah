# Yayasan Amanah Ummah Surakarta — portal terintegrasi
Versi awal (MVP) oleh Mersi Digital. **Astro static + React + Hono Cloudflare Worker + Neon PostgreSQL + Better Auth (self-managed) + Gemini REST API**. Tidak menggunakan Next.js/OpenNext atau server Node yang harus terus hidup.

## Modul
- Website publik responsif dengan profil, 4 pilar program, daftar 13 unit dari situs resmi, kontak, berita, dan tautan donasi resmi.
- Portal administrator: ringkasan, kelola sekolah, editor teks 3 bagian beranda, publikasi berita dan draf, pencatatan awal siswa/karyawan, gelombang dan status administratif PPDB, serta knowledge base publik dengan persetujuan.
- PPDB awal dengan formulir minimal, persetujuan wali, referensi unik, pembatasan permintaan dan verifikasi status administratif. **Default nonaktif** sampai format, kebijakan privasi, jadwal, dan operasional disetujui yayasan.
- Chat publik: data sekolah, konten terbit, knowledge base yang disetujui, serta informasi gelombang publik dibaca dari database. Gemini opsional melalui REST API, tidak diberikan koneksi database ataupun tabel privat. Fallback informasi dasar diberi label jelas.
- Dua scope akses: admin yayasan dan admin sekolah. Sesi Better Auth; signup publik dimatikan. Login admin perlu dibuat oleh operator resmi.

## Data dan lisensi
Data awal diparafrasekan dari https://yayasanamanahummah.id/ beserta profil, program, pendidikan, menu unit dan artikel. RA 4–8 belum memiliki lokasi terverifikasi. Tidak ada tebakan biaya, jadwal, kuota, angka siswa, atau tenaga kerja. Gambar dokumentasi ditautkan ke situs resmi, bukan disalin; konfirmasi izin penggunaan dan siapkan media lokal sebelum produksi. Monogram AU sementara bukan logo resmi. Website lama tidak diubah.

## Instalasi lokal
Node 24 dianjurkan; gunakan versi terkunci di package-lock.
```sh
npm ci
npm run check
npm test
npm run build
npm run preview
```
Preview Worker mencakup HTML statis dan endpoint Hono. Tanpa rahasia, halaman publik dan fallback FAQ dapat digunakan, PPDB dan admin terkunci. Astro dev hanya menjalankan frontend; gunakan Wrangler preview untuk API.

## Database Neon
Buat project khusus Yayasan Amanah Ummah (Singapore) terpisah dari project Mersi Digital. Jalankan migrasi `db/001_initial.sql` dan seed via bootstrap pada project baru. Untuk database yang sudah berisi data, uji pada branch pengembangan dan gunakan backup terlebih dahulu. Runtime menggunakan pooled URL; migrasi memakai direct URL.
1. Buat `.dev.vars` lokal (diabaikan Git; jangan commit) berdasarkan `.env.example`.
2. Isi DATABASE_URL, DATABASE_URL_UNPOOLED, BETTER_AUTH_URL (origin tempat portal dijalankan, mis. URL worker), BETTER_AUTH_SECRET (random >=32 karakter), ADMIN_EMAIL dan ADMIN_PASSWORD (>=12 karakter).
3. Jalankan `npm run bootstrap` satu kali. Untuk admin sekolah, tetapkan ADMIN_SCHOOL_ID ke ID sekolah tertentu sebelum menjalankan bootstrap dengan email yang berbeda. Jangan gunakan ulang akun yayasan.
4. Hapus ADMIN_PASSWORD dari file setelah bootstrap; simpan di password manager yang dikelola yayasan. Tidak ada password bawaan. Untuk deployment yang sudah berjalan, operator juga dapat menyiapkan akun admin tanpa kata sandi dan undangan satu kali dengan hash SHA-256 di tabel verification; kata sandi dibuat sendiri di /activate-admin/. Jangan masukkan tautan undangan, password, atau secret ke GitHub. Tautan undangan hanya boleh diberikan kepada administrator resmi, dan harus memiliki masa berlaku pendek.
5. Saat produksi gunakan akun database terbatas dan backup; uji hak akses dan isolasi sekolah.

## Deploy Cloudflare
Repo GitHub: notarisweb/yayasan-amanah-ummah. Pilih Workers & Pages → Create → Import Git repository → repo ini. Build command: `npm ci && npm run build`. Deploy command: `npx wrangler deploy`. `wrangler.jsonc` mengatur aset statis Astro sekaligus routing `/api/*` ke Worker. Nama Worker baru `amanah-ummah-preview` agar tidak merombak domain lama.
Sebagai secret di Worker (bukan GitHub/vars publik), masukkan DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, GEMINI_API_KEY. BETTER_AUTH_URL adalah origin aktual Worker, bukan domain lama jika hanya preview.
Default GEMINI_MODEL adalah `gemini-3.5-flash-lite` (pengganti 2.5 Flash); cocokkan dengan model yang tersedia untuk API key proyek Google AI Studio. Integrasi memakai Gemini Interactions API stateless (store=false), tanpa parameter sampling custom. Respons fallback menyertakan kode kondisi yang aman, bukan informasi rahasia. API key disimpan di Cloudflare secrets. Uji chat dan cek kebijakan pemrosesan data Google; jangan gunakan data pribadi.
Jangan ubah PPDB_ENABLED menjadi true sebelum yayasan mengesahkan formulir, pemberitahuan privasi, verifikasi, perlindungan anak, rate limit/Turnstile, penyimpanan, retensi, dan operasi pendaftaran.
Jangan hubungkan domain produksi hingga staging lulus acceptance test.

## Catatan implementasi
- Autentikasi adalah Better Auth self-managed di database project, bukan Neon Managed Auth. Tidak mengubah neon_auth project lama.
- CMS mencakup editor teks untuk 3 bagian beranda, berita/draf dengan foto sampul dan URL artikel yang dapat dibagikan, daftar sekolah, dan pengaturan identitas website, logo, gambar utama, kontak serta donasi melalui dashboard. Belum ada page builder WordPress, media library R2, upload dokumen, editor seluruh layout homepage, atau workflow persetujuan lengkap.
- Update database yang sudah berjalan: terapkan `db/002_cms_settings.sql` sebagai owner sebelum deploy. Pengaturan default digunakan bila belum ada row. Admin yayasan berwenang mengubah pengaturan publik. Gambar masih menggunakan URL HTTPS, bukan upload file.
- Sistem informasi awal mencakup data siswa/karyawan, jadwal mingguan, pencatatan status kedatangan/kelas/penjemputan dan absensi karyawan, serta undangan akun aplikasi wali murid/guru/karyawan. Absensi mandiri belum diverifikasi QR. Belum payroll, penilaian, tugas, keuangan, impor/ekspor lengkap, MFA, atau reset password/email.
- Knowledge base memasukkan hingga 100 entri publik dan DB publik dengan batas panjang; belum vector search/embedding, PDF ingestion, riwayat chat, streaming, atau evaluasi terstruktur. Gemini dapat keliru; hubungkan humas manusia.
- Belum ada gateway pembayaran, keputusan otomatis kelulusan, pengumuman pribadi, atau upload berkas anak. Pendaftaran dibuat sebagai pengajuan awal, bukan penerimaan.
- Role scope divalidasi di API, namun belum ada RLS defense-in-depth. Sebelum memasukkan data nyata, lakukan uji penetrasi, peninjauan akses, audit, kebijakan privasi, backup, retensi data, rate limit, dan uji end-to-end nyata.
- Default API membatasi ukuran permintaan; database rate limiting hanya setelah konfigurasi. Perlu lapisan Cloudflare Turnstile serta batas trafik/budget yang nyata sebelum PPDB atau AI dibuka publik.

### CI/CD terisolasi
Repository menyediakan GitHub Actions untuk pemeriksaan tipe, tes, build dan deploy otomatis dari branch main. Untuk mengaktifkan deploy, buat **Account API token Cloudflare** berperan Workers Editor dengan scope Specified Workers hanya `amanah-ummah-preview`. Simpan ke GitHub repository Settings → Secrets and variables → Actions sebagai secret `CLOUDFLARE_API_TOKEN`. Jangan gunakan token proyek lain. Tanpa secret, workflow hanya memvalidasi build. Jangan aktifkan Workers Builds native bersamaan agar tidak terjadi deployment ganda. Runtime DATABASE_URL, BETTER_AUTH_SECRET, GEMINI_API_KEY tetap di Cloudflare Worker, bukan workflow.

### SIS dan Amanah Smart (preview)
Terapkan db/003_school_operations.sql sebagai owner sebelum deploy. Migrasi aditif menambah tabel jadwal dan log peristiwa, profil mobile, serta hubungan wali–siswa. Jalankan db/test_school_operations.sql HANYA pada cabang pengembangan (membuat fixture sintetis). Menu admin Jadwal, Absensi & Aplikasi berisi jadwal, status siswa dan absensi. Admin yayasan membuat akun undangan aplikasi, mengaitkan anak/karyawan, dan dapat menonaktifkan akses. Tautan undangan berisi token satu kali; berikan hanya secara pribadi. Kontak WhatsApp Humas berbeda dari kantor dan diatur di Pengaturan Website. Aplikasi Flutter berada di mobile/; GitHub Actions membangun debug APK tanpa credential produksi. Baca mobile/README.md. Notifikasi push FCM, suara jadwal, QR terverifikasi dan Play Store belum aktif. Jangan masukkan data anak nyata sebelum uji akses end-to-end dan persetujuan kebijakan privasi.

### Android notification center (v0.2)
Migration `db/004_notifications.sql` adds a per-account read timestamp and private push-device/outbox tables (no sample data in production). School and guardian scope is rechecked at delivery, and lockscreen messages are generic. The Flutter notification center supports attendance/news and an opt-in audible local schedule reminder in WIB. Local reminder timing is approximate and requires sync after reboot/schedule changes. FCM is optional and intentionally inactive until configured. See [mobile/README.md](mobile/README.md) for configuration and tests.


## Firebase Cloud Messaging commissioning
The preview Worker is configured for Firebase project `amanah-smart` using
`FCM_PROJECT_ID` and dedicated, FCM-scoped `FCM_SERVICE_ACCOUNT_JSON` secrets.
Never commit or expose the service-account JSON. The Android preview was built
with the matching public client configuration.

The Google OAuth + FCM API validation was successful in the deployed Worker
using `validate_only: true`; actual device delivery requires a real opted-in
authorized Android account and end-to-end testing. A foundation administrator
can POST `/api/admin/notifications/provider-check` for a rate-limited dry run.
The public commissioning endpoint `/api/health/push-check` is disabled by
default via `FCM_DIAGNOSTIC_ENABLED=false` and must remain disabled after testing.

Retry schedule: `*/30 23,0-10 * * *` (daily 06:00–17:30 WIB). Immediate
push delivery still starts when an authorized notification-producing event
is written; the cron is a retry mechanism. Empty outboxes do not request a
Google OAuth token. A cron interval can delay retries and should be reviewed
against real school hours and free-plan compute usage before production rollout.

### Perizinan online (Android 0.4.0)
- Wali murid mengajukan izin/sakit untuk anak yang masih terhubung dan aktif; guru/karyawan mengajukan izin, sakit atau cuti untuk diri sendiri.
- Pilih rentang tanggal mulai hari ini (maks. 90 hari ke depan), rentang maksimal 31 hari kalender, dan catatan singkat opsional, tanpa rincian medis.
- Admin yayasan/sekolah meninjau dari menu Perizinan Online, menurut unit. Penolakan wajib mencantumkan catatan. Keputusan final dicatat pada audit log; permohonan yang masih menunggu atau disetujui tidak boleh bertumpang tindih.
- Status terlihat setelah memuat ulang riwayat di aplikasi. Tahap ini tidak mengirim push baru untuk izin, tidak otomatis menandai absensi, dan tidak menangani saldo cuti.
- Terapkan `db/005_leave_requests.sql` sebelum deployment (uji `db/test_leave_requests.sql` hanya di branch pengembangan), lalu build APK preview. Modul tidak dibuka ke publik atau Gemini.

### Absensi QR Code (Android 0.6.0)
- Migrasi aditif `db/006_qr_attendance.sql`; uji `db/test_qr_attendance.sql` **hanya** pada cabang dev. Kebijakan QR tidak aktif otomatis, satu konfigurasi per sekolah. Admin memilih unit, mengisi koordinat di titik absensi, radius 50–500 m, batas masuk WIB, lalu mengaktifkan kebijakan **di luar jam kerja**. Absensi manual admin tetap menjadi pengecualian yang ditandai; self-report dan konfirmasi hadir dari APK lama diblokir pada unit aktif.
- Dashboard **Absensi QR Code**: generate kartu massal (kartu lama tetap valid), cetak maksimal 100 kartu per batch, foto cetak lokal, rotasi/cabut kode, layar QR sekolah berubah setiap 25 detik (masa berlaku 60 detik), penugasan piket/guru pengganti harian, rekap per tanggal dan CSV. Kode kartu tidak berisi nama atau NIS; jangan bagikan kartu dan QR sekolah secara publik.
- Android: scan QR sekolah + izin lokasi foreground untuk masuk/pulang, server cek lokasi/akurasi/waktu dan kehadiran aktif, kemudian pilih mode siswa. Guru hanya kelas yang ditugaskan pada hari itu; piket hanya unit sendiri untuk datang/siap/jemput. Cuti disetujui, check-out, QR dicabut, transisi tidak valid dan duplikasi ditolak. QR kartu **bukan** bukti identitas penjemput; petugas wajib verifikasi secara nyata. Push memanfaatkan outbox yang sudah ada.
- Tidak menyimpan koordinat presisi karyawan maupun foto cetak. Pengujian perangkat fisik/GPS/kamera dan persetujuan kebijakan privasi diperlukan sebelum penggunaan data nyata. GPS bisa dipalsukan pada perangkat yang dimodifikasi; QR sementara bisa dibagikan sebelum kedaluwarsa. Ini bukan attestation anti-fraud. Batas keterlambatan laporan memakai konfigurasi saat ini, dan rekap hanya siswa/karyawan aktif yang termuat (maks. 5000/1000). 

### Notifikasi konfirmasi donasi melalui Fonnte

Jalankan migrasi `db/011_donation_confirmation.sql` terlebih dahulu. Tambahkan Device Token Fonnte sebagai secret `FONNTE_TOKEN` pada Worker Cloudflare (jangan simpan dalam Git). Pastikan perangkat WhatsApp pengirim di Fonnte terhubung, dan nomor admin donasi beserta QRIS resmi telah diverifikasi pada menu Donasi → QRIS & WhatsApp. Konfirmasi donatur dicatat sebelum pengiriman; Fonnte hanya menerima referensi, program dan nominal, bukan nama atau nomor pribadi donatur. Status antrean tidak membuktikan pesan telah sampai. Satu percobaan otomatis per transaksi, dibatasi 50/hari UTC; jika belum terhubung, gagal atau melampaui batas, donatur dapat menghubungi admin secara manual. Konfirmasi tidak mengubah status pembayaran; admin tetap memeriksa mutasi rekening.


## Manajemen administrator
Terapkan `db/018_administrator_management.sql` sebelum deploy. Migrasi menambahkan status aktif pada membership dan mempertahankan akun yang sudah ada.
Admin Yayasan dapat membuka Sistem & AI → Manajemen Administrator untuk menambah akun admin baru (email yang belum terdaftar), memilih cakupan yayasan atau satu unit aktif, menyalin undangan sekali pakai yang berlaku 24 jam, memperbarui nama/peran/unit, dan menonaktifkan atau mengaktifkan kembali akses.
Admin Sekolah tidak dapat melihat menu atau mengakses endpoint pengelolaan. Akun sendiri tidak dapat diubah/nonaktifkan dari menu ini; mutasi diserialisasi dan hak aktor dicek ulang di database. Perubahan cakupan dan penonaktifan mencabut sesi; tautan undangan untuk akun nonaktif tidak berlaku. Email identitas tidak dapat diubah dari menu ini dan akun aplikasi tidak dipromosikan secara otomatis. Undangan dibagikan secara manual hanya kepada administrator resmi.
