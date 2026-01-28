import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../config/prisma';
import type { Role } from '@prisma/client';

export interface AuthRequest extends Request {
  userId?: string;
  userRole?: Role;
}

export const authMiddleware = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Access denied. No token provided.' });
      return;
    }

    const token = authHeader.split(' ')[1];
    const secret = process.env.JWT_SECRET || 'fallback-secret';
    
    const decoded = jwt.verify(token, secret) as { userId: string; role?: Role };
    req.userId = decoded.userId;

    // Fetch user from database to get current role
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { role: true }
    });

    if (!user) {
      res.status(401).json({ error: 'User not found.' });
      return;
    }

    req.userRole = user.role;
    
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token.' });
  }
};
