import { Response, NextFunction } from 'express';
import { Role } from '@prisma/client';
import { AuthRequest } from './auth.middleware';

/**
 * Middleware to restrict access to specific roles
 */
export const requireRole = (...allowedRoles: Role[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.userRole) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!allowedRoles.includes(req.userRole)) {
      res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
      return;
    }

    next();
  };
};

/**
 * Middleware to restrict access to Super Admins only
 */
export const requireSuperAdmin = () => requireRole(Role.SUPER_ADMIN);

/**
 * Middleware to restrict access to Super Admins and Admins
 */
export const requireAdmin = () => requireRole(Role.SUPER_ADMIN, Role.ADMIN);

/**
 * Middleware to restrict access to customers only
 */
export const requireCustomer = () => requireRole(Role.CUSTOMER);
