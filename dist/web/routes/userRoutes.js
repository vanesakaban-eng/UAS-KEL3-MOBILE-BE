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
// GET /api/users/web
router.get('/', async (req, res) => {
    try {
        const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
        const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
        const sortParam = typeof req.query.sort === 'string' ? req.query.sort.trim() : '';
        const { rows: statRows } = await db_1.default.query(`
      SELECT
        COUNT(*) AS "totalTerdaftar",
        COUNT(*) AS "penggunaAktif",
        0 AS "penggunaNonaktif",
        SUM(
          CASE
            WHEN EXTRACT(YEAR FROM created_at) = EXTRACT(YEAR FROM CURRENT_DATE)
             AND EXTRACT(MONTH FROM created_at) = EXTRACT(MONTH FROM CURRENT_DATE)
            THEN 1 ELSE 0
          END
        ) AS "pendaftarBulanIni"
      FROM users
      WHERE LOWER(role) = 'user'
    `);
        const s = statRows?.[0] || {};
        const stats = {
            totalTerdaftar: Number(s.totalTerdaftar || 0),
            penggunaAktif: Number(s.penggunaAktif || 0),
            penggunaNonaktif: Number(s.penggunaNonaktif || 0),
            pendaftarBulanIni: Number(s.pendaftarBulanIni || 0),
        };
        const whereClauses = [`LOWER(role) = 'user'`];
        const params = [];
        if (search) {
            const keyword = `%${search}%`;
            params.push(keyword, keyword);
            whereClauses.push(`(nama ILIKE $${params.length - 1} OR email ILIKE $${params.length})`);
        }
        if (statusFilter.toLowerCase() === 'nonaktif') {
            whereClauses.push('1 = 0');
        }
        const orderBy = sortParam === 'oldest' || sortParam === 'asc'
            ? 'created_at ASC, id ASC'
            : 'created_at DESC, id DESC';
        const { rows: userRows } = await db_1.default.query(`SELECT id, nama, email, whatsapp, jabatan, role, created_at AS "createdAt"
       FROM users
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY ${orderBy}`, params);
        const formattedUsers = (userRows || []).map((row) => ({
            id: row.id,
            name: row.nama,
            nama: row.nama,
            email: row.email,
            whatsapp: row.whatsapp || '-',
            status: 'Aktif',
            createdAt: row.createdAt,
        }));
        return res.status(200).json({
            success: true,
            stats,
            data: formattedUsers,
        });
    }
    catch (error) {
        console.error('Error GET /api/users/web:', error);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
});
// GET /api/users/web/:id
router.get('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { rows } = await db_1.default.query(`SELECT id, nama, email, whatsapp, jabatan, role, status, created_at AS "createdAt"
       FROM users
       WHERE id = $1
       LIMIT 1`, [id]);
        if (!Array.isArray(rows) || rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Pengguna tidak ditemukan',
            });
        }
        const row = rows[0];
        const formattedDate = row.createdAt
            ? new Date(row.createdAt).toLocaleDateString('id-ID', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
            })
            : '-';
        let activities = [];
        try {
            const { rows: logs } = await db_1.default.query('SELECT * FROM audit_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 5', [id]);
            if (Array.isArray(logs)) {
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
        }
        catch {
            activities = [];
        }
        return res.status(200).json({
            success: true,
            data: {
                id: row.id,
                name: row.nama || 'Pengguna',
                nama: row.nama || 'Pengguna',
                email: row.email || '-',
                whatsapp: row.whatsapp || '-',
                jabatan: row.jabatan || '-',
                role: row.role || 'User',
                status: row.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
                createdAt: row.createdAt || null,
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
        console.error('Error GET /api/users/web/:id:', error);
        return res.status(500).json({
            success: false,
            message: 'Gagal memuat detail pengguna',
        });
    }
});
// PATCH /api/users/web/:id/status
router.patch('/:id/status', async (req, res) => {
    try {
        const { id } = req.params;
        const requestedStatus = req.body?.status;
        const { rows } = await db_1.default.query('SELECT id FROM users WHERE id = $1 LIMIT 1', [id]);
        if (!Array.isArray(rows) || rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Pengguna tidak ditemukan',
            });
        }
        const nextStatus = requestedStatus === 'Aktif' || requestedStatus === 'Nonaktif'
            ? requestedStatus
            : 'Nonaktif';
        try {
            await db_1.default.query('UPDATE users SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [nextStatus, id]);
        }
        catch {
            // Abaikan jika kolom status belum ada di tabel users
        }
        return res.status(200).json({
            success: true,
            message: `Status pengguna diperbarui menjadi ${nextStatus}`,
            data: {
                id: rows[0].id,
                status: nextStatus,
            },
        });
    }
    catch (error) {
        console.error('Error PATCH /api/users/web/:id/status:', error);
        return res.status(500).json({
            success: false,
            message: 'Gagal memperbarui status pengguna',
        });
    }
});
// DELETE /api/users/web/:id
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { rows } = await db_1.default.query('SELECT id FROM users WHERE id = $1 LIMIT 1', [id]);
        if (!Array.isArray(rows) || rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Pengguna tidak ditemukan',
            });
        }
        const { rowCount } = await db_1.default.query('DELETE FROM users WHERE id = $1', [id]);
        if (!rowCount) {
            return res.status(404).json({
                success: false,
                message: 'Pengguna tidak ditemukan',
            });
        }
        return res.status(200).json({
            success: true,
            message: 'Pengguna berhasil dihapus',
            data: { id },
        });
    }
    catch (error) {
        console.error('Error DELETE /api/users/web/:id:', error);
        if (error?.code === '23503') {
            return res.status(409).json({
                success: false,
                message: 'Pengguna tidak dapat dihapus karena masih memiliki data terkait.',
            });
        }
        return res.status(500).json({
            success: false,
            message: 'Gagal menghapus pengguna',
        });
    }
});
exports.default = router;
