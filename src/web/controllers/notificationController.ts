import { Request, Response } from 'express';
import db from '../../mobile/config/db';
import { RowDataPacket } from 'mysql2';

const formatRelativeTime = (dateValue: any): string => {
  if (!dateValue) return 'Baru saja';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return 'Baru saja';

  const diffMs = Date.now() - parsed.getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));

  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} menit yang lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam yang lalu`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} hari yang lalu`;
};

export const getRealtimeNotifications = async (_req: Request, res: Response): Promise<void> => {
  try {
    const [recentUsers] = await db.query<RowDataPacket[]>(
      `SELECT id, nama, email, created_at
       FROM users
       ORDER BY created_at DESC
       LIMIT 10`
    );

    const items = recentUsers.map((u) => ({
      id: `user-${u.id}`,
      title: 'Pendaftaran Pengguna Baru',
      desc: `${u.nama || u.email || 'Pengguna'} telah terdaftar ke sistem.`,
      time: formatRelativeTime(u.created_at),
      createdAt: u.created_at,
      isRead: false,
      type: 'user',
      link: `/pengguna/${u.id}`,
    }));

    res.status(200).json({
      success: true,
      data: items,
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: 'Gagal mengambil notifikasi realtime',
      error: error.message,
    });
  }
};