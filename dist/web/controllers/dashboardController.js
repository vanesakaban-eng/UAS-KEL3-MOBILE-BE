"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDashboardStats = void 0;
const db_1 = __importDefault(require("../config/db"));
const resolveTargetMonth = (rawMonth) => {
    if (typeof rawMonth === 'string' && /^\d{4}-\d{2}$/.test(rawMonth.trim())) {
        const [yStr, mStr] = rawMonth.trim().split('-');
        const year = Number(yStr);
        const month = Number(mStr);
        if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) {
            return {
                year,
                month,
                monthStr: `${yStr}-${String(month).padStart(2, '0')}`,
            };
        }
    }
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    return {
        year,
        month,
        monthStr: `${year}-${String(month).padStart(2, '0')}`,
    };
};
const getDashboardStats = async (req, res) => {
    try {
        const { year, month, monthStr } = resolveTargetMonth(req.query.month);
        const startDate = `${year}-${String(month).padStart(2, '0')}-01 00:00:00`;
        const nextMonthDateObj = new Date(Date.UTC(year, month, 1, 0, 0, 0));
        const nextYear = nextMonthDateObj.getUTCFullYear();
        const nextMonth = String(nextMonthDateObj.getUTCMonth() + 1).padStart(2, '0');
        const endDate = `${nextYear}-${nextMonth}-01 00:00:00`;
        // 1. Total pengguna sampai akhir bulan terpilih & pengguna baru di bulan terpilih
        const { rows: totalUsersRows } = await db_1.default.query(`SELECT COUNT(*) AS total FROM users WHERE LOWER(role) = 'user' AND created_at < $1`, [endDate]);
        const totalPengguna = Number(totalUsersRows[0]?.total ?? 0);
        const { rows: newUsersRows } = await db_1.default.query(`SELECT COUNT(*) AS total FROM users WHERE LOWER(role) = 'user' AND created_at >= $1 AND created_at < $2`, [startDate, endDate]);
        const penggunaBaru = Number(newUsersRows[0]?.total ?? 0);
        const penggunaAktif = totalPengguna;
        // 2. Aktivitas & penggunaan fitur pada bulan terpilih
        const { rows: [txRow] } = await db_1.default.query(`SELECT COUNT(*) AS total FROM mobile_transactions WHERE created_at >= $1 AND created_at < $2`, [startDate, endDate]);
        const { rows: [budgetRow] } = await db_1.default.query(`SELECT COUNT(*) AS total FROM mobile_budgets WHERE created_at >= $1 AND created_at < $2`, [startDate, endDate]);
        const { rows: [savingRow] } = await db_1.default.query(`SELECT COUNT(*) AS total FROM mobile_savings WHERE created_at >= $1 AND created_at < $2`, [startDate, endDate]);
        const txCount = Number(txRow?.total ?? 0);
        const budgetCount = Number(budgetRow?.total ?? 0);
        const savingCount = Number(savingRow?.total ?? 0);
        const totalAktivitas = txCount + budgetCount + savingCount;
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
        // 3. Daftar pengguna terbaru pada bulan terpilih
        const { rows: recentUserRows } = await db_1.default.query(`SELECT id, nama, email, created_at, role
       FROM users
       WHERE LOWER(role) = 'user'
         AND created_at >= $1
         AND created_at < $2
       ORDER BY created_at DESC, id DESC
       LIMIT 5`, [startDate, endDate]);
        const recentUsers = (recentUserRows || []).map((row) => ({
            id: row.id,
            name: row.nama,
            nama: row.nama,
            email: row.email,
            status: 'Aktif',
            registerDate: row.created_at,
            createdAt: row.created_at,
        }));
        const stats = {
            totalPengguna,
            penggunaAktif,
            penggunaBaru,
            totalAktivitas,
        };
        res.status(200).json({
            success: true,
            month: monthStr,
            stats,
            features,
            recentUsers,
            data: {
                ...stats,
                stats,
                features,
                recentUsers,
            },
        });
    }
    catch (error) {
        res.status(500).json({
            success: false,
            message: 'Gagal mengambil data dashboard',
            error: error.message,
        });
    }
};
exports.getDashboardStats = getDashboardStats;
