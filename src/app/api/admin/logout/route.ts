import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { clearCookie } from "@/lib/auth";
import { ADMIN_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";
export const POST = handle(async () => {
  const res = NextResponse.json({ ok: true });
  clearCookie(res, ADMIN_COOKIE);
  return res;
});
