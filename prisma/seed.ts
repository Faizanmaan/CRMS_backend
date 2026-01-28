import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {

  // Create 2 Super Admins
  const superAdmins = [
    {
      email: 'superadmin1@crms.com',
      password: 'SuperAdmin123!',
      name: 'Super Admin 1',
      role: Role.SUPER_ADMIN,
    },
    {
      email: 'superadmin2@crms.com',
      password: 'SuperAdmin123!',
      name: 'Super Admin 2',
      role: Role.SUPER_ADMIN,
    },
  ];

  for (const admin of superAdmins) {
    const existingUser = await prisma.user.findUnique({
      where: { email: admin.email },
    });

    if (!existingUser) {
      const hashedPassword = await bcrypt.hash(admin.password, 12);
      await prisma.user.create({
        data: {
          email: admin.email,
          password: hashedPassword,
          name: admin.name,
          role: admin.role,
        },
      });
    } else {
    }
  }

  const visitors = [];
  for (let i = 59; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    date.setHours(0, 0, 0, 0);

    visitors.push({
      count: Math.floor(Math.random() * 15000) + 5000,
      date: date,
    });
  }

  await prisma.visitor.deleteMany({});
  await prisma.visitor.createMany({
    data: visitors,
  });
  await prisma.purchaseSource.deleteMany({});
  await prisma.purchaseSource.createMany({
    data: [
      { source: 'Social Media', count: 490 },
      { source: 'Direct Search', count: 350 },
      { source: 'Others', count: 160 },
    ],
  });

}

main()
  .catch((e) => {
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
