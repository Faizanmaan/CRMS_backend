import { Router } from 'express';
import {
  getAllUsers,
  getAllAdmins,
  getAllCustomers,
  createAdmin,
  createCustomer,
  deleteAdmin,
  deleteCustomer,
} from '../controllers/user.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireSuperAdmin, requireAdmin } from '../middleware/role.middleware';

const router = Router();

// Super Admin only routes
router.get('/', authMiddleware, requireSuperAdmin(), getAllUsers);
router.get('/admins', authMiddleware, requireSuperAdmin(), getAllAdmins);
router.post('/admin', authMiddleware, requireSuperAdmin(), createAdmin);
router.delete('/admin/:id', authMiddleware, requireSuperAdmin(), deleteAdmin);

// Admin and Super Admin routes
router.get('/customers', authMiddleware, requireAdmin(), getAllCustomers);
router.post('/customer', authMiddleware, requireAdmin(), createCustomer);
router.delete('/customer/:id', authMiddleware, requireAdmin(), deleteCustomer);

export default router;
