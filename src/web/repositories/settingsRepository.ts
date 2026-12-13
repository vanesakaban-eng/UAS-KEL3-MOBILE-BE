import db from '../config/db';

const parseDeviceInfo = (userAgent?: string) => {
  const ua = userAgent || 'Browser Web';
  const lower = ua.toLowerCase();

  let device = 'Browser Web';
  if (lower.includes('iphone')) {
    device = 'Safari on iPhone';
  } else if (lower.includes('android')) {
    device = 'Chrome on Android';
  } else if (lower.includes('ipad')) {
    device = 'Safari on iPad';
  } else if (lower.includes('edg/')) {
    device = lower.includes('mac') ? 'Edge on macOS' : 'Edge on Windows';
  } else if (lower.includes('chrome/')) {
    if (lower.includes('mac')) device = 'Chrome on macOS';
    else if (lower.includes('linux')) device = 'Chrome on Linux';
    else device = 'Chrome on Windows';
  } else if (lower.includes('firefox/')) {
    device = lower.includes('mac') ? 'Firefox on macOS' : 'Firefox on Windows';
  } else if (lower.includes('safari/') && !lower.includes('chrome')) {
    device = lower.includes('mac') ? 'Safari on macOS' : 'Browser Safari';
  }

  let os = 'Perangkat Aktif';
  if (lower.includes('windows')) os = 'Windows';
  else if (lower.includes('mac os') || lower.includes('macintosh')) os = 'macOS';
  else if (lower.includes('android')) os = 'Android';
  else if (lower.includes('iphone') || lower.includes('ipad')) os = 'iOS / iPadOS';
  else if (lower.includes('linux')) os = 'Linux';

  return { device, os, rawUa: ua };
};

export const settingsRepository = {
  // 1. Ambil data profil berdasarkan ID user yang login
  findProfileById: async (userId: string) => {
    const { rows } = await db.query(
      `SELECT id, nama AS name, email, whatsapp AS phone, jabatan, role
       FROM users
       WHERE id = $1`,
      [userId]
    );

    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      name: row.name ?? '',
      email: row.email ?? '',
      phone: row.phone ?? '',
      jabatan: row.jabatan ?? '',
      role: row.role ?? 'Admin',
      empId: `EMP-${String(row.id).padStart(4, '0')}`,
      status: 'Aktif',
    };
  },

  // 2. Update data profil ke tabel users
  updateProfileById: async (
    userId: string,
    data: { name?: string; jabatan?: string; phone?: string }
  ) => {
    const updates: string[] = [];
    const params: any[] = [];

    if (data.name !== undefined) {
      params.push(data.name);
      updates.push(`nama = $${params.length}`);
    }
    if (data.phone !== undefined) {
      params.push(data.phone);
      updates.push(`whatsapp = $${params.length}`);
    }
    if (data.jabatan !== undefined) {
      params.push(data.jabatan || null);
      updates.push(`jabatan = $${params.length}`);
    }

    if (updates.length > 0) {
      params.push(userId);
      await db.query(
        `UPDATE users
         SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP
         WHERE id = $${params.length}`,
        params
      );
    }

    return await settingsRepository.findProfileById(userId);
  },

  // 3. Ambil data user beserta password-nya (untuk verifikasi ganti sandi)
  findUserWithPasswordById: async (userId: string) => {
    const { rows } = await db.query(
      'SELECT id, password FROM users WHERE id = $1',
      [userId]
    );
    return rows[0];
  },

  // 4. Update password baru ke database
  updatePasswordById: async (userId: string, hashedPassword: string) => {
    await db.query(
      'UPDATE users SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [hashedPassword, userId]
    );
    return true;
  },

  // 5. Ambil daftar semua pengguna dengan role Admin (untuk tab Role & Akses)
  findAllAdmins: async () => {
    const { rows } = await db.query(
      `SELECT id, nama AS name, email, whatsapp AS phone, jabatan, role
       FROM users
       WHERE LOWER(role) = 'admin'
       ORDER BY id ASC`
    );

    return rows.map((row: any) => ({
      ...row,
      name: row.name ?? '',
      email: row.email ?? '',
      jabatan: row.jabatan ?? null,
      role: row.role ?? 'Admin',
      empId: `EMP-${String(row.id).padStart(4, '0')}`,
      status: 'Aktif',
    }));
  },

  // 6. Update jabatan admin (role dikunci tetap 'Admin')
  updateAdminJabatanById: async (
    id: number | string,
    data: { jabatan: string | null; role: string }
  ) => {
    const jabatanValue = data.jabatan && data.jabatan.trim() ? data.jabatan.trim() : null;

    await db.query(
      `UPDATE users
       SET jabatan = $1, role = 'Admin', updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND LOWER(role) = 'admin'`,
      [jabatanValue, id]
    );

    const { rows } = await db.query(
      `SELECT id, nama AS name, email, whatsapp AS phone, jabatan, role
       FROM users
       WHERE id = $1 AND LOWER(role) = 'admin'`,
      [id]
    );

    const row = rows[0];
    if (!row) return null;

    return {
      ...row,
      jabatan: row.jabatan ?? null,
      role: 'Admin',
    };
  },

  // 7. Tambah admin baru ke tabel users dengan role otomatis 'Admin'
  createAdminUser: async (data: {
    name: string;
    email: string;
    password: string;
    jabatan: string | null;
    role: string;
  }) => {
    const jabatanValue = data.jabatan && data.jabatan.trim() ? data.jabatan.trim() : null;

    const { rows } = await db.query(
      `INSERT INTO users (nama, email, password, whatsapp, jabatan, role)
       VALUES ($1, $2, $3, '', $4, 'Admin')
       RETURNING id`,
      [data.name, data.email, data.password, jabatanValue]
    );

    return {
      id: rows[0].id,
      name: data.name,
      email: data.email,
      jabatan: jabatanValue,
      role: 'Admin',
    };
  },

  // 8. Ambil daftar perangkat aktif milik user dari tabel user_sessions
  findSessionsByUserId: async (userId: string | number, userAgent?: string) => {
    const parsedCurrent = parseDeviceInfo(userAgent);

    // Cek apakah sesi dengan user_agent yang sama sudah ada untuk user ini
    const { rows: existing } = await db.query(
      `SELECT id FROM user_sessions
       WHERE user_id = $1 AND user_agent = $2
       ORDER BY last_active DESC, id DESC
       LIMIT 1`,
      [userId, parsedCurrent.rawUa]
    );

    if (existing && existing.length > 0) {
      await db.query(
        `UPDATE user_sessions SET last_active = NOW() WHERE id = $1`,
        [existing[0].id]
      );
    } else {
      await db.query(
        `INSERT INTO user_sessions (user_id, device, os, user_agent)
         VALUES ($1, $2, $3, $4)`,
        [userId, parsedCurrent.device, parsedCurrent.os, parsedCurrent.rawUa]
      );
    }

    const { rows } = await db.query(
      `SELECT id, user_id, device, os, user_agent, last_active
       FROM user_sessions
       WHERE user_id = $1
       ORDER BY last_active DESC, id DESC`,
      [userId]
    );

    let currentAssigned = false;

    return rows.map((row: any, index: number) => {
      const matchesUa = userAgent ? row.user_agent === userAgent : index === 0;
      const isCurrent = !currentAssigned && matchesUa;
      if (isCurrent) {
        currentAssigned = true;
      }

      return {
        id: row.id,
        device: row.device || 'Perangkat Aktif',
        os: row.os || 'Sesi aktif',
        lastActive: row.last_active,
        isCurrent,
      };
    });
  },

  // 9. Akhiri satu sesi perangkat berdasarkan ID & user_id
  deleteSessionById: async (userId: string | number, sessionId: string | number) => {
    const result = await db.query(
      `DELETE FROM user_sessions
       WHERE id = $1 AND user_id = $2`,
      [sessionId, userId]
    );

    return {
      userId,
      sessionId,
      affectedRows: result.rowCount ?? 0,
      terminated: true,
    };
  },

  // 10. Akhiri seluruh sesi milik user
  deleteAllSessionsByUserId: async (userId: string | number) => {
    const result = await db.query(
      `DELETE FROM user_sessions
       WHERE user_id = $1`,
      [userId]
    );

    return {
      userId,
      affectedRows: result.rowCount ?? 0,
      terminatedAll: true,
    };
  },

  // 11. Hapus akun admin berdasarkan ID (jaga minimal 1 admin tersisa)
  deleteAdminById: async (id: number | string) => {
    const { rows: admins } = await db.query(
      `SELECT id FROM users WHERE LOWER(role) = 'admin'`
    );

    if (!Array.isArray(admins) || admins.length <= 1) {
      return { status: 'MIN_ADMIN_REQUIRED' as const };
    }

    const { rows: targetRows } = await db.query(
      `SELECT id FROM users WHERE id = $1 AND LOWER(role) = 'admin' LIMIT 1`,
      [id]
    );

    if (!targetRows || targetRows.length === 0) {
      return { status: 'NOT_FOUND' as const };
    }

    // Bersihkan sesi aktif admin tersebut bila ada
    await db.query(`DELETE FROM user_sessions WHERE user_id = $1`, [id]);

    const result = await db.query(
      `DELETE FROM users WHERE id = $1 AND LOWER(role) = 'admin'`,
      [id]
    );

    if (!result.rowCount) {
      return { status: 'NOT_FOUND' as const };
    }

    return { status: 'DELETED' as const };
  },
};
