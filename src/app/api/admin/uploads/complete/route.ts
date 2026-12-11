import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson, HttpError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { headObject } from "@/lib/r2";

export const dynamic = "force-dynamic";

/** Verifies all three objects really exist in R2 before marking the photo ready. */
export const POST = handle(async (req) => {
  await requireAdmin();
  const { photoId } = await readJson(req, z.object({ photoId: z.string() }));
  const photo = await prisma.photo.findUnique({ where: { id: photoId }, include: { event: { select: { faceSearchEnabled: true } } } });
  if (!photo) throw new HttpError(404, "Photo not found");
  if (photo.status === "READY") return NextResponse.json({ ok: true });
  if (photo.uploadId) throw new HttpError(409, "Multipart upload has not been completed");
  const [o, p, t] = await Promise.all([headObject(photo.originalKey), headObject(photo.previewKey), headObject(photo.thumbKey)]);
  if (!o || !p || !t) {
    await prisma.photo.update({ where: { id: photo.id }, data: { status: "FAILED" } });
    throw new HttpError(400, "Upload incomplete: one or more files did not reach R2");
  }
  await prisma.photo.update({
    where: { id: photo.id },
    data: {
      status: "READY",
      sizeBytes: o.size,
      storageBytes: o.size + p.size + t.size,
      faceStatus: photo.event.faceSearchEnabled ? "PENDING" : "SKIPPED",
    },
  });
  return NextResponse.json({ ok: true });
});
