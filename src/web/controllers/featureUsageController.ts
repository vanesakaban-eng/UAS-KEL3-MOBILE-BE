import { Request, Response } from 'express';
import db from '../../mobile/config/db'; // sesuaikan path koneksi db ke db_uku

const DATE_COLUMNS = ['created_at', 'createdat', 'tanggal', 'date'];

async function countTableRows(
  table: string,
  monthParam: string,
  dateParam: string,
  rangeParam: 'month' | 'week'
): Promise<number> {
  const hasSpecificDate = /^\d{4}-\d{2}-\d{2}$/.test(dateParam);

  for (const col of DATE_COLUMNS) {
    try {
      if (hasSpecificDate) {
        const { rows } = await db.query(
          `SELECT COUNT(*) AS total FROM ${table} WHERE to_char(${col}, 'YYYY-MM-DD') = $1`,
          [dateParam]
        );
        return Number(rows?.[0]?.total || 0);
      }

      if (rangeParam === 'week') {
        const { rows } = await db.query(
          `SELECT COUNT(*) AS total FROM ${table} WHERE ${col} >= NOW() - INTERVAL '7 days'`
        );
        return Number(rows?.[0]?.total || 0);
      }

      if (/^\d{4}-\d{2}$/.test(monthParam)) {
        const { rows } = await db.query(
          `SELECT COUNT(*) AS total FROM ${table} WHERE to_char(${col}, 'YYYY-MM') = $1`,
          [monthParam]
        );
        return Number(rows?.[0]?.total || 0);
      }

      const { rows } = await db.query(`SELECT COUNT(*) AS total FROM ${table}`);
      return Number(rows?.[0]?.total || 0);
    } catch {
      // Coba nama kolom tanggal berikutnya bila kolom ini tidak ada di tabel
    }
  }

  const { rows } = await db.query(`SELECT COUNT(*) AS total FROM ${table}`);
  return Number(rows?.[0]?.total || 0);
}

export const getFeatureUsageStats = async (req: Request, res: Response) => {
  try {
    const monthParam = String(req.query.month || '').trim();
    const dateParam = String(req.query.date || '').trim();
    const rangeParam: 'month' | 'week' =
      req.query.range === 'week' ? 'week' : 'month';
    const statusParam = String(req.query.status || 'ALL').trim();

    const expenseCount = await countTableRows(
      'mobile_transactions',
      monthParam,
      dateParam,
      rangeParam
    );
    const budgetCount = await countTableRows(
      'mobile_budgets',
      monthParam,
      dateParam,
      rangeParam
    );
    const savingCount = await countTableRows(
      'mobile_savings',
      monthParam,
      dateParam,
      rangeParam
    );

    // Rekap aktivitas merepresentasikan total aktivitas transaksi + tabungan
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

    const totalActivities = rawFeatures.reduce(
      (acc, item) => acc + item.count,
      0
    );

    const topFeature = [...rawFeatures].sort((a, b) => b.count - a.count)[0];
    const topFeatureNote =
      totalActivities > 0 && topFeature
        ? `${topFeature.name} menyumbang volume interaksi tertinggi (${topFeature.count} aktivitas)`
        : 'Belum ada aktivitas fitur yang dimulai.';

    const barChart = rawFeatures.map(({ name, count, color }) => ({
      name,
      count,
      color,
    }));

    const pieChart = rawFeatures.map(({ name, count, color }) => ({
      name,
      percentage:
        totalActivities > 0 ? Math.round((count / totalActivities) * 100) : 0,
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
      statusBg:
        item.count > 0
          ? 'bg-emerald-50 text-emerald-600'
          : 'bg-slate-100 text-slate-600',
    }));

    const details =
      statusParam &&
      statusParam.toUpperCase() !== 'ALL' &&
      statusParam.toLowerCase() !== 'semua'
        ? allDetails.filter(
            (d) => d.status.toLowerCase() === statusParam.toLowerCase()
          )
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
  } catch (error) {
    console.error('[getFeatureUsageStats]:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server',
    });
  }
};