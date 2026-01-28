import { Router } from 'express';
import {
  getDocuments,
  createDocument,
  updateDocument,
  deleteDocument,
  getAllDocumentsAdmin,
  deleteMultipleDocuments,
} from '../controllers/document.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireCustomer, requireAdmin } from '../middleware/role.middleware';

const router = Router();

// Admin & Customer routes
router.post('/', authMiddleware, createDocument);
router.get('/', authMiddleware, requireCustomer(), getDocuments);
router.put('/:id', authMiddleware, updateDocument);

// Admin only routes
router.get('/admin', authMiddleware, requireAdmin(), getAllDocumentsAdmin);
router.delete('/bulk', authMiddleware, requireAdmin(), deleteMultipleDocuments);

// Admin & Customer routes
router.delete('/:id', authMiddleware, deleteDocument);

export default router;
