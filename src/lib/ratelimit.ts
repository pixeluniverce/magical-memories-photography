import { prisma } from "./db";
import { HttpError } from "./http";

/** Fixed-window rate limiter stored in Neon (works across serverless instances). */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<void> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowSec * 1000);
  const row = await prisma.rateLimit.findUnique({ where: { key } });
  if (!row || row.resetAt < now) {
    await prisma.rateLimit.upsert({ where: { key }, create: { key, count: 1, resetAt }, update: { count: 1, resetAt } });
    return;
  }
  if (row.count >= limit) {
    const mins = Math.max(1, Math.ceil((row.resetAt.getTime() - now.getTime()) / 60000));
    throw new HttpError(429, `Too many attempts. Try again in ${mins} minute${mins > 1 ? "s" : ""}.`);
  }
  await prisma.rateLimit.update({ where: { key }, data: { count: { increment: 1 } } });
}
