#!/usr/bin/env node
/**
 * Pemeriksa konfigurasi email UKu.
 *
 * Pakai:
 *   node scripts/check-smtp.js
 *   node scripts/check-smtp.js kirim ke@email.com   (uji kirim email sungguhan)
 */
const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: process.env.ENV_FILE || path.resolve(__dirname, '../.env') });

const nodemailer = require('../node_modules/nodemailer');

const host = (process.env.SMTP_HOST || '').trim();
const user = (process.env.SMTP_USER || '').trim();
const pass = (process.env.SMTP_PASS || '').replace(/\s+/g, '');
const from = (process.env.SMTP_FROM || user).trim();
const port = Number(process.env.SMTP_PORT) || 587;

function fail(message) {
  console.error(`\n[x] ${message}`);
  process.exitCode = 1;
}

console.log('Konfigurasi email UKu');
console.log('---------------------');
console.log(`Host      : ${host || '(kosong)'}`);
console.log(`Port      : ${port}`);
console.log(`User      : ${user || '(kosong)'}`);
console.log(`Password  : ${pass ? `${pass.length} karakter` : '(kosong)'}`);
console.log(`From      : ${from || '(kosong)'}`);

if (!host || !user || !pass) {
  fail('SMTP_USER / SMTP_PASS belum diisi di backend/.env.');
  process.exit(1);
}

if (pass.length !== 16 && /gmail/i.test(host)) {
  fail(
    `App Password Gmail harus 16 karakter, tetapi yang tersimpan ${pass.length} karakter.\n` +
      '    Buat App Password baru di https://myaccount.google.com/apppasswords\n' +
      '    lalu isi SMTP_PASS tanpa spasi.',
  );
  process.exit(1);
}

const transporter = nodemailer.createTransport({
  host,
  port,
  secure: process.env.SMTP_SECURE === 'true' || port === 465,
  auth: { user, pass },
});

(async () => {
  try {
    await transporter.verify();
    console.log('\n[ok] Login ke server SMTP berhasil.');
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (/535|BadCredentials|Username and Password not accepted/i.test(text)) {
      fail('Gmail menolak App Password. Pastikan Verifikasi 2 Langkah aktif dan App Password masih berlaku.');
    } else if (/534|Please log in with your web browser/i.test(text)) {
      fail('Google meminta akun pengirim login lewat browser dulu, lalu buat App Password 16 karakter.');
    } else if (/ENOTFOUND|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|ESOCKET/i.test(text)) {
      fail(`Server tidak bisa menghubungi ${host}:${port}. Periksa koneksi internet.`);
    } else {
      fail(`Verifikasi SMTP gagal: ${text}`);
    }
    process.exit(1);
  }

  const target = process.argv[2] === 'kirim' ? process.argv[3] : null;
  if (!target) {
    console.log('Tip: jalankan "node scripts/check-smtp.js kirim alamat@gmail.com" untuk uji kirim.');
    return;
  }

  try {
    const info = await transporter.sendMail({
      from,
      to: target,
      subject: 'Uji Email UKu',
      text: 'Email uji dari backend UKu. Jika Anda menerima pesan ini, konfigurasi SMTP sudah benar.',
    });
    console.log(`[ok] Email uji terkirim ke ${target} (id: ${info.messageId}).`);
    console.log('     Kalau tidak terlihat di Inbox, cek folder Spam / Promotions.');
  } catch (error) {
    fail(`Email uji gagal dikirim: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
})();
