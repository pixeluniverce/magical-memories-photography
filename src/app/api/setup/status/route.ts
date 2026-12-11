import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handle } from "@/lib/http";
import { present, R2_VARS, FACE_VARS, OTP_VARS } from "@/lib/env";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  let adminExists: boolean | null = null;
  let database: "ok" | "unreachable" = "ok";
  try {
    adminExists = (await prisma.admin.count()) > 0;
  } catch {
    database = "unreachable";
  }
  return NextResponse.json({
    adminExists,
    database,
    env: {
      database: present("DATABASE_URL", "DIRECT_URL"),
      authSecret: (process.env.AUTH_SECRET?.length ?? 0) >= 32,
      setupToken: (process.env.SETUP_TOKEN?.length ?? 0) >= 16,
      r2: present(...R2_VARS),
      face: present(...FACE_VARS),
      otp: present(...OTP_VARS),
    },
  });
});
