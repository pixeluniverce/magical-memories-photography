import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson, HttpError } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { normalizePhone, checkOtp } from "@/lib/otp";
import { setCustomerCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";
const schema = z.object({ code: z.string().min(1).max(80), phone: z.string().min(6).max(20), otp: z.string().regex(/^\d{4,10}$/) });

export const POST = handle(async (req) => {
  const b = await readJson(req, schema);
  const event = await prisma.event.findUnique({ where: { slug: b.code.trim().toLowerCase() } });
  if (!event || !event.isPublished) throw new HttpError(404, "Gallery not found");
  const phone = normalizePhone(b.phone);
  await rateLimit(`otp-check:${phone}`, 10, 900);
  if (!(await checkOtp(phone, b.otp))) throw new HttpError(401, "That code is incorrect or has expired");
  const access = await prisma.customerAccess.upsert({
    where: { eventId_phone: { eventId: event.id, phone } },
    create: { eventId: event.id, phone, verifiedAt: new Date(), lastSeenAt: new Date() },
    update: { verifiedAt: new Date(), lastSeenAt: new Date() },
  });
  const res = NextResponse.json({ ok: true });
  await setCustomerCookie(res, event.id, access.id);
  return res;
});
