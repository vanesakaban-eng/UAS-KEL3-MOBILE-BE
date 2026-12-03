"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_path_1 = __importDefault(require("node:path"));
const dotenv_1 = __importDefault(require("dotenv"));
const pg_1 = require("pg");
dotenv_1.default.config({
    path: process.env.ENV_FILE || node_path_1.default.resolve(__dirname, '../../../.env'),
});
// Parse BIGINT / INT8 (COUNT(*), BIGSERIAL ids) as JS number
pg_1.types.setTypeParser(20, (val) => parseInt(val, 10));
// Keep DATE columns as YYYY-MM-DD strings to avoid local timezone shifts
pg_1.types.setTypeParser(1082, (val) => val);
const connectionString = process.env.DATABASE_URL;
const db = new pg_1.Pool({
    connectionString,
    ssl: connectionString?.includes('sslmode=require') || process.env.DB_SSL === 'true'
        ? { rejectUnauthorized: false }
        : undefined,
    max: 10,
});
exports.default = db;
