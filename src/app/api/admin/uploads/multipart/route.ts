import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson, HttpError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { presignPart, completeMultipart, abortMultipart } from "@/lib/r2";

export const dynamic = "force-dynamic";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("parts"), photoId: z.string(), partNumbers: z.array(z.number().int().min(1).max(10000)).min(1).max(100) }),
  z.object({
    action: z.literal("complete"),
    photoId: z.string(),
    parts: z.array(z.object({ PartNumber: z.number().int().min(1).max(10000), ETag: z.string().min(1) })).min(1).max(10000),
  }),
  z.object({ action: z.literal("abort"), photoId: z.string() }),
]);

export const POST = handle(async (req) => {
  await requireAdmin();
  const b = await readJson(req, schema);
  const photo = await prisma.photo.findUnique({ where: { id: b.photoId } });
  if (!photo || !photo.uploadId || photo.status !== "UPLOADING") throw new HttpError(404, "No multipart upload in progress for this photo");

  if (b.action === "parts") {
    const entries = await Promise.all(b.partNumbers.map(async (n) => [n, await presignPart(photo.originalKey, photo.uploadId!, n)] as const));
    return NextResponse.json({ urls: Object.fromEntries(entries) });
  }
  if (b.action === "complete") {
    await completeMultipart(photo.originalKey, photo.uploadId, b.parts);
    await prisma.photo.update({ where: { id: photo.id }, data: { uploadId: null } });
    return NextResponse.json({ ok: true });
  }
  await abortMultipart(photo.originalKey, photo.uploadId);
  await prisma.photo.update({ where: { id: photo.id }, data: { uploadId: null, status: "FAILED" } });
  return NextResponse.json({ ok: true });
});
