import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson, HttpError, clientIp } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { setAdminCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";
const schema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200) });

export const POST = handle(async (req) => {
  await rateLimit(`admin-login:${clientIp(req)}`, 10, 900);
  const { email, password } = await readJson(req, schema);
  const admin = await prisma.admin.findUnique({ where: { email } });
  const ok = admin ? await bcrypt.compare(password, admin.passwordHash) : await bcrypt.compare(password, "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva");
  if (!admin || !ok) throw new HttpError(401, "Email or password is incorrect");
  const res = NextResponse.json({ ok: true });
  await setAdminCookie(res, admin.id);
  return res;
});
