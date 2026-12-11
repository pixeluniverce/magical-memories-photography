import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson, HttpError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { objectKeys, presignPut, createMultipart, abortMultipart } from "@/lib/r2";

export const dynamic = "force-dynamic";

const MAX_BYTES = 500 * 1024 * 1024;
const MULTIPART_THRESHOLD = 20 * 1024 * 1024;
const PART_SIZE = 10 * 1024 * 1024;

const schema = z.object({
  eventId: z.string().min(1),
  fileName: z.string().min(1).max(255),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  size: z.number().int().positive().max(MAX_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

/** Large files never pass through Vercel: this returns presigned URLs for direct browser → R2 uploads. */
export const POST = handle(async (req) => {
  await requireAdmin();
  const b = await readJson(req, schema);
  const event = await prisma.event.findUnique({ where: { id: b.eventId }, select: { id: true } });
  if (!event) throw new HttpError(404, "Event not found");

  const existing = await prisma.photo.findUnique({ where: { eventId_sha256: { eventId: event.id, sha256: b.sha256 } } });
  if (existing?.status === "READY") return NextResponse.json({ duplicate: true, photoId: existing.id });

  const id = existing?.id ?? randomUUID();
  const originalKey = objectKeys.original(event.id, id, b.contentType);
  const previewKey = objectKeys.preview(event.id, id);
  const thumbKey = objectKeys.thumb(event.id, id);

  if (existing?.uploadId) await abortMultipart(existing.originalKey, existing.uploadId);

  const multipart = b.size > MULTIPART_THRESHOLD;
  const uploadId = multipart ? await createMultipart(originalKey, b.contentType) : null;

  const data = {
    fileName: b.fileName,
    contentType: b.contentType,
    sizeBytes: b.size,
    width: b.width ?? null,
    height: b.height ?? null,
    originalKey,
    previewKey,
    thumbKey,
    status: "UPLOADING" as const,
    uploadId,
  };
  if (existing) await prisma.photo.update({ where: { id }, data });
  else await prisma.photo.create({ data: { id, eventId: event.id, sha256: b.sha256, ...data } });

  const [previewUrl, thumbUrl] = await Promise.all([presignPut(previewKey, "image/jpeg"), presignPut(thumbKey, "image/jpeg")]);
  const original = multipart
    ? { mode: "multipart" as const, partSize: PART_SIZE, partCount: Math.ceil(b.size / PART_SIZE) }
    : { mode: "single" as const, url: await presignPut(originalKey, b.contentType) };

  return NextResponse.json({ duplicate: false, photoId: id, previewUrl, thumbUrl, original });
});
