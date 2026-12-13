"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getFeatureUsageStats = void 0;
const db_1 = __importDefault(require("../../mobile/config/db")); // sesuaikan path koneksi db ke db_uku
const DATE_COLUMNS = [
    'created_at',
    'createdat',
    'updated_at',
    'tanggal',
    'date',
];
const ALLOWED_TABLES = new Set([
    'mobile_transactions',
    'mobile_budgets',
    'mobile_savings',
]);
async function detectDateColumn(table) {
    try {
        const { rows } = await db_1.default.query(`SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1`, [table]);
        const existingCols = new Set((rows || []).map((r) => String(r.column_name || '').toLowerCase()));
        for (const col of DATE_COLUMNS) {
            if (existingCols.has(col.toLowerCase())) {
                return col;
            }
        }
        return null;
    }
    catch {
        return null;
    }
}
async function countTableRows(table, monthParam, dateParam, rangeParam) {
    if (!ALLOWED_TABLES.has(table))
        return 0;
    const hasSpecificDate = /^\d{4}-\d{2}-\d{2}$/.test(dateParam);
    const hasMonth = /^\d{4}-\d{2}$/.test(monthParam);
    const dateCol = await detectDateColumn(table);
    if (dateCol) {
        try {
            if (hasSpecificDate) {
                const { rows } = await db_1.default.query(`SELECT COUNT(*) AS total
           FROM ${table}
           WHERE (${dateCol}::timestamptz AT TIME ZONE 'Asia/Jakarta')::date = $1::date`, [dateParam]);
                return Number(rows?.[0]?.total || 0);
            }
            if (rangeParam === 'week') {
                const { rows } = await db_1.default.query(`SELECT COUNT(*) AS total
           FROM ${table}
           WHERE ${dateCol}::timestamptz >= NOW() - INTERVAL '7 days'`);
                return Number(rows?.[0]?.total || 0);
            }
            if (hasMonth) {
                const { rows } = await db_1.default.query(`SELECT COUNT(*) AS total
           FROM ${table}
           WHERE to_char((${dateCol}::timestamptz AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM') = $1`, [monthParam]);
                return Number(rows?.[0]?.total || 0);
            }
        }
        catch {
            // Fallback bila cast timestamptz gagal pada format tertentu
        }
    }
    const { rows } = await db_1.default.query(`SELECT COUNT(*) AS total FROM ${table}`);
    return Number(rows?.[0]?.total || 0);
}
const getFeatureUsageStats = async (req, res) => {
    try {
        res.setHeader('Cache-Control', 'no-store');
        const monthParam = String(req.query.month || '').trim();
        const dateParam = String(req.query.date || '').trim();
        const rangeParam = req.query.range === 'week' ? 'week' : 'month';
        const statusParam = String(req.query.status || 'ALL').trim();
        const [expenseCount, budgetCount, savingCount] = await Promise.all([
            countTableRows('mobile_transactions', monthParam, dateParam, rangeParam),
            countTableRows('mobile_budgets', monthParam, dateParam, rangeParam),
            countTableRows('mobile_savings', monthParam, dateParam, rangeParam),
        ]);
        const recapCount = expenseCount + savingCount;
        const rawFeatures = [
            {
                id: 1,
                name: 'Catat Pengeluaran',
                desc: 'Transaksi harian pengguna',
                count: expenseCount,
                color: '#f59e0b',
                iconType: 'receipt',
                iconBg: 'bg-amber-50 text-amber-600',
            },
            {
                id: 2,
                name: 'Rekap Aktivitas',
                desc: 'Laporan arus kas & aktivitas',
                count: recapCount,
                color: '#f97316',
                iconType: 'pie-chart',
                iconBg: 'bg-indigo-50 text-indigo-600',
            },
            {
                id: 3,
                name: 'Budget',
                desc: 'Limit anggaran pos bulanan',
                count: budgetCount,
                color: '#3b82f6',
                iconType: 'wallet',
                iconBg: 'bg-blue-50 text-blue-600',
            },
            {
                id: 4,
                name: 'Nabung',
                desc: 'Target tabungan pengguna',
                count: savingCount,
                color: '#10b981',
                iconType: 'piggy',
                iconBg: 'bg-emerald-50 text-emerald-600',
            },
        ];
        const totalActivities = rawFeatures.reduce((acc, item) => acc + item.count, 0);
        const topFeature = [...rawFeatures].sort((a, b) => b.count - a.count)[0];
        const topFeatureNote = totalActivities > 0 && topFeature
            ? `${topFeature.name} menyumbang volume interaksi tertinggi (${topFeature.count} aktivitas)`
            : 'Belum ada aktivitas fitur yang dimulai.';
        const barChart = rawFeatures.map(({ name, count, color }) => ({
            name,
            count,
            color,
        }));
        const pieChart = rawFeatures.map(({ name, count, color }) => ({
            name,
            percentage: totalActivities > 0 ? Math.round((count / totalActivities) * 100) : 0,
            color,
        }));
        const allDetails = rawFeatures.map((item) => ({
            id: item.id,
            name: item.name,
            desc: item.desc,
            usage: `${item.count} sesi`,
            status: item.count > 0 ? 'Aktif' : 'Belum Digunakan',
            iconType: item.iconType,
            iconBg: item.iconBg,
            statusBg: item.count > 0
                ? 'bg-emerald-50 text-emerald-600'
                : 'bg-slate-100 text-slate-600',
        }));
        const details = statusParam &&
            statusParam.toUpperCase() !== 'ALL' &&
            statusParam.toLowerCase() !== 'semua'
            ? allDetails.filter((d) => d.status.toLowerCase() === statusParam.toLowerCase())
            : allDetails;
        return res.status(200).json({
            success: true,
            message: 'Berhasil mengambil data statistik penggunaan fitur',
            data: {
                month: monthParam,
                date: dateParam,
                range: rangeParam,
                totalActivities,
                totalUsage: totalActivities,
                topFeatureNote,
                barChart,
                pieChart,
                details,
            },
        });
    }
    catch (error) {
        console.error('[getFeatureUsageStats]:', error);
        return res.status(500).json({
            success: false,
            message: 'Terjadi kesalahan pada server',
        });
    }
};
exports.getFeatureUsageStats = getFeatureUsageStats;
