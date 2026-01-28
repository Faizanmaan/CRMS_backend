import prisma from '../config/prisma';
import { Role, Visibility } from '@prisma/client';

interface NotificationData {
  actorId: string;
  actorName: string;
  actorRole: Role;
  actorAvatar?: string | null;
  action: string;
  entityType: string;
  entityName?: string | null;
  details?: string | null;
  visibility?: Visibility;
}

export const createNotification = async (data: NotificationData) => {
  try {
    await prisma.notification.create({
      data: {
        actorId: data.actorId,
        actorName: data.actorName,
        actorRole: data.actorRole,
        actorAvatar: data.actorAvatar,
        action: data.action,
        entityType: data.entityType,
        entityName: data.entityName,
        details: data.details,
        visibility: data.visibility || 'ADMIN',
      },
    });
  } catch (error) {
  }
};
