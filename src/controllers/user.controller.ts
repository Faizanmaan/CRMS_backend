import { Response } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../config/prisma';
import { Role } from '@prisma/client';
import { AuthRequest } from '../middleware/auth.middleware';
import { createNotification } from '../utils/notification.utils';

// Get all users (super admin only)
export const getAllUsers = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ users });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Get all admins (super admin only)
export const getAllAdmins = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const admins = await prisma.user.findMany({
      where: { role: Role.ADMIN },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ users: admins });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Get all customers (admin and super admin)
export const getAllCustomers = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const customers = await prisma.user.findMany({
      where: { role: Role.CUSTOMER },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        profilePicture: true,
        phoneNumber: true,
        country: true,
        city: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ users: customers });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Create admin (super admin only)
export const createAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { email, password, name } = req.body;

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      res.status(400).json({ error: 'User already exists' });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const admin = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        name: name || null,
        role: Role.ADMIN,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    });

    const actor = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.status(201).json({ message: 'Admin created successfully', user: admin });

    // Log notification
    if (actor) {
      await createNotification({
        actorId: actor.id,
        actorName: actor.name || actor.email,
        actorRole: actor.role,
        actorAvatar: actor.profilePicture,
        action: 'added',
        entityType: 'Admin',
        entityName: admin.name || admin.email,
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Create customer (admin and super admin)
export const createCustomer = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { email, password, name } = req.body;

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      res.status(400).json({ error: 'User already exists' });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const customer = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        name: name || null,
        role: Role.CUSTOMER,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    });

    const actor = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.status(201).json({ message: 'Customer created successfully', user: customer });

    // Log notification
    if (actor) {
      await createNotification({
        actorId: actor.id,
        actorName: actor.name || actor.email,
        actorRole: actor.role,
        actorAvatar: actor.profilePicture,
        action: 'added',
        entityType: 'Customer',
        entityName: customer.name || customer.email,
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Delete admin (super admin only)
export const deleteAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const admin = await prisma.user.findUnique({
      where: { id },
    });

    if (!admin) {
      res.status(404).json({ error: 'Admin not found' });
      return;
    }

    if (admin.role !== Role.ADMIN) {
      res.status(400).json({ error: 'User is not an admin' });
      return;
    }

    await prisma.user.delete({
      where: { id },
    });

    const actor = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.json({ message: 'Admin deleted successfully' });

    // Log notification
    if (actor) {
      await createNotification({
        actorId: actor.id,
        actorName: actor.name || actor.email,
        actorRole: actor.role,
        actorAvatar: actor.profilePicture,
        action: 'deleted',
        entityType: 'Admin',
        entityName: admin.name || admin.email,
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Delete customer (admin and super admin)
export const deleteCustomer = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const customer = await prisma.user.findUnique({
      where: { id },
    });

    if (!customer) {
      res.status(404).json({ error: 'Customer not found' });
      return;
    }

    if (customer.role !== Role.CUSTOMER) {
      res.status(400).json({ error: 'User is not a customer' });
      return;
    }

    await prisma.user.delete({
      where: { id },
    });

    const actor = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.json({ message: 'Customer deleted successfully' });

    // Log notification
    if (actor) {
      await createNotification({
        actorId: actor.id,
        actorName: actor.name || actor.email,
        actorRole: actor.role,
        actorAvatar: actor.profilePicture,
        action: 'deleted',
        entityType: 'Customer',
        entityName: customer.name || customer.email,
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};
