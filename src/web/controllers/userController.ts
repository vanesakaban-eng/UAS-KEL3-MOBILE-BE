import { Request, Response } from 'express';
import db from '../config/db';
import { RowDataPacket, ResultSetHeader } from 'mysql2';

export const getAllUsers = async (_req: Request, res: Response): Promise<void> => {
  try {
    // 1. Ambil semua data pengguna dari database
    const [users] = await db.query<RowDataPacket[]>(
      'SELECT id, nama, email, status, created_at, role FROM users ORDER BY created_at DESC'
    );

    // 2. Hitung Statistik Otomatis dari Database
    const [totalRows] = await db.query<RowDataPacket[]>('SELECT COUNT(*) as total FROM users');
    const totalTerdaftar = totalRows[0].total;

    const [activeRows] = await db.query<RowDataPacket[]>(
      "SELECT COUNT(*) as total FROM users WHERE status = 'Aktif'"
    );
    const penggunaAktif = activeRows[0].total;

    const [inactiveRows] = await db.query<RowDataPacket[]>(
      "SELECT COUNT(*) as total FROM users WHERE status = 'Nonaktif'"
    );
    const penggunaNonaktif = inactiveRows[0].total;

    // Hitung pendaftar bulan ini
    const [monthlyRows] = await db.query<RowDataPacket[]>(
      'SELECT COUNT(*) as total FROM users WHERE MONTH(created_at) = MONTH(CURRENT_DATE()) AND YEAR(created_at) = YEAR(CURRENT_DATE())'
    );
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
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: 'Gagal mengambil data pengguna',
      error: error.message,
    });
  }
};

export const getUserDetailWeb = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, nama, email, status, created_at, role FROM users WHERE id = ? LIMIT 1',
      [id]
    );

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

    let activities: Array<{
      date: string;
      action: string;
      feature: string;
      tagBg: string;
    }> = [];

    try {
      const [logs] = await db.query<RowDataPacket[]>(
        'SELECT * FROM audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 5',
        [id]
      );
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
    } catch {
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
        joinedSince:
          formattedDate !== '-'
            ? `Terdaftar sejak ${formattedDate}`
            : 'Tanggal daftar belum tersedia',
        lastLogin: '-',
        activities,
      },
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: 'Gagal mengambil detail pengguna',
      error: error.message,
    });
  }
};

export const toggleUserStatusWeb = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const requestedStatus: 'Aktif' | 'Nonaktif' | undefined = req.body?.status;

    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id, status FROM users WHERE id = ? LIMIT 1',
      [id]
    );

    if (!rows.length) {
      res.status(404).json({
        success: false,
        message: 'Pengguna tidak ditemukan',
      });
      return;
    }

    const currentStatus: 'Aktif' | 'Nonaktif' =
      rows[0].status === 'Nonaktif' ? 'Nonaktif' : 'Aktif';
    const nextStatus: 'Aktif' | 'Nonaktif' =
      requestedStatus === 'Aktif' || requestedStatus === 'Nonaktif'
        ? requestedStatus
        : currentStatus === 'Aktif'
        ? 'Nonaktif'
        : 'Aktif';

    await db.query<ResultSetHeader>('UPDATE users SET status = ? WHERE id = ?', [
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
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: 'Gagal memperbarui status pengguna',
      error: error.message,
    });
  }
};