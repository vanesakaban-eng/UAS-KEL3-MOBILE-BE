import path from 'node:path';
import dotenv from 'dotenv';
import { Pool, types } from 'pg';

dotenv.config({
  path: process.env.ENV_FILE || path.resolve(__dirname, '../../../.env'),
});

// Parse BIGINT / INT8 (COUNT(*), BIGSERIAL ids) as JS number
types.setTypeParser(20, (val: string) => parseInt(val, 10));
// Keep DATE columns as YYYY-MM-DD strings to avoid local timezone shifts
types.setTypeParser(1082, (val: string) => val);

const connectionString = process.env.DATABASE_URL;

const db = new Pool({
  connectionString,
  ssl:
    connectionString?.includes('sslmode=require') || process.env.DB_SSL === 'true'
      ? { rejectUnauthorized: false }
      : undefined,
  max: 10,
});

export default db;
