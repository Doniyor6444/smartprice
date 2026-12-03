/**
 * Creates an administrator or resets an administrator's password:
 *   npm run admin:create -- <email> <password>
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';
import { newId } from '../common/ids';
import { hashPassword } from '../modules/auth/password';

async function main(): Promise<void> {
  const [emailArg, password] = process.argv.slice(2);
  if (!emailArg || !password || password.length < 8) throw new Error('Usage: npm run admin:create -- <email> <password of at least 8 characters>');
  const email = emailArg.trim().toLowerCase();
  const prisma = new PrismaClient();
  try {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && existing.role !== 'admin') throw new Error(`${email} is a seller account; choose another email for the administrator`);
    const passwordHash = await hashPassword(password);
    if (existing) {
      await prisma.user.update({ where: { id: existing.id }, data: { passwordHash } });
      await prisma.refreshToken.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } });
      console.log(`Password changed for administrator ${email}`);
    } else {
      await prisma.user.create({ data: { id: newId('usr'), email, name: 'Administrator', role: 'admin', passwordHash } });
      console.log(`Administrator ${email} created`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
