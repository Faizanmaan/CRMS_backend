import { Router } from 'express';
import { getDashboardStats, getDeviceStats } from '../controllers/stats.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/role.middleware';

const router = Router();

router.get('/dashboard', authMiddleware, requireAdmin(), getDashboardStats);
router.get('/device-stats', authMiddleware, requireAdmin(), getDeviceStats);

export default router;
