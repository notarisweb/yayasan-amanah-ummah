# Amanah Smart Android (preview)
Flutter native app, connected to the same Cloudflare Worker/Lakebase Postgres on Neon as the foundation website.
Users are invited using Admin → Jadwal, Absensi & Aplikasi → Akun aplikasi. Activation link is one-use/24h.
No public signup, no Gemini API key or server credential in the app. Access is revoked when the account or guardian relationship is disabled.
The APK is a debug preview, not a signed Play Store release.

## Notifications
- The notification center reads recent attendance events for linked children and published school/foundation posts (up to 100, 30 days); mark as read is per account.
- Teachers can opt into local, audible Android reminders on the notification page, 5 minutes before and at the start of a class; the app syncs a rolling seven-day horizon in WIB. No special exact-alarm permission is requested. Android may deliver inexact alerts late, especially during battery-saving; force-stop/reboot may cancel them. Open/refresh the app daily and after a schedule change or reboot. The alarm payload does not include private student names.
- Remote push support uses Firebase Cloud Messaging HTTP v1 with token registration scoped to the active app session, an outbox, retry leases and current permissions checked before delivery. Messages on a lockscreen are generic; open the app to view details. New accounts must opt in. No remote push is active until Firebase is configured.
- Server migration `db/004_notifications.sql`, preview Worker secret `FCM_SERVICE_ACCOUNT_JSON`, Worker var `FCM_PROJECT_ID`; use a dedicated service account with the Firebase Cloud Messaging API role only, never commit its key.
- Register Android package `id.yayasanamanahummah.amanah_smart` in the project's Firebase console. Add GitHub Actions repo variables `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`, `FIREBASE_API_KEY`, `FIREBASE_SENDER_ID` from the Android Firebase app's public client config. The workflow injects these into the binary with dart-defines. Firebase initialization is conditional; APK without these flags still supports local reminders/inbox. No need to add a private service-account key to the APK.
- After credentials and app configuration are tested, set the Worker cron trigger (e.g. every 5 minutes during school operating hours) for retries. Cron is intentionally not enabled before configuration to prevent unnecessary compute/requests. New attendance events/published news wake delivery immediately; the scheduled handler retries queued deliveries. Delivery may be duplicated after network/process failure; notifications expire after a short window. Test end-to-end with real authorized accounts and Android devices before going live.

## Other limitations
Pull-to-refresh updates parent status and school news. Staff self-reported attendance is explicitly labeled, not verified by QR. School staff must confirm pickup events. No live location tracking. Full signed release, security/privacy review, and actual device testing remain necessary.
