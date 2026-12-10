import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({
  path: process.env.ENV_FILE || path.resolve(__dirname, '../.env'),
});

import app from './app';
import { initializeSchema } from './mobile/config/schema';

const port = Number(process.env.PORT) || Number(process.env.MOBILE_PORT) || 5001;

// Vercel mendeteksi Express dari entry yang mengekspor default `app`.
// Di Vercel, jangan panggil app.listen karena request ditangani serverless
// function, bukan server HTTP yang berjalan terus-menerus.
const isVercel = Boolean(process.env.VERCEL);

void initializeSchema()
  .then(() => {
    console.log('[Database] 5 Kategori Tabel berhasil diinisialisasi dan disiapkan.');
  })
  .catch((err) => {
    console.error('[Database Warning] Skema database belum dapat disiapkan; pastikan koneksi Neon PostgreSQL (DATABASE_URL) aktif dan valid.', err.message);
  })
  .finally(() => {
    const smtpUser = (process.env.SMTP_USER || '').trim();
    const smtpPass = (process.env.SMTP_PASS || '').replace(/\s+/g, '');
    if (!smtpUser || !smtpPass) {
      console.warn('[Email] SMTP_USER/SMTP_PASS kosong → OTP verifikasi & reset password tidak bisa dikirim.');
    } else if (smtpPass.length !== 16 && /gmail/i.test(process.env.SMTP_HOST || '')) {
      console.warn(
        `[Email] SMTP_PASS hanya ${smtpPass.length} karakter. App Password Gmail harus 16 karakter.`,
      );
    } else {
      console.log(`[Email] SMTP siap dipakai untuk mengirim OTP sebagai ${smtpUser}.`);
    }

    if (isVercel) {
      console.log('[Server] Berjalan sebagai Vercel Serverless Function.');
      return;
    }

    app.listen(port, () => {
      console.log(`====================================================`);
      console.log(`🚀 UKu Single Backend API berjalan di http://localhost:${port}`);
      console.log(`📡 Melayani: Mobile Flutter & Website NextJS`);
      console.log(`🤖 AI Service: Active (Gemini API with Fallback Engine)`);
      console.log(`====================================================`);
    });
  });

export default app;
