import { Request, Response } from 'express';
import db from '../config/db';
import { RowDataPacket } from 'mysql2';

const resolveTargetMonth = (
  rawMonth?: unknown
): { year: number; month: number; monthStr: string } => {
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

export const getDashboardStats = async (req: Request, res: Response): Promise<void> => {
  try {
    const { year, month, monthStr } = resolveTargetMonth(req.query.month);

    const startDate = `${year}-${String(month).padStart(2, '0')}-01 00:00:00`;
    const nextMonthDateObj = new Date(Date.UTC(year, month, 1, 0, 0, 0));
    const nextYear = nextMonthDateObj.getUTCFullYear();
    const nextMonth = String(nextMonthDateObj.getUTCMonth() + 1).padStart(2, '0');
    const endDate = `${nextYear}-${nextMonth}-01 00:00:00`;

    // 1. Total pengguna sampai akhir bulan terpilih & pengguna baru di bulan terpilih
    const [totalUsersRows] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM users WHERE LOWER(role) = 'user' AND created_at < ?`,
      [endDate]
    );
    const totalPengguna = Number(totalUsersRows[0]?.total ?? 0);

    const [newUsersRows] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM users WHERE LOWER(role) = 'user' AND created_at >= ? AND created_at < ?`,
      [startDate, endDate]
    );
    const penggunaBaru = Number(newUsersRows[0]?.total ?? 0);
    const penggunaAktif = totalPengguna;

    // 2. Aktivitas & penggunaan fitur pada bulan terpilih
    const [[txRow]] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM mobile_transactions WHERE created_at >= ? AND created_at < ?`,
      [startDate, endDate]
    );
    const [[budgetRow]] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM mobile_budgets WHERE created_at >= ? AND created_at < ?`,
      [startDate, endDate]
    );
    const [[savingRow]] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM mobile_savings WHERE created_at >= ? AND created_at < ?`,
      [startDate, endDate]
    );

    const txCount = Number(txRow?.total ?? 0);
    const budgetCount = Number(budgetRow?.total ?? 0);
    const savingCount = Number(savingRow?.total ?? 0);
    const totalAktivitas = txCount + budgetCount + savingCount;

    const features =
      totalAktivitas > 0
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
    const [recentUserRows] = await db.query<RowDataPacket[]>(
      `SELECT id, nama, email, created_at, role
       FROM users
       WHERE LOWER(role) = 'user'
         AND created_at >= ?
         AND created_at < ?
       ORDER BY created_at DESC, id DESC
       LIMIT 5`,
      [startDate, endDate]
    );

    const recentUsers = (recentUserRows || []).map((row: any) => ({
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
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: 'Gagal mengambil data dashboard',
      error: error.message,
    });
  }
};