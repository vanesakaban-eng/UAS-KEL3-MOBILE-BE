# Backend Mobile UKu

Backend Express + TypeScript ini berjalan terpisah dari backend website dan memakai tabel `users` pada database PostgreSQL (Neon) yang sama. Konfigurasi dibaca dari `backend/.env` (lihat `.env.example`); variabel environment yang sudah disetel pada sistem tetap dipakai.

Tabel `mobile_budgets`, `mobile_savings`, dan `mobile_transactions` dibuat otomatis saat server dimulai. Data finansial dipisahkan per `user_id`.

```bash
npm install
npm run dev
```

Server berjalan di port `5001` secara default. Gunakan variabel `MOBILE_PORT` untuk mengganti port, agar tidak memakai `PORT` milik backend website. Pastikan `DATABASE_URL` menunjuk ke database PostgreSQL (Neon) yang aktif.

Endpoint:

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/verify-email`, `POST /api/auth/logout`
- `POST /api/auth/register-mobile`, `POST /api/auth/login-mobile` (dipakai aplikasi Flutter, mendukung OTP)
- `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`

Selain autentikasi dan health-check, endpoint memerlukan header `Authorization: Bearer <token>`.

Reset password mengirim OTP enam digit melalui email. Atur `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, dan `SMTP_FROM` di `backend/.env`. Untuk Gmail, `SMTP_PASS` wajib berupa **App Password 16 karakter** (bukan password akun biasa); `SMTP_SECURE=true` dapat dipakai untuk koneksi TLS pada port 465. OTP berlaku 10 menit dan maksimal lima kali percobaan.

Registrasi mobile menggunakan konfigurasi SMTP yang sama. Data akun baru masuk ke `users` setelah OTP benar; tanpa SMTP, endpoint registrasi menolak permintaan dan akun tidak dibuat.

## Deploy ke Vercel

Vercel mendeteksi Express secara otomatis dari `src/server.ts`, yang mengekspor `app` sebagai default. Saat `process.env.VERCEL` aktif, `server.ts` tidak memanggil `app.listen` karena request ditangani Vercel Serverless Function. Jadi **tidak perlu** `api/index.ts` maupun `vercel.json`.

Langkah deploy:

1. Buka project backend di Vercel → **Settings → General → Root Directory**, isi `backend`.
2. Pastikan **Framework Preset** = `Other` (jangan pilih Next.js). Biarkan *Build Command* dan *Output Directory* kosong agar Vercel memakai deteksi otomatis.
3. Buka **Settings → Environment Variables**, lalu tambahkan untuk Production:
   - `DATABASE_URL`
   - `JWT_SECRET`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_SECURE`
   - `GEMINI_API_KEY` (opsional)
4. **Deployments → Redeploy** (matikan *Use existing Build Cache*).
5. Uji `https://<domain-backend>/api/health`; harus mengembalikan `{"status":"ok",...}`.

Catatan: berkas `.env` tidak ikut ter-deploy ke Vercel, jadi semua variabel harus diisi manual di dashboard. Jika health check masih `404 NOT_FOUND`, biasanya Root Directory belum diarahkan ke `backend` atau deployment lama masih dipakai.

Skrip pemeriksa email (jalankan lokal):

```bash
node scripts/check-smtp.js
node scripts/check-smtp.js kirim alamat@gmail.com
```