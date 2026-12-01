import { Router } from 'express';
import { getRealtimeNotifications } from '../controllers/notificationController';

const router = Router();

router.get('/', getRealtimeNotifications);

export default router;