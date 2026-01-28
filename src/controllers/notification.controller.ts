import { Response } from 'express';
import prisma from '../config/prisma';
import { Prisma } from '@prisma/client';
import { AuthRequest } from '../middleware/auth.middleware';

export const getNotifications = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const skip = (page - 1) * limit;

    const userRole = req.userRole;

    let whereClause: Prisma.NotificationWhereInput = {};

    if (userRole === 'CUSTOMER') {
      whereClause = { visibility: 'ALL' };
    } else if (userRole === 'ADMIN') {
      whereClause = {
        visibility: { in: ['ADMIN', 'ALL'] },
      };
    }

    const notifications = await prisma.notification.findMany({
      where: whereClause,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    });

    const totalCount = await prisma.notification.count({ where: whereClause });

    res.json({
      notifications,
      pagination: {
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
        currentPage: page,
        limit,
      },
    });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};
