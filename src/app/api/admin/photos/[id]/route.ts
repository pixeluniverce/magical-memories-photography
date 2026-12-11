import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handle, HttpError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { presignGet, deleteKeys, abortMultipart } from "@/lib/r2";
import { faceConfigured, deleteFaceIds } from "@/lib/faces";

export const dynamic = "force-dynamic";
type P = { id: string };

/** Admin download of the original (redirects to a short-lived signed URL). */
export const GET = handle<P>(async (_req, { params }) => {
  await requireAdmin();
  const photo = await prisma.photo.findUnique({ where: { id: params.id } });
  if (!photo || photo.status !== "READY") throw new HttpError(404, "Photo not found");
  return NextResponse.redirect(await presignGet(photo.originalKey, 300, photo.fileName), 302);
});

export const DELETE = handle<P>(async (_req, { params }) => {
  await requireAdmin();
  const photo = await prisma.photo.findUnique({ where: { id: params.id }, include: { faces: { select: { externalFaceId: true } } } });
  if (!photo) throw new HttpError(404, "Photo not found");
  if (photo.faces.length) {
    if (!faceConfigured()) throw new HttpError(503, "Face recognition credentials are needed to delete this photo's face data");
    await deleteFaceIds(photo.eventId, photo.faces.map((f) => f.externalFaceId));
  }
  if (photo.uploadId) await abortMultipart(photo.originalKey, photo.uploadId);
  await deleteKeys([photo.originalKey, photo.previewKey, photo.thumbKey]);
  await prisma.photo.delete({ where: { id: photo.id } });
  return NextResponse.json({ ok: true });
});
