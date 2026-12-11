import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson, HttpError, errMessage } from "@/lib/http";
import { getAdmin } from "@/lib/auth";
import { safeEqual } from "@/lib/crypto";
import { present, R2_VARS } from "@/lib/env";
import { r2Configured, headBucket, presignPut, headObject, deleteKeys, ensureCors } from "@/lib/r2";
import { faceConfigured, pingFaces } from "@/lib/faces";
import { otpConfigured, pingOtp } from "@/lib/otp";

export const dynamic = "force-dynamic";

type Status = "connected" | "not_configured" | "config_required" | "failed";
const out = (status: Status, message: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ status, message, ...extra });

async function authorize(req: Request) {
  if (await getAdmin()) return;
  let admins = 0;
  try {
    admins = await prisma.admin.count();
  } catch {
    admins = 0; // database not ready yet: allow setup-token holder to diagnose
  }
  const token = req.headers.get("x-setup-token");
  const expected = process.env.SETUP_TOKEN;
  if (admins === 0 && token && expected && expected.length >= 16 && safeEqual(token, expected)) return;
  throw new HttpError(401, "Sign in as admin (or, before the first admin exists, enter the setup token)");
}

const schema = z.object({
  service: z.enum(["database", "schema", "r2_credentials", "r2_bucket", "r2_cors", "upload_presign", "upload_verify", "face", "otp", "auth"]),
  key: z.string().regex(/^system\/healthcheck\/[a-f0-9-]+\.jpg$/).optional(),
});

export const POST = handle(async (req) => {
  await authorize(req);
  const { service, key } = await readJson(req, schema);
  try {
    switch (service) {
      case "database": {
        if (!present("DATABASE_URL", "DIRECT_URL")) return out("not_configured", "Set DATABASE_URL and DIRECT_URL");
        await prisma.$queryRaw`SELECT 1`;
        return out("connected", "Neon PostgreSQL is reachable");
      }
      case "schema": {
        const rows = await prisma.$queryRaw<{ t: string | null }[]>`SELECT to_regclass('public."_prisma_migrations"')::text AS t`;
        if (!rows[0]?.t) return out("config_required", "Migrations have not run. They run automatically during the Vercel build (prisma migrate deploy).");
        const m = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
        const ev = await prisma.$queryRaw<{ t: string | null }[]>`SELECT to_regclass('public."Event"')::text AS t`;
        if (!ev[0]?.t) return out("config_required", "Tables are missing. Run the migration again (redeploy).");
        return out("connected", `${m[0]?.n ?? 0} migration(s) applied`);
      }
      case "r2_credentials": {
        if (!r2Configured()) {
          const missing = R2_VARS.filter((v) => !process.env[v]?.trim());
          return out("not_configured", `Missing: ${missing.join(", ")}`);
        }
        if (!/^[a-f0-9]{32}$/i.test(process.env.CLOUDFLARE_ACCOUNT_ID!.trim()))
          return out("config_required", "CLOUDFLARE_ACCOUNT_ID should be a 32-character hex ID");
        return out("connected", "All R2 variables are set");
      }
      case "r2_bucket": {
        if (!r2Configured()) return out("not_configured", "Set the R2 variables first");
        await headBucket();
        return out("connected", `Bucket "${process.env.CLOUDFLARE_R2_BUCKET_NAME}" is accessible`);
      }
      case "r2_cors": {
        if (!r2Configured()) return out("not_configured", "Set the R2 variables first");
        const origin = req.headers.get("origin") || new URL(req.url).origin;
        const r = await ensureCors(origin);
        return out("connected", r === "already" ? `CORS already allows ${origin}` : `CORS rule added for ${origin}`);
      }
      case "upload_presign": {
        if (!r2Configured()) return out("not_configured", "Set the R2 variables first");
        const k = `system/healthcheck/${randomUUID()}.jpg`;
        return out("connected", "Presigned", { url: await presignPut(k, "image/jpeg", 300), key: k });
      }
      case "upload_verify": {
        if (!key) throw new HttpError(400, "key is required");
        const h = await headObject(key);
        if (!h) return out("failed", "The browser upload did not reach R2");
        await deleteKeys([key]);
        return out("connected", `Browser → R2 upload works (${h.size} bytes, test file deleted)`);
      }
      case "face": {
        if (!faceConfigured()) return out("not_configured", "Set AWS_REKOGNITION_REGION, AWS_REKOGNITION_ACCESS_KEY_ID, AWS_REKOGNITION_SECRET_ACCESS_KEY");
        await pingFaces();
        return out("connected", `AWS Rekognition reachable in ${process.env.AWS_REKOGNITION_REGION}`);
      }
      case "otp": {
        if (!otpConfigured()) return out("not_configured", "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID");
        const name = await pingOtp();
        return out("connected", `Twilio Verify service "${name}" is reachable`);
      }
      case "auth": {
        if ((process.env.AUTH_SECRET?.length ?? 0) < 32) return out("config_required", "AUTH_SECRET must be at least 32 characters");
        if ((process.env.SETUP_TOKEN?.length ?? 0) < 16) return out("config_required", "SETUP_TOKEN must be at least 16 characters");
        const n = await prisma.admin.count();
        if (!n) return out("config_required", "Create the first admin account");
        return out("connected", `${n} admin account(s); sessions are signed`);
      }
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    return out("failed", errMessage(e));
  }
});
