"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.toggleUserStatusWeb = exports.getUserDetailWeb = exports.getAllUsers = void 0;
const db_1 = __importDefault(require("../config/db"));
const getAllUsers = async (_req, res) => {
    try {
        // 1. Ambil semua data pengguna dari database
        const { rows: users } = await db_1.default.query('SELECT id, nama, email, status, created_at, role FROM users ORDER BY created_at DESC');
        // 2. Hitung Statistik Otomatis dari Database
        const { rows: totalRows } = await db_1.default.query('SELECT COUNT(*) AS total FROM users');
        const totalTerdaftar = totalRows[0].total;
        const { rows: activeRows } = await db_1.default.query("SELECT COUNT(*) AS total FROM users WHERE status = 'Aktif'");
        const penggunaAktif = activeRows[0].total;
        const { rows: inactiveRows } = await db_1.default.query("SELECT COUNT(*) AS total FROM users WHERE status = 'Nonaktif'");
        const penggunaNonaktif = inactiveRows[0].total;
        // Hitung pendaftar bulan ini
        const { rows: monthlyRows } = await db_1.default.query('SELECT COUNT(*) AS total FROM users WHERE EXTRACT(MONTH FROM created_at) = EXTRACT(MONTH FROM CURRENT_DATE) AND EXTRACT(YEAR FROM created_at) = EXTRACT(YEAR FROM CURRENT_DATE)');
        const pendaftarBulanIni = monthlyRows[0].total;
        // 3. Kirim response ke frontend
        res.status(200).json({
            success: true,
            stats: {
                totalTerdaftar,
                penggunaAktif,
                penggunaNonaktif,
                pendaftarBulanIni,
            },
            data: users,
        });
    }
    catch (error) {
        res.status(500).json({
            success: false,
            message: 'Gagal mengambil data pengguna',
            error: error.message,
        });
    }
};
exports.getAllUsers = getAllUsers;
const getUserDetailWeb = async (req, res) => {
    try {
        const { id } = req.params;
        const { rows } = await db_1.default.query('SELECT id, nama, email, status, created_at, role FROM users WHERE id = $1 LIMIT 1', [id]);
        if (!rows.length) {
            res.status(404).json({
                success: false,
                message: 'Pengguna tidak ditemukan',
            });
            return;
        }
        const userRow = rows[0];
        const formattedDate = userRow.created_at
            ? new Date(userRow.created_at).toLocaleDateString('id-ID', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
            })
            : '-';
        let activities = [];
        try {
            const { rows: logs } = await db_1.default.query('SELECT * FROM audit_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 5', [id]);
            activities = logs.map((log) => ({
                date: log.created_at
                    ? new Date(log.created_at).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                    })
                    : '-',
                action: log.action || log.aksi || 'Aktivitas Sistem',
                feature: log.feature || log.fitur || '-',
                tagBg: 'bg-amber-50 text-amber-700',
            }));
        }
        catch {
            // Aman bila tabel audit_logs atau kolom user_id belum tersedia
            activities = [];
        }
        res.status(200).json({
            success: true,
            data: {
                id: userRow.id,
                name: userRow.nama ?? 'Pengguna',
                nama: userRow.nama ?? 'Pengguna',
                email: userRow.email ?? '-',
                status: userRow.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
                role: userRow.role ?? 'User',
                createdAt: userRow.created_at ?? null,
                registerDate: formattedDate,
                joinedSince: formattedDate !== '-'
                    ? `Terdaftar sejak ${formattedDate}`
                    : 'Tanggal daftar belum tersedia',
                lastLogin: '-',
                activities,
            },
        });
    }
    catch (error) {
        res.status(500).json({
            success: false,
            message: 'Gagal mengambil detail pengguna',
            error: error.message,
        });
    }
};
exports.getUserDetailWeb = getUserDetailWeb;
const toggleUserStatusWeb = async (req, res) => {
    try {
        const { id } = req.params;
        const requestedStatus = req.body?.status;
        const { rows } = await db_1.default.query('SELECT id, status FROM users WHERE id = $1 LIMIT 1', [id]);
        if (!rows.length) {
            res.status(404).json({
                success: false,
                message: 'Pengguna tidak ditemukan',
            });
            return;
        }
        const currentStatus = rows[0].status === 'Nonaktif' ? 'Nonaktif' : 'Aktif';
        const nextStatus = requestedStatus === 'Aktif' || requestedStatus === 'Nonaktif'
            ? requestedStatus
            : currentStatus === 'Aktif'
                ? 'Nonaktif'
                : 'Aktif';
        await db_1.default.query('UPDATE users SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [
            nextStatus,
            id,
        ]);
        res.status(200).json({
            success: true,
            message: `Status pengguna diperbarui menjadi ${nextStatus}`,
            data: {
                id: rows[0].id,
                status: nextStatus,
            },
        });
    }
    catch (error) {
        res.status(500).json({
            success: false,
            message: 'Gagal memperbarui status pengguna',
            error: error.message,
        });
    }
};
exports.toggleUserStatusWeb = toggleUserStatusWeb;
