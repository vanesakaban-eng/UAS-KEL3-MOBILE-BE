import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import db from '../config/db';
import { getJwtSecret } from '../config/jwt';
import nodemailer from 'nodemailer';

// Konfigurasi Nodemailer (SMTP Gmail) — memakai variabel yang sama
// dengan alur OTP mobile supaya cukup satu konfigurasi.
const smtpPort = Number(process.env.SMTP_PORT) || 587;
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: smtpPort,
  secure: process.env.SMTP_SECURE === 'true' || smtpPort === 465,
  auth: {
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
});

// 1. REGISTER (Menyimpan data ke PostgreSQL)
export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const nama = req.body.nama || req.body.name || req.body.username;
    const { email, password } = req.body;
    const whatsapp = req.body.whatsapp || req.body.phoneNumber || '';
    // Pendaftaran lewat website admin selalu menghasilkan role admin.
    // Role dari client sengaja diabaikan agar tidak bisa dimanipulasi.
    const userRole = 'admin';

    if (!nama || !email || !password) {
      res.status(400).json({ message: 'Nama, email, dan password wajib diisi!' });
      return;
    }

    // Pendaftaran hanya menerima email @gmail.com.
    const emailDomain = String(email).trim().toLowerCase().split('@').pop() || '';
    if (emailDomain !== 'gmail.com') {
      res.status(400).json({
        message: 'Pendaftaran hanya menerima email @gmail.com. Contoh: nama@gmail.com.',
      });
      return;
    }

    // Cek apakah email sudah terdaftar
    const { rows: existingUsers } = await db.query(
      'SELECT id FROM users WHERE email = $1',
      [email]
    );

    if (existingUsers.length > 0) {
      res.status(400).json({ message: 'Email sudah terdaftar!' });
      return;
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);
    const userWhatsapp = whatsapp || '';

    // Simpan ke PostgreSQL
    const { rows: insertedRows } = await db.query(
      'INSERT INTO users (nama, email, whatsapp, password, role) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [nama, email, userWhatsapp, hashedPassword, userRole]
    );

    res.status(201).json({
      message: 'Registrasi berhasil!',
      user: {
        id: insertedRows[0].id,
        nama,
        email,
        role: userRole,
      },
    });
  } catch (error: any) {
    console.error('ERROR REGISTER:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server', error: error.message });
  }
};

// 2. LOGIN (Mengecek kredensial di PostgreSQL)
export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;
    console.log('Mencoba login untuk email:', email);

    const { rows: users } = await db.query(
      'SELECT * FROM users WHERE email = $1',
      [email]
    );

    if (users.length === 0) {
      res.status(400).json({ message: 'Email atau kata sandi salah!' });
      return;
    }

    const user = users[0];
    console.log('User ditemukan di database:', user.email);

    const isMatch = await bcrypt.compare(password, user.password);
    console.log('Apakah password cocok?', isMatch);

    if (!isMatch) {
      res.status(400).json({ message: 'Email atau kata sandi salah!' });
      return;
    }

    // Buat Token JWT
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      getJwtSecret(),
      { expiresIn: '1d' }
    );
    console.log('Token berhasil dibuat, mengirim respons ke frontend...');

    res.status(200).json({
      message: 'Login berhasil!',
      token,
      user: {
        id: user.id,
        nama: user.nama,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error: any) {
    console.error('ERROR SAAT LOGIN:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server', error: error.message });
  }
};

// 3. LOGOUT
export const logout = (_req: Request, res: Response): void => {
  res.status(200).json({ message: 'Logout berhasil, sesi telah diakhiri!' });
};

// 4. FORGOT PASSWORD (Permintaan Reset Sandi)
export const lupasandi = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email } = req.body;

    const { rows: users } = await db.query(
      'SELECT id, email FROM users WHERE email = $1',
      [email]
    );

    if (users.length === 0) {
      res.status(404).json({ message: 'Email tidak ditemukan di sistem kami.' });
      return;
    }

    const mailOptions = {
      from: 'UKu Financial <noreply@uku.id>',
      to: email,
      subject: 'Reset Kata Sandi UKu',
      text: 'Halo, Anda meminta tautan untuk mereset kata sandi akun UKu Anda.',
    };

    await transporter.sendMail(mailOptions);

    res.status(200).json({
      message: 'Tautan reset kata sandi berhasil dikirim ke email Anda.',
    });
  } catch (error: any) {
    console.error('ERROR LUPA SANDI:', error);
    res.status(500).json({ message: 'Gagal mengirim email', error: error.message });
  }
};
