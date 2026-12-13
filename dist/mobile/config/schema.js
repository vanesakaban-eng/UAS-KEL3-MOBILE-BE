"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initializeSchema = initializeSchema;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const db_1 = __importDefault(require("./db"));
async function initializeSchema() {
    // 1. KATEGORI PENGGUNA DAN PERAN: Tabel users
    await db_1.default.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      nama VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      whatsapp VARCHAR(50) NOT NULL DEFAULT '',
      password VARCHAR(255) NOT NULL,
      jabatan VARCHAR(100) NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'admin' CHECK (LOWER(role) IN ('admin', 'user')),
      status VARCHAR(20) NOT NULL DEFAULT 'Aktif',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
    await db_1.default.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS jabatan VARCHAR(100) NULL`);
    await db_1.default.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Aktif'`);
    // Samakan default role pada database yang sudah terlanjur dibuat dengan
    // default di skema: akun baru lewat website menjadi admin.
    await db_1.default.query(`ALTER TABLE users ALTER COLUMN role SET DEFAULT 'admin'`);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_users_role ON users (role)`);
    // Tabel sesi perangkat pengguna (Web Admin Settings)
    await db_1.default.query(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      device VARCHAR(255) NOT NULL DEFAULT 'Perangkat Aktif',
      os VARCHAR(100) NOT NULL DEFAULT 'Perangkat Aktif',
      user_agent TEXT NOT NULL,
      last_active TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_user_sessions_user ON user_sessions (user_id)`);
    // Tabel verifikasi pendaftaran & reset password
    await db_1.default.query(`
    CREATE TABLE IF NOT EXISTS mobile_pending_registrations (
      email VARCHAR(255) NOT NULL PRIMARY KEY,
      nama VARCHAR(255) NOT NULL,
      whatsapp VARCHAR(50) NOT NULL DEFAULT '',
      password_hash VARCHAR(255) NOT NULL,
      code_hash CHAR(64) NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      attempts SMALLINT NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
    await db_1.default.query(`
    CREATE TABLE IF NOT EXISTS mobile_password_resets (
      user_id BIGINT NOT NULL PRIMARY KEY,
      code_hash CHAR(64) NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      attempts SMALLINT NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
    // 2. KATEGORI DATA MASTER: Tabel master_categories & categories
    await db_1.default.query(`
    CREATE TABLE IF NOT EXISTS master_categories (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL UNIQUE,
      type VARCHAR(20) NOT NULL DEFAULT 'expense' CHECK (type IN ('expense', 'income')),
      icon VARCHAR(100) NOT NULL DEFAULT 'category',
      color VARCHAR(50) NOT NULL DEFAULT '#3b82f6',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_master_cat_type ON master_categories (type)`);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_master_cat_active ON master_categories (is_active)`);
    await db_1.default.query(`
    CREATE TABLE IF NOT EXISTS categories (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      type VARCHAR(20) NOT NULL DEFAULT 'expense',
      icon VARCHAR(100) NOT NULL DEFAULT 'utensils',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
    // 3. KATEGORI TRANSAKSI / AKTIVITAS FINANSIAL
    await db_1.default.query(`
    CREATE TABLE IF NOT EXISTS mobile_budgets (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      month_start DATE NOT NULL,
      amount NUMERIC(15, 2) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (user_id, month_start)
    )
  `);
    await db_1.default.query(`ALTER TABLE mobile_budgets ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_mobile_budget_user ON mobile_budgets (user_id)`);
    await db_1.default.query(`
    CREATE TABLE IF NOT EXISTS mobile_savings (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      name VARCHAR(150) NOT NULL,
      target_amount NUMERIC(15, 2) NOT NULL,
      current_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      category VARCHAR(100) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_mobile_savings_user ON mobile_savings (user_id)`);
    await db_1.default.query(`
    CREATE TABLE IF NOT EXISTS mobile_transactions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      category_id BIGINT NULL,
      saving_id BIGINT NULL,
      transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('expense', 'income', 'saving')),
      category VARCHAR(100) NOT NULL,
      amount NUMERIC(15, 2) NOT NULL,
      transaction_date DATE NOT NULL,
      location VARCHAR(255) NOT NULL DEFAULT '',
      purpose TEXT NOT NULL DEFAULT '',
      method VARCHAR(50) NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_mobile_transactions_user_date ON mobile_transactions (user_id, transaction_date)`);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_mobile_transactions_saving ON mobile_transactions (saving_id)`);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_mobile_transactions_type ON mobile_transactions (transaction_type)`);
    // 4. KATEGORI HASIL AI (dengan status verifikasi manual oleh Web Admin)
    await db_1.default.query(`
    CREATE TABLE IF NOT EXISTS ai_results (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      prompt_type VARCHAR(50) NOT NULL DEFAULT 'financial_insight',
      raw_input TEXT NOT NULL,
      sanitized_input TEXT NOT NULL,
      ai_output_json JSONB NOT NULL,
      verification_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'approved', 'rejected')),
      verified_by BIGINT NULL,
      verification_note TEXT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      verified_at TIMESTAMP NULL
    )
  `);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_ai_user ON ai_results (user_id)`);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_ai_status ON ai_results (verification_status)`);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_ai_created ON ai_results (created_at)`);
    // 5. KATEGORI LOG AUDIT (Audit Trail aktivitas pengguna & admin)
    await db_1.default.query(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NULL,
      action VARCHAR(100) NOT NULL,
      resource VARCHAR(100) NOT NULL,
      resource_id VARCHAR(100) NULL,
      details TEXT NULL,
      ip_address VARCHAR(50) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_audit_user ON audit_logs (user_id)`);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_audit_action ON audit_logs (action)`);
    await db_1.default.query(`CREATE INDEX IF NOT EXISTS ix_audit_resource ON audit_logs (resource)`);
    // SEED DATA MASTER KATEGORI DEFAULT JIKA KOSONG
    await seedDefaultMasterCategories();
    // SEED PENGGUNA DEFAULT (ADMIN & USER) JIKA KOSONG
    await seedDefaultUsers();
}
async function seedDefaultMasterCategories() {
    const { rows } = await db_1.default.query('SELECT COUNT(*) AS cnt FROM master_categories');
    if (Number(rows[0]?.cnt ?? 0) > 0)
        return;
    const defaultCategories = [
        { name: 'Makanan & Minuman', type: 'expense', icon: 'fastfood', color: '#f59e0b' },
        { name: 'Transportasi', type: 'expense', icon: 'directions_car', color: '#3b82f6' },
        { name: 'Belanja & Kebutuhan', type: 'expense', icon: 'shopping_bag', color: '#10b981' },
        { name: 'Tagihan & Utilitas', type: 'expense', icon: 'receipt_long', color: '#ef4444' },
        { name: 'Hiburan & Liburan', type: 'expense', icon: 'movie', color: '#8b5cf6' },
        { name: 'Kesehatan & Medis', type: 'expense', icon: 'medical_services', color: '#ec4899' },
        { name: 'Pendidikan', type: 'expense', icon: 'school', color: '#06b6d4' },
        { name: 'Gaji Pokok', type: 'income', icon: 'account_balance_wallet', color: '#10b981' },
        { name: 'Bonus & Hadiah', type: 'income', icon: 'card_giftcard', color: '#3b82f6' },
        { name: 'Investasi & Bunga', type: 'income', icon: 'trending_up', color: '#8b5cf6' },
    ];
    for (const cat of defaultCategories) {
        await db_1.default.query('INSERT INTO master_categories (name, type, icon, color) VALUES ($1, $2, $3, $4) ON CONFLICT (name) DO NOTHING', [cat.name, cat.type, cat.icon, cat.color]);
    }
}
async function seedDefaultUsers() {
    // Seed default admin jika belum ada
    const { rows: adminRows } = await db_1.default.query('SELECT id FROM users WHERE email = $1', ['admin@uku.id']);
    if (adminRows.length === 0) {
        const adminPassHash = await bcryptjs_1.default.hash('Admin123!', 10);
        await db_1.default.query(`INSERT INTO users (nama, email, whatsapp, password, role)
       VALUES ($1, $2, $3, $4, $5)`, ['Administrator UKu', 'admin@uku.id', '081234567890', adminPassHash, 'admin']);
    }
    // Seed default regular user jika belum ada
    const { rows: userRows } = await db_1.default.query('SELECT id FROM users WHERE email = $1', ['user@uku.id']);
    if (userRows.length === 0) {
        const userPassHash = await bcryptjs_1.default.hash('User123!', 10);
        await db_1.default.query(`INSERT INTO users (nama, email, whatsapp, password, role)
       VALUES ($1, $2, $3, $4, $5)`, ['Pengguna Demo', 'user@uku.id', '089876543210', userPassHash, 'user']);
    }
}
