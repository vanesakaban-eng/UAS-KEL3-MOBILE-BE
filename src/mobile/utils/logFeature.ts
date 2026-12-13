import db from '../config/db';

export const logFeature = async (
  userId: string | number | undefined,
  feature: 'budget' | 'nabung',
  action: string
) => {
  try {
    await db.query(
      'INSERT INTO mobile_feature_logs (user_id, feature, action) VALUES ($1, $2, $3)',
      [userId ? String(userId) : null, feature, action]
    );
  } catch (e) {
    console.error('[logFeature]', e);
  }
};