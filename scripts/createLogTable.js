require('dotenv').config();
const { Pool } = require('pg');

const url = process.env.DATABASE_URL;
const pool = new Pool({
  connectionString: url,
  ssl: url && !url.includes('localhost') ? { rejectUnauthorized: false } : undefined,
});

pool
  .query(`
    CREATE TABLE IF NOT EXISTS mobile_feature_logs (
      id SERIAL PRIMARY KEY,
      user_id TEXT,
      feature VARCHAR(30) NOT NULL,
      action VARCHAR(30),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `)
  .then(() => {
    console.log('Tabel mobile_feature_logs berhasil dibuat');
    process.exit(0);
  })
  .catch((e) => {
    console.error('Gagal:', e.message);
    process.exit(1);
  });