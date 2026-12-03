"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.register = register;
exports.login = login;
exports.verifyEmail = verifyEmail;
exports.getProfile = getProfile;
exports.updateProfile = updateProfile;
exports.getBudget = getBudget;
exports.saveBudget = saveBudget;
exports.listTransactions = listTransactions;
exports.createTransaction = createTransaction;
exports.listSavings = listSavings;
exports.createSaving = createSaving;
exports.addSavingDeposit = addSavingDeposit;
exports.getDashboard = getDashboard;
exports.requestPasswordReset = requestPasswordReset;
exports.resetPassword = resetPassword;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const node_crypto_1 = require("node:crypto");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const nodemailer_1 = __importDefault(require("nodemailer"));
const db_1 = __importDefault(require("../config/db"));
const jwtSecret = () => process.env.JWT_SECRET || 'uku_secret_key_2026';
function monthStart(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value))
        return null;
    const [year, month] = value.split('-').map(Number);
    if (month < 1 || month > 12)
        return null;
    return `${year}-${String(month).padStart(2, '0')}-01`;
}
function dateValue(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
        return null;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
        ? null
        : value;
}
function userResponse(user) {
    return {
        id: user.id,
        name: user.nama,
        username: user.nama,
        email: user.email,
        phoneNumber: user.whatsapp || '',
        role: user.role,
    };
}
async function register(req, res) {
    const nama = req.body.nama ?? req.body.name ?? req.body.username;
    const { email, password } = req.body;
    const whatsapp = req.body.whatsapp ?? req.body.phoneNumber ?? '';
    if (typeof nama !== 'string' || !nama.trim() || typeof email !== 'string' ||
        !email.trim() || typeof password !== 'string' || password.length < 8 ||
        typeof whatsapp !== 'string') {
        res.status(400).json({ message: 'Nama, email, password minimal 8 karakter, dan nomor telepon yang valid diperlukan.' });
        return;
    }
    const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
        res.status(503).json({ message: 'Verifikasi email belum dikonfigurasi di server.' });
        return;
    }
    try {
        const { rows: existing } = await db_1.default.query('SELECT id FROM users WHERE email = $1 LIMIT 1', [email.trim()]);
        if (existing.length) {
            res.status(409).json({ message: 'Email sudah terdaftar.' });
            return;
        }
        const { rows: recent } = await db_1.default.query(`SELECT email FROM mobile_pending_registrations
       WHERE email = $1 AND created_at > NOW() - INTERVAL '60 seconds'`, [email.trim()]);
        if (recent.length > 0) {
            res.status(429).json({ message: 'Kode verifikasi baru saja dikirim. Periksa email Anda.' });
            return;
        }
        const code = String((0, node_crypto_1.randomInt)(100000, 1000000));
        const codeHash = (0, node_crypto_1.createHash)('sha256').update(code).digest('hex');
        const passwordHash = await bcryptjs_1.default.hash(password, 10);
        await db_1.default.query(`INSERT INTO mobile_pending_registrations
       (email, nama, whatsapp, password_hash, code_hash, expires_at, attempts)
       VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '10 minutes', 0)
       ON CONFLICT (email) DO UPDATE SET
         nama = EXCLUDED.nama,
         whatsapp = EXCLUDED.whatsapp,
         password_hash = EXCLUDED.password_hash,
         code_hash = EXCLUDED.code_hash,
         expires_at = EXCLUDED.expires_at,
         attempts = 0,
         created_at = CURRENT_TIMESTAMP`, [email.trim(), nama.trim(), whatsapp.trim(), passwordHash, codeHash]);
        const smtpPort = Number(process.env.SMTP_PORT) || 587;
        const transporter = nodemailer_1.default.createTransport({
            host: SMTP_HOST,
            port: smtpPort,
            secure: process.env.SMTP_SECURE === 'true' || smtpPort === 465,
            auth: { user: SMTP_USER, pass: SMTP_PASS },
        });
        try {
            await transporter.sendMail({
                from: process.env.SMTP_FROM || SMTP_USER,
                to: email.trim(),
                subject: 'Verifikasi Email UKu',
                text: `Kode verifikasi email Anda: ${code}. Kode berlaku selama 10 menit.`,
            });
        }
        catch (error) {
            await db_1.default.query('DELETE FROM mobile_pending_registrations WHERE email = $1', [email.trim()]);
            throw error;
        }
        res.status(202).json({
            message: 'Kode verifikasi dikirim. Periksa email Anda, lalu kembali ke Login untuk verifikasi.',
            email: email.trim(),
        });
    }
    catch {
        res.status(500).json({ message: 'Registrasi gagal diproses.' });
    }
}
async function login(req, res) {
    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string') {
        res.status(400).json({ message: 'Email dan password wajib diisi.' });
        return;
    }
    try {
        const { rows } = await db_1.default.query('SELECT id, nama, email, whatsapp, password, role FROM users WHERE email = $1 LIMIT 1', [email.trim()]);
        const user = rows[0];
        if (!user) {
            const { rows: pending } = await db_1.default.query('SELECT password_hash FROM mobile_pending_registrations WHERE email = $1 LIMIT 1', [email.trim()]);
            if (pending[0] && await bcryptjs_1.default.compare(password, pending[0].password_hash)) {
                res.status(403).json({
                    code: 'EMAIL_NOT_VERIFIED',
                    message: 'Email belum diverifikasi. Masukkan kode yang dikirim ke email Anda.',
                });
                return;
            }
            res.status(401).json({ message: 'Email atau password salah.' });
            return;
        }
        if (!(await bcryptjs_1.default.compare(password, user.password))) {
            res.status(401).json({ message: 'Email atau password salah.' });
            return;
        }
        const token = jsonwebtoken_1.default.sign({ id: user.id, email: user.email, role: user.role }, jwtSecret(), { expiresIn: '1d' });
        res.json({ message: 'Login berhasil.', token, user: userResponse(user) });
    }
    catch {
        res.status(500).json({ message: 'Login gagal diproses.' });
    }
}
async function verifyEmail(req, res) {
    const { email, code } = req.body;
    if (typeof email !== 'string' || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
        res.status(400).json({ message: 'Email dan kode verifikasi 6 digit diperlukan.' });
        return;
    }
    const connection = await db_1.default.connect();
    let transactionStarted = false;
    try {
        await connection.query('BEGIN');
        transactionStarted = true;
        const { rows } = await connection.query(`SELECT email, nama, whatsapp, password_hash, code_hash, expires_at, attempts
       FROM mobile_pending_registrations WHERE email = $1 FOR UPDATE`, [email.trim()]);
        const pending = rows[0];
        if (!pending || new Date(pending.expires_at).getTime() <= Date.now() ||
            Number(pending.attempts) >= 5) {
            await connection.query('ROLLBACK');
            transactionStarted = false;
            res.status(400).json({ message: 'Kode verifikasi tidak valid atau kedaluwarsa.' });
            return;
        }
        const receivedHash = (0, node_crypto_1.createHash)('sha256').update(code).digest();
        const savedHash = Buffer.from(pending.code_hash, 'hex');
        if (receivedHash.length !== savedHash.length || !(0, node_crypto_1.timingSafeEqual)(receivedHash, savedHash)) {
            await connection.query('UPDATE mobile_pending_registrations SET attempts = attempts + 1 WHERE email = $1', [email.trim()]);
            await connection.query('COMMIT');
            transactionStarted = false;
            res.status(400).json({ message: 'Kode verifikasi tidak valid atau kedaluwarsa.' });
            return;
        }
        const { rows: insertedRows } = await connection.query('INSERT INTO users (nama, email, whatsapp, password, role) VALUES ($1, $2, $3, $4, $5) RETURNING id', [pending.nama, pending.email, pending.whatsapp, pending.password_hash, 'User']);
        await connection.query('DELETE FROM mobile_pending_registrations WHERE email = $1', [email.trim()]);
        await connection.query('COMMIT');
        transactionStarted = false;
        res.json({
            message: 'Email berhasil diverifikasi. Silakan login.',
            user: { id: insertedRows[0].id, name: pending.nama, email: pending.email },
        });
    }
    catch (error) {
        if (transactionStarted)
            await connection.query('ROLLBACK');
        const errCode = error.code;
        if (errCode === '23505' || errCode === 'ER_DUP_ENTRY') {
            res.status(409).json({ message: 'Email sudah terdaftar.' });
            return;
        }
        res.status(500).json({ message: 'Verifikasi email gagal diproses.' });
    }
    finally {
        connection.release();
    }
}
async function getProfile(req, res) {
    try {
        const { rows } = await db_1.default.query('SELECT id, nama, email, whatsapp, role FROM users WHERE id = $1 LIMIT 1', [req.userId]);
        if (!rows[0]) {
            res.status(404).json({ message: 'Profil tidak ditemukan.' });
            return;
        }
        res.json({ user: userResponse(rows[0]) });
    }
    catch {
        res.status(500).json({ message: 'Profil gagal dimuat.' });
    }
}
async function updateProfile(req, res) {
    const nama = req.body.name ?? req.body.nama ?? req.body.username;
    const email = req.body.email;
    const whatsapp = req.body.phoneNumber ?? req.body.whatsapp ?? '';
    const password = req.body.password;
    if (typeof nama !== 'string' || !nama.trim() || typeof email !== 'string' ||
        !email.trim() || typeof whatsapp !== 'string' ||
        (password !== undefined && (typeof password !== 'string' || password.length < 8))) {
        res.status(400).json({ message: 'Nama, email, dan nomor telepon tidak valid.' });
        return;
    }
    try {
        if (typeof password === 'string' && password.length > 0) {
            const passwordHash = await bcryptjs_1.default.hash(password, 10);
            await db_1.default.query('UPDATE users SET nama = $1, email = $2, whatsapp = $3, password = $4, updated_at = CURRENT_TIMESTAMP WHERE id = $5', [nama.trim(), email.trim(), whatsapp.trim(), passwordHash, req.userId]);
        }
        else {
            await db_1.default.query('UPDATE users SET nama = $1, email = $2, whatsapp = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4', [nama.trim(), email.trim(), whatsapp.trim(), req.userId]);
        }
        res.json({ message: 'Profil berhasil diperbarui.' });
    }
    catch {
        res.status(500).json({ message: 'Profil gagal diperbarui.' });
    }
}
async function getBudget(req, res) {
    const month = monthStart(req.query.month) ?? monthStart(new Date().toISOString().slice(0, 7));
    try {
        const { rows } = await db_1.default.query('SELECT amount FROM mobile_budgets WHERE user_id = $1 AND month_start = $2 LIMIT 1', [req.userId, month]);
        res.json({ month: month.slice(0, 7), amount: rows[0] ? Number(rows[0].amount) : 0 });
    }
    catch {
        res.status(500).json({ message: 'Budget gagal dimuat.' });
    }
}
async function saveBudget(req, res) {
    const month = monthStart(req.body.month);
    const amount = Number(req.body.amount);
    if (!month || !Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ message: 'Bulan dan nominal budget harus valid.' });
        return;
    }
    try {
        await db_1.default.query(`INSERT INTO mobile_budgets (user_id, month_start, amount) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, month_start) DO UPDATE SET
         amount = EXCLUDED.amount,
         updated_at = CURRENT_TIMESTAMP`, [req.userId, month, amount]);
        res.json({ message: 'Budget berhasil disimpan.', month: month.slice(0, 7), amount });
    }
    catch {
        res.status(500).json({ message: 'Budget gagal disimpan.' });
    }
}
async function listTransactions(req, res) {
    const month = req.query.month ? monthStart(req.query.month) : null;
    if (req.query.month && !month) {
        res.status(400).json({ message: 'Format bulan harus YYYY-MM.' });
        return;
    }
    const filters = ['user_id = $1'];
    const values = [req.userId];
    if (month) {
        values.push(month);
        const idx = values.length;
        filters.push(`transaction_date >= $${idx}`, `transaction_date < ($${idx}::date + INTERVAL '1 month')`);
    }
    if (typeof req.query.type === 'string') {
        values.push(req.query.type);
        filters.push(`transaction_type = $${values.length}`);
    }
    if (typeof req.query.category === 'string') {
        values.push(req.query.category);
        filters.push(`category = $${values.length}`);
    }
    try {
        const { rows } = await db_1.default.query(`SELECT id, saving_id, transaction_type, category, amount, transaction_date,
              location, purpose, method FROM mobile_transactions
       WHERE ${filters.join(' AND ')} ORDER BY transaction_date DESC, id DESC`, values);
        res.json({ transactions: rows.map((row) => ({
                id: row.id,
                savingId: row.saving_id,
                type: row.transaction_type,
                category: row.category,
                title: row.category,
                amount: Number(row.amount),
                date: row.transaction_date instanceof Date
                    ? row.transaction_date.toISOString().slice(0, 10)
                    : String(row.transaction_date).slice(0, 10),
                location: row.location,
                purpose: row.purpose,
                method: row.method,
            })) });
    }
    catch {
        res.status(500).json({ message: 'Transaksi gagal dimuat.' });
    }
}
async function createTransaction(req, res) {
    const { category, location = '', purpose = '', method = '' } = req.body;
    const type = req.body.type ?? 'expense';
    const amount = Number(req.body.amount);
    const date = dateValue(req.body.date);
    if (!['expense', 'income'].includes(type) || typeof category !== 'string' ||
        !category.trim() || !Number.isFinite(amount) || amount <= 0 || !date ||
        typeof location !== 'string' || typeof purpose !== 'string' || typeof method !== 'string') {
        res.status(400).json({ message: 'Data transaksi tidak valid.' });
        return;
    }
    try {
        const { rows } = await db_1.default.query(`INSERT INTO mobile_transactions
       (user_id, transaction_type, category, amount, transaction_date, location, purpose, method)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, [req.userId, type, category.trim(), amount, date, location.trim(), purpose.trim(), method.trim()]);
        res.status(201).json({ message: 'Transaksi berhasil dicatat.', id: rows[0].id });
    }
    catch {
        res.status(500).json({ message: 'Transaksi gagal disimpan.' });
    }
}
async function listSavings(req, res) {
    try {
        const { rows } = await db_1.default.query(`SELECT id, name, target_amount, current_amount, note, category
       FROM mobile_savings WHERE user_id = $1 ORDER BY created_at DESC, id DESC`, [req.userId]);
        res.json({ savings: rows.map((row) => ({
                id: row.id,
                name: row.name,
                target: Number(row.target_amount),
                current: Number(row.current_amount),
                note: row.note,
                category: row.category,
            })) });
    }
    catch {
        res.status(500).json({ message: 'Target tabungan gagal dimuat.' });
    }
}
async function createSaving(req, res) {
    const { name, note = '', category } = req.body;
    const target = Number(req.body.target);
    if (typeof name !== 'string' || !name.trim() || typeof category !== 'string' ||
        !category.trim() || typeof note !== 'string' || !Number.isFinite(target) || target <= 0) {
        res.status(400).json({ message: 'Data target tabungan tidak valid.' });
        return;
    }
    try {
        const { rows } = await db_1.default.query(`INSERT INTO mobile_savings (user_id, name, target_amount, note, category)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`, [req.userId, name.trim(), target, note.trim(), category.trim()]);
        res.status(201).json({ message: 'Target tabungan berhasil dibuat.', id: rows[0].id });
    }
    catch {
        res.status(500).json({ message: 'Target tabungan gagal dibuat.' });
    }
}
async function addSavingDeposit(req, res) {
    const savingId = Number(req.params.id);
    const amount = Number(req.body.amount);
    const date = dateValue(req.body.date) ?? new Date().toISOString().slice(0, 10);
    if (!Number.isSafeInteger(savingId) || savingId <= 0 || !Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ message: 'Nominal setoran tidak valid.' });
        return;
    }
    const connection = await db_1.default.connect();
    try {
        await connection.query('BEGIN');
        const { rows } = await connection.query('SELECT name, category FROM mobile_savings WHERE id = $1 AND user_id = $2 FOR UPDATE', [savingId, req.userId]);
        if (!rows[0]) {
            await connection.query('ROLLBACK');
            res.status(404).json({ message: 'Target tabungan tidak ditemukan.' });
            return;
        }
        await connection.query('UPDATE mobile_savings SET current_amount = current_amount + $1 WHERE id = $2 AND user_id = $3', [amount, savingId, req.userId]);
        await connection.query(`INSERT INTO mobile_transactions
       (user_id, saving_id, transaction_type, category, amount, transaction_date, purpose, method)
       VALUES ($1, $2, 'saving', $3, $4, $5, $6, '')`, [req.userId, savingId, rows[0].category, amount, date, `Setoran tabungan · ${rows[0].name}`]);
        await connection.query('COMMIT');
        res.status(201).json({ message: 'Setoran berhasil ditambahkan.' });
    }
    catch {
        await connection.query('ROLLBACK');
        res.status(500).json({ message: 'Setoran gagal disimpan.' });
    }
    finally {
        connection.release();
    }
}
async function getDashboard(req, res) {
    const month = monthStart(req.query.month) ?? monthStart(new Date().toISOString().slice(0, 7));
    try {
        const [budgetRes, totalRes, categoryRes, dailyRes] = await Promise.all([
            db_1.default.query('SELECT amount FROM mobile_budgets WHERE user_id = $1 AND month_start = $2 LIMIT 1', [req.userId, month]),
            db_1.default.query(`SELECT transaction_type, SUM(amount) AS total FROM mobile_transactions
         WHERE user_id = $1 AND transaction_date >= $2 AND transaction_date < ($2::date + INTERVAL '1 month')
         GROUP BY transaction_type`, [req.userId, month]),
            db_1.default.query(`SELECT category, SUM(amount) AS total FROM mobile_transactions
         WHERE user_id = $1 AND transaction_type = 'expense' AND transaction_date >= $2
         AND transaction_date < ($2::date + INTERVAL '1 month') GROUP BY category`, [req.userId, month]),
            db_1.default.query(`SELECT EXTRACT(DAY FROM transaction_date)::int AS day, SUM(amount) AS total FROM mobile_transactions
         WHERE user_id = $1 AND transaction_type = 'expense' AND transaction_date >= $2
         AND transaction_date < ($2::date + INTERVAL '1 month') GROUP BY EXTRACT(DAY FROM transaction_date)::int`, [req.userId, month]),
        ]);
        const budgetRows = budgetRes.rows;
        const totalRows = totalRes.rows;
        const categoryRows = categoryRes.rows;
        const dailyRows = dailyRes.rows;
        const sum = (type) => Number(totalRows.find((row) => row.transaction_type === type)?.total ?? 0);
        const budget = Number(budgetRows[0]?.amount ?? 0);
        const expense = sum('expense');
        res.json({
            month: month.slice(0, 7),
            budget,
            expense,
            income: sum('income') + sum('saving'),
            remainingBudget: budget - expense,
            categoryTotals: Object.fromEntries(categoryRows.map((row) => [row.category, Number(row.total)])),
            dailyTotals: Object.fromEntries(dailyRows.map((row) => [String(row.day), Number(row.total)])),
        });
    }
    catch {
        res.status(500).json({ message: 'Ringkasan keuangan gagal dimuat.' });
    }
}
async function requestPasswordReset(req, res) {
    const email = req.body.email;
    if (typeof email !== 'string' || !email.includes('@')) {
        res.status(400).json({ message: 'Masukkan alamat email yang valid.' });
        return;
    }
    const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
        res.status(503).json({ message: 'Layanan email belum dikonfigurasi.' });
        return;
    }
    try {
        const { rows: users } = await db_1.default.query('SELECT id, email FROM users WHERE email = $1 LIMIT 1', [email.trim()]);
        if (users.length === 0) {
            res.json({ message: 'Jika email terdaftar, kode reset akan dikirim.' });
            return;
        }
        const user = users[0];
        const { rows: recentRequests } = await db_1.default.query(`SELECT user_id FROM mobile_password_resets
       WHERE user_id = $1 AND created_at > NOW() - INTERVAL '60 seconds'`, [user.id]);
        if (recentRequests.length > 0) {
            res.json({ message: 'Jika email terdaftar, kode reset akan dikirim.' });
            return;
        }
        const code = String((0, node_crypto_1.randomInt)(100000, 1000000));
        const codeHash = (0, node_crypto_1.createHash)('sha256').update(code).digest('hex');
        await db_1.default.query(`INSERT INTO mobile_password_resets (user_id, code_hash, expires_at, attempts)
       VALUES ($1, $2, NOW() + INTERVAL '10 minutes', 0)
       ON CONFLICT (user_id) DO UPDATE SET
         code_hash = EXCLUDED.code_hash,
         expires_at = EXCLUDED.expires_at,
         attempts = 0,
         created_at = CURRENT_TIMESTAMP`, [user.id, codeHash]);
        const port = Number(process.env.SMTP_PORT) || 587;
        const transporter = nodemailer_1.default.createTransport({
            host: SMTP_HOST,
            port,
            secure: process.env.SMTP_SECURE === 'true' || port === 465,
            auth: { user: SMTP_USER, pass: SMTP_PASS },
        });
        try {
            await transporter.sendMail({
                from: process.env.SMTP_FROM || SMTP_USER,
                to: user.email,
                subject: 'Kode Reset Password UKu',
                text: `Kode reset password Anda: ${code}. Kode berlaku selama 10 menit. Jika Anda tidak meminta reset, abaikan email ini.`,
            });
        }
        catch (error) {
            await db_1.default.query('DELETE FROM mobile_password_resets WHERE user_id = $1', [user.id]);
            throw error;
        }
        res.json({ message: 'Jika email terdaftar, kode reset akan dikirim.' });
    }
    catch {
        res.status(502).json({ message: 'Kode reset gagal dikirim. Periksa konfigurasi email server.' });
    }
}
async function resetPassword(req, res) {
    const { email, code, newPassword } = req.body;
    if (typeof email !== 'string' || typeof code !== 'string' ||
        !/^\d{6}$/.test(code) || typeof newPassword !== 'string' ||
        newPassword.length < 8) {
        res.status(400).json({ message: 'Email, kode 6 digit, dan password minimal 8 karakter diperlukan.' });
        return;
    }
    const connection = await db_1.default.connect();
    let transactionStarted = false;
    try {
        await connection.query('BEGIN');
        transactionStarted = true;
        const { rows } = await connection.query(`SELECT r.user_id, r.code_hash, r.expires_at, r.attempts
       FROM mobile_password_resets r JOIN users u ON u.id = r.user_id
       WHERE u.email = $1 FOR UPDATE`, [email.trim()]);
        const reset = rows[0];
        if (!reset || new Date(reset.expires_at).getTime() <= Date.now() ||
            Number(reset.attempts) >= 5) {
            await connection.query('ROLLBACK');
            transactionStarted = false;
            res.status(400).json({ message: 'Kode reset tidak valid atau kedaluwarsa.' });
            return;
        }
        const receivedHash = (0, node_crypto_1.createHash)('sha256').update(code).digest();
        const savedHash = Buffer.from(reset.code_hash, 'hex');
        if (receivedHash.length !== savedHash.length ||
            !(0, node_crypto_1.timingSafeEqual)(receivedHash, savedHash)) {
            await connection.query('UPDATE mobile_password_resets SET attempts = attempts + 1 WHERE user_id = $1', [reset.user_id]);
            await connection.query('COMMIT');
            transactionStarted = false;
            res.status(400).json({ message: 'Kode reset tidak valid atau kedaluwarsa.' });
            return;
        }
        const passwordHash = await bcryptjs_1.default.hash(newPassword, 10);
        await connection.query('UPDATE users SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [
            passwordHash,
            reset.user_id,
        ]);
        await connection.query('DELETE FROM mobile_password_resets WHERE user_id = $1', [
            reset.user_id,
        ]);
        await connection.query('COMMIT');
        transactionStarted = false;
        res.json({ message: 'Password berhasil diperbarui. Silakan login kembali.' });
    }
    catch {
        if (transactionStarted)
            await connection.query('ROLLBACK');
        res.status(500).json({ message: 'Password gagal diperbarui.' });
    }
    finally {
        connection.release();
    }
}
