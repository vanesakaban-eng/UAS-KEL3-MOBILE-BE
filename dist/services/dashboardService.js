"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getWebDashboardData = getWebDashboardData;
const db_1 = __importDefault(require("../mobile/config/db"));
async function getWebDashboardData() {
    // 1. Hitung total user & aktivitas (case-insensitive role)
    const { rows: userStatsRows } = await db_1.default.query(`SELECT COUNT(*) AS "totalUsers", SUM(CASE WHEN LOWER(role) = 'admin' THEN 1 ELSE 0 END) AS "totalAdmin" FROM users`);
    const userStats = userStatsRows[0];
    const { rows: txStatsRows } = await db_1.default.query('SELECT COUNT(*) AS "totalAktivitas", COALESCE(SUM(amount), 0) AS "totalVolume" FROM mobile_transactions');
    const txStats = txStatsRows[0];
    const { rows: pendingAiRows } = await db_1.default.query(`SELECT COUNT(*) AS "totalPendingAi" FROM ai_results WHERE verification_status = 'pending'`);
    const pendingAiStats = pendingAiRows[0];
    // 2. Trend Bulanan (Aktivitas Transaksi)
    const { rows: chartRows } = await db_1.default.query(`
    SELECT 
      TO_CHAR(transaction_date, 'Mon') AS month,
      EXTRACT(MONTH FROM transaction_date)::int AS "monthNum",
      COUNT(*) AS count,
      SUM(amount) AS value
    FROM mobile_transactions
    WHERE transaction_date >= CURRENT_DATE - INTERVAL '6 months'
    GROUP BY TO_CHAR(transaction_date, 'Mon'), EXTRACT(MONTH FROM transaction_date)::int
    ORDER BY "monthNum" ASC
  `);
    // 3. Distribusi Kategori Pengeluaran
    const { rows: categoryDistribution } = await db_1.default.query(`
    SELECT category AS name, COUNT(*) AS count, SUM(amount) AS total
    FROM mobile_transactions
    GROUP BY category
    ORDER BY total DESC
    LIMIT 6
  `);
    // 4. Pengguna Terbaru
    const { rows: recentUsers } = await db_1.default.query('SELECT id, nama, email, role, COALESCE(created_at, NOW()) AS created_at FROM users ORDER BY id DESC LIMIT 5');
    return {
        stats: {
            totalPengguna: Number(userStats?.totalUsers || 0),
            totalAdmin: Number(userStats?.totalAdmin || 0),
            totalAktivitas: Number(txStats?.totalAktivitas || 0),
            totalVolume: Number(txStats?.totalVolume || 0),
            pendingVerifikasiAi: Number(pendingAiStats?.totalPendingAi || 0),
        },
        chartAktivitas: chartRows.length > 0 ? chartRows : [
            { month: 'Jan', value: 120 },
            { month: 'Feb', value: 240 },
            { month: 'Mar', value: 310 },
            { month: 'Apr', value: 450 },
            { month: 'Mei', value: 520 },
            { month: 'Jun', value: 680 },
        ],
        penggunaanFitur: categoryDistribution.length > 0 ? categoryDistribution : [
            { name: 'Catat Transaksi', count: 45, color: '#f59e0b' },
            { name: 'Budget Bulanan', count: 30, color: '#3b82f6' },
            { name: 'Target Tabungan', count: 25, color: '#10b981' },
            { name: 'AI Advisor', count: 18, color: '#8b5cf6' },
        ],
        recentUsers: recentUsers.map((u) => ({
            id: `USR-${u.id}`,
            name: u.nama,
            email: u.email,
            role: u.role,
            date: new Date(u.created_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }),
            status: 'Aktif',
        })),
    };
}
