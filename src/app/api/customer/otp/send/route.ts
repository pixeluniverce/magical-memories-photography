import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson, HttpError, clientIp } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { normalizePhone, sendOtp } from "@/lib/otp";

export const dynamic = "force-dynamic";
const schema = z.object({ code: z.string().min(1).max(80), phone: z.string().min(6).max(20), pin: z.string().max(8).optional() });

export const POST = handle(async (req) => {
  const b = await readJson(req, schema);
  await rateLimit(`otp-ip:${clientIp(req)}`, 20, 3600);
  const event = await prisma.event.findUnique({ where: { slug: b.code.trim().toLowerCase() } });
  if (!event || !event.isPublished) throw new HttpError(404, "Gallery not found");
  if (event.pinHash && !(b.pin && (await bcrypt.compare(b.pin, event.pinHash)))) {
    await rateLimit(`pin:${event.id}:${clientIp(req)}`, 10, 900);
    throw new HttpError(403, "The event PIN is incorrect");
  }
  const phone = normalizePhone(b.phone);
  await rateLimit(`otp-phone:${phone}`, 5, 3600);
  await sendOtp(phone);
  return NextResponse.json({ ok: true, phone });
});
