import { PrismaClient, Role } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = 'admin2@example.com';
  const user = await prisma.user.update({
    where: { email },
    data: { role: Role.SUPER_ADMIN },
  });
}

main()
  .finally(async () => {
    await prisma.$disconnect();
  });
