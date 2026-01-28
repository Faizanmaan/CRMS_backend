import { Response } from 'express';
import prisma from '../config/prisma';
import { Prisma } from '@prisma/client';
import { AuthRequest } from '../middleware/auth.middleware';
import { createNotification } from '../utils/notification.utils';

// Get documents for current customer
export const getDocuments = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const documents = await prisma.document.findMany({
      where: {
        OR: [
          { userId: req.userId },
          { visibility: 'ALL' }
        ]
      },
      include: {
        user: {
          select: {
            role: true
          }
        }
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ documents });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Create document
export const createDocument = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { name, type, fileUrl, status, version, visibility } = req.body;

    if (!name || !type) {
      res.status(400).json({ error: 'Name and type are required' });
      return;
    }

    const document = await prisma.document.create({
      data: {
        name,
        type,
        fileUrl: fileUrl || null,
        status: status || 'Active',
        version: version ? parseInt(version.toString()) : 1,
        visibility: visibility || 'ALL',
        userId: req.userId!,
      },
    });

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.status(201).json({ message: 'Document created successfully', document });

    // Log notification
    if (user) {
      await createNotification({
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: user.role,
        actorAvatar: user.profilePicture,
        action: 'uploaded',
        entityType: 'Document',
        entityName: document.name,
        visibility: (req.userRole === 'ADMIN' || req.userRole === 'SUPER_ADMIN') ? document.visibility : 'ADMIN',
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Update document
export const updateDocument = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { name, type, fileUrl, status, version, visibility } = req.body;

    const where: Prisma.DocumentWhereInput = { id };
    if (req.userRole === 'CUSTOMER') {
      where.userId = req.userId;
    }

    const existingDocument = await prisma.document.findFirst({
      where,
    });

    if (!existingDocument) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    const document = await prisma.document.update({
      where: { id },
      data: {
        name: name || existingDocument.name,
        type: type || existingDocument.type,
        fileUrl: fileUrl !== undefined ? fileUrl : existingDocument.fileUrl,
        status: status || existingDocument.status,
        version: version !== undefined ? parseInt(version.toString()) : existingDocument.version,
        visibility: visibility || existingDocument.visibility,
      },
    });

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.json({ message: 'Document updated successfully', document });

    // Log notification
    if (user) {
      await createNotification({
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: user.role,
        actorAvatar: user.profilePicture,
        action: 'edited',
        entityType: 'Document',
        entityName: document.name,
        visibility: (req.userRole === 'ADMIN' || req.userRole === 'SUPER_ADMIN') ? document.visibility : 'ADMIN',
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Get all documents for admin
export const getAllDocumentsAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const where: Prisma.DocumentWhereInput = {};
    
    if (req.userRole === 'ADMIN') {
      where.OR = [
        { visibility: { in: ['ADMIN', 'ALL'] } },
        { user: { role: 'CUSTOMER' } }
      ];
    } else if (req.userRole === 'SUPER_ADMIN') {
      // Super Admin sees everything
    }

    const documents = await prisma.document.findMany({
      where,
      include: {
        user: {
          select: {
            name: true,
            email: true,
            role: true,
            profilePicture: true,
          }
        }
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ documents });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Delete document
export const deleteDocument = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    // If admin, they can delete any document. If customer, only their own.
    const where: Prisma.DocumentWhereInput = { id };
    if (req.userRole === 'CUSTOMER') {
      where.userId = req.userId;
    }

    const existingDocument = await prisma.document.findFirst({
      where,
      include: { user: true }
    });

    if (!existingDocument) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    // Prevent deletion of Super Admin documents
    if (existingDocument.user.role === 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Super Admin documents cannot be deleted.' });
      return;
    }

    await prisma.document.delete({
      where: { id },
    });

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.json({ message: 'Document deleted successfully' });

    // Log notification
    if (user) {
      await createNotification({
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: user.role,
        actorAvatar: user.profilePicture,
        action: 'deleted',
        entityType: 'Document',
        entityName: existingDocument.name,
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Delete multiple documents (Admin only)
export const deleteMultipleDocuments = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { ids } = req.body;

    if (!ids || !Array.isArray(ids)) {
      res.status(400).json({ error: 'Invalid IDs provided' });
      return;
    }

    // Check for Super Admin documents in the bulk list
    const superAdminDocs = await prisma.document.findMany({
      where: {
        id: { in: ids },
        user: { role: 'SUPER_ADMIN' }
      }
    });

    if (superAdminDocs.length > 0) {
      res.status(403).json({ error: 'Some documents are created by Super Admin and cannot be deleted.' });
      return;
    }

    await prisma.document.deleteMany({
      where: {
        id: { in: ids }
      }
    });

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.json({ message: 'Documents deleted successfully' });

    // Log notification
    if (user) {
      await createNotification({
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: user.role,
        actorAvatar: user.profilePicture,
        action: 'deleted',
        entityType: 'Document',
        entityName: `${ids.length} documents`,
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};
