"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const db_1 = __importDefault(require("../../mobile/config/db"));
const authMiddleware_1 = require("../middlewares/authMiddleware");
const router = (0, express_1.Router)();
router.use(authMiddleware_1.verifyToken);
const safeCountByMonth = async (table, monthParam, hasMonthFilter) => {
    if (!hasMonthFilter) {
        const { rows: [row] } = await db_1.default.query(`SELECT COUNT(*) AS total FROM ${table}`);
        return Number(row?.total || 0);
    }
    for (const col of ['created_at', '"createdAt"']) {
        try {
            const { rows: [row] } = await db_1.default.query(`SELECT COUNT(*) AS total FROM ${table} WHERE TO_CHAR(${col}, 'YYYY-MM') = $1`, [monthParam]);
            return Number(row?.total || 0);
        }
        catch {
            // Coba nama kolom berikutnya
        }
    }
    const { rows: [row] } = await db_1.default.query(`SELECT COUNT(*) AS total FROM ${table}`);
    return Number(row?.total || 0);
};
// Endpoint final: GET /api/dashboard/web?month=YYYY-MM
router.get('/', async (req, res) => {
    try {
        const monthParam = String(req.query.month || '').trim();
        const hasMonthFilter = /^\d{4}-\d{2}$/.test(monthParam);
        const { rows: userCols } = await db_1.default.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users'`);
        const colSet = new Set((userCols || []).map((c) => String(c.column_name)));
        const userDateCol = colSet.has('created_at')
            ? 'created_at'
            : colSet.has('createdAt')
                ? '"createdAt"'
                : null;
        const hasRoleCol = colSet.has('role');
        const roleClause = hasRoleCol ? `WHERE LOWER(role) = 'user'` : `WHERE 1=1`;
        // 1. Statistik pengguna
        let totalPengguna = 0;
        let penggunaAktif = 0;
        let penggunaBaru = 0;
        if (userDateCol) {
            const newExpr = hasMonthFilter
                ? `SUM(CASE WHEN ${userDateCol} IS NOT NULL AND TO_CHAR(${userDateCol}, 'YYYY-MM') = $1 THEN 1 ELSE 0 END)`
                : `SUM(CASE WHEN ${userDateCol} IS NOT NULL AND ${userDateCol} >= NOW() - INTERVAL '7 days' THEN 1 ELSE 0 END)`;
            const { rows: userStatRows } = await db_1.default.query(`
        SELECT
          COUNT(*) AS "totalPengguna",
          COUNT(*) AS "penggunaAktif",
          ${newExpr} AS "penggunaBaru"
        FROM users
        ${roleClause}
        `, hasMonthFilter ? [monthParam] : []);
            const uStat = userStatRows?.[0] || {};
            totalPengguna = Number(uStat.totalPengguna || 0);
            penggunaAktif = Number(uStat.penggunaAktif || 0);
            penggunaBaru = Number(uStat.penggunaBaru || 0);
        }
        else {
            const { rows: userStatRows } = await db_1.default.query(`
        SELECT
          COUNT(*) AS "totalPengguna",
          COUNT(*) AS "penggunaAktif"
        FROM users
        ${roleClause}
        `);
            const uStat = userStatRows?.[0] || {};
            totalPengguna = Number(uStat.totalPengguna || 0);
            penggunaAktif = Number(uStat.penggunaAktif || 0);
            penggunaBaru = 0;
        }
        // 2. Hitung aktivitas dari tabel mobile_transactions, mobile_budgets, mobile_savings
        const txCount = await safeCountByMonth('mobile_transactions', monthParam, hasMonthFilter);
        const budgetCount = await safeCountByMonth('mobile_budgets', monthParam, hasMonthFilter);
        const savingCount = await safeCountByMonth('mobile_savings', monthParam, hasMonthFilter);
        const totalAktivitas = txCount + budgetCount + savingCount;
        // 3. Susun data penggunaan fitur
        const features = totalAktivitas > 0
            ? [
                {
                    name: 'Catat Transaksi',
                    val: `${Math.round((txCount / totalAktivitas) * 100)}%`,
                    color: 'bg-amber-500',
                },
                {
                    name: 'Anggaran Bulanan',
                    val: `${Math.round((budgetCount / totalAktivitas) * 100)}%`,
                    color: 'bg-blue-500',
                },
                {
                    name: 'Target Tabungan',
                    val: `${Math.round((savingCount / totalAktivitas) * 100)}%`,
                    color: 'bg-emerald-500',
                },
            ].filter((item) => item.val !== '0%')
            : [];
        // 4. Ambil pengguna terbaru (role user)
        const selectFields = `id, nama, email${userDateCol ? `, ${userDateCol} AS "createdAt"` : ''}`;
        const orderClause = userDateCol
            ? `ORDER BY ${userDateCol} DESC, id DESC`
            : `ORDER BY id DESC`;
        const { rows: recentUserRows } = await db_1.default.query(`
      SELECT ${selectFields}
      FROM users
      ${roleClause}
      ${orderClause}
      LIMIT 5
      `);
        const recentUsers = (recentUserRows || []).map((row) => ({
            id: row.id,
            name: row.nama,
            nama: row.nama,
            email: row.email,
            status: 'Aktif',
            registerDate: row.createdAt ?? '-',
            createdAt: row.createdAt ?? '-',
        }));
        return res.status(200).json({
            stats: {
                totalPengguna,
                penggunaAktif,
                penggunaBaru,
                totalAktivitas,
            },
            features,
            recentUsers,
        });
    }
    catch (error) {
        console.error('Error GET /api/dashboard/web:', error);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
});
// Endpoint export laporan: GET /api/dashboard/web/export?month=YYYY-MM
router.get('/export', async (req, res) => {
    try {
        const monthParam = String(req.query.month || '').trim();
        const hasMonthFilter = /^\d{4}-\d{2}$/.test(monthParam);
        const { rows: userCols } = await db_1.default.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users'`);
        const colSet = new Set((userCols || []).map((c) => String(c.column_name)));
        const userDateCol = colSet.has('created_at')
            ? 'created_at'
            : colSet.has('createdAt')
                ? '"createdAt"'
                : null;
        const hasRoleCol = colSet.has('role');
        const roleClause = hasRoleCol ? `WHERE LOWER(role) = 'user'` : `WHERE 1=1`;
        const userWhereMonth = hasMonthFilter && userDateCol
            ? ` AND TO_CHAR(${userDateCol}, 'YYYY-MM') = $1`
            : '';
        const monthParams = hasMonthFilter && userDateCol ? [monthParam] : [];
        const { rows: [userStat] } = await db_1.default.query(`
      SELECT
        COUNT(*) AS "totalPengguna",
        COUNT(*) AS "penggunaAktif",
        ${userDateCol
            ? `SUM(CASE WHEN ${userDateCol} IS NOT NULL AND ${userDateCol} >= NOW() - INTERVAL '7 days' THEN 1 ELSE 0 END)`
            : `0`} AS "penggunaBaru"
      FROM users
      ${roleClause} ${userWhereMonth}
      `, monthParams);
        const txCount = await safeCountByMonth('mobile_transactions', monthParam, hasMonthFilter);
        const budgetCount = await safeCountByMonth('mobile_budgets', monthParam, hasMonthFilter);
        const savingCount = await safeCountByMonth('mobile_savings', monthParam, hasMonthFilter);
        const totalAktivitas = txCount + budgetCount + savingCount;
        const { rows: usersList } = await db_1.default.query(`
      SELECT id, nama, email${userDateCol ? `, ${userDateCol} AS "createdAt"` : ''}
      FROM users
      ${roleClause} ${userWhereMonth}
      ORDER BY id DESC
      `, monthParams);
        const totalPengguna = Number(userStat?.totalPengguna || 0);
        const penggunaAktif = Number(userStat?.penggunaAktif || 0);
        const penggunaBaru = Number(userStat?.penggunaBaru || 0);
        const escapeCsv = (val) => {
            const str = String(val ?? '');
            return `"${str.replace(/"/g, '""')}"`;
        };
        const lines = [
            ['Periode', hasMonthFilter ? monthParam : 'Semua Waktu'].map(escapeCsv).join(','),
            ['Total Pengguna', totalPengguna].map(escapeCsv).join(','),
            ['Pengguna Aktif', penggunaAktif].map(escapeCsv).join(','),
            ['Pengguna Baru (7 Hari)', penggunaBaru].map(escapeCsv).join(','),
            ['Total Aktivitas', totalAktivitas].map(escapeCsv).join(','),
            ['Transaksi Mobile', txCount].map(escapeCsv).join(','),
            ['Anggaran Mobile', budgetCount].map(escapeCsv).join(','),
            ['Tabungan Mobile', savingCount].map(escapeCsv).join(','),
            '',
            ['ID', 'Nama', 'Email', 'Tanggal Daftar'].map(escapeCsv).join(','),
            ...(usersList || []).map((u) => [u.id, u.nama, u.email, u.createdAt || '-'].map(escapeCsv).join(',')),
        ];
        const csvContent = '\uFEFF' + lines.join('\n');
        const filename = hasMonthFilter
            ? `laporan-dashboard-${monthParam}.csv`
            : `laporan-dashboard.csv`;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        return res.status(200).send(csvContent);
    }
    catch (error) {
        console.error('Error GET /api/dashboard/web/export:', error);
        return res.status(500).json({ success: false, message: 'Gagal mengunduh laporan' });
    }
});
exports.default = router;
