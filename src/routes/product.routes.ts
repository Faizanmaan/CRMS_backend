import { Router } from 'express';
import {
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getAllProductsAdmin,
  getAvailableProducts,
  selectProduct,
  removeCustomerProduct,
  updateCustomerProduct,
  updateCustomerProductStatus,
} from '../controllers/product.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireCustomer, requireAdmin, requireRole } from '../middleware/role.middleware';
import { Role } from '@prisma/client';

const router = Router();

// Customer specific routes
router.get('/available', authMiddleware, requireCustomer(), getAvailableProducts);
router.post('/select', authMiddleware, requireCustomer(), selectProduct);
router.delete('/select/:id', authMiddleware, requireCustomer(), removeCustomerProduct);
router.put('/select/:id', authMiddleware, requireCustomer(), updateCustomerProduct);
router.put('/select/:id/status', authMiddleware, requireCustomer(), updateCustomerProductStatus);

// Shared/Role-based routes
router.get('/', authMiddleware, getProducts); // Returns selections for customers, created products for admins
router.post('/', authMiddleware, requireAdmin(), createProduct); // Only admins can create new products
router.put('/:id', authMiddleware, requireRole(Role.ADMIN, Role.SUPER_ADMIN, Role.CUSTOMER), updateProduct);
router.delete('/:id', authMiddleware, requireRole(Role.ADMIN, Role.SUPER_ADMIN, Role.CUSTOMER), deleteProduct);

// Admin only routes
router.get('/admin', authMiddleware, requireAdmin(), getAllProductsAdmin);

export default router;
