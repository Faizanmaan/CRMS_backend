import { Router } from 'express';
import { getSettings, updateSettings } from '../controllers/settings.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/role.middleware';

const router = Router();

router.get('/', authMiddleware, requireAdmin(), getSettings);
router.put('/', authMiddleware, requireAdmin(), updateSettings);

export default router;
