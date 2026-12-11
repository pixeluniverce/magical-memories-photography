import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson, HttpError, clientIp } from "@/lib/http";
import { need } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";
import { rateLimit } from "@/lib/ratelimit";
import { setAdminCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

const schema = z.object({
  setupToken: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(10, "must be at least 10 characters").max(200),
});

export const POST = handle(async (req) => {
  await rateLimit(`bootstrap:${clientIp(req)}`, 10, 900);
  const body = await readJson(req, schema);
  const expected = need("SETUP_TOKEN");
  if (expected.length < 16) throw new HttpError(503, "SETUP_TOKEN must be at least 16 characters");
  if (!safeEqual(body.setupToken, expected)) throw new HttpError(403, "Setup token is incorrect");
  if ((await prisma.admin.count()) > 0) throw new HttpError(409, "An admin account already exists. Sign in instead.");
  const admin = await prisma.admin.create({
    data: { name: body.name, email: body.email, passwordHash: await bcrypt.hash(body.password, 12) },
  });
  const res = NextResponse.json({ ok: true, admin: { id: admin.id, email: admin.email, name: admin.name } });
  await setAdminCookie(res, admin.id);
  return res;
});
