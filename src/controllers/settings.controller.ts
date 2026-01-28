import { Response } from 'express';
import prisma from '../config/prisma';
import { AuthRequest } from '../middleware/auth.middleware';

export const getSettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    let settings = await prisma.settings.findFirst();
    
    if (!settings) {
      // Create default settings if none exist
      settings = await prisma.settings.create({
        data: {
          monthlySellTarget: 3000
        }
      });
    }

    res.json(settings);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const updateSettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { monthlySellTarget } = req.body;

    if (monthlySellTarget === undefined || typeof monthlySellTarget !== 'number') {
      res.status(400).json({ error: 'Invalid monthly sell target' });
      return;
    }

    const settings = await prisma.settings.findFirst();

    let updatedSettings;
    if (settings) {
      updatedSettings = await prisma.settings.update({
        where: { id: settings.id },
        data: { monthlySellTarget }
      });
    } else {
      updatedSettings = await prisma.settings.create({
        data: { monthlySellTarget }
      });
    }

    res.json(updatedSettings);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};
