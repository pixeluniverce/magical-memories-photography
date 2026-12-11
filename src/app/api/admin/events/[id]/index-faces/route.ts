import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson, HttpError, errMessage } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { getBytes } from "@/lib/r2";
import { faceConfigured, ensureCollection, indexFaces } from "@/lib/faces";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BATCH = 6; // controlled batch per request; the admin UI calls repeatedly until done
const MAX_ATTEMPTS = 5;

export const POST = handle<{ id: string }>(async (req, { params }) => {
  await requireAdmin();
  const { retryFailed } = await readJson(req, z.object({ retryFailed: z.boolean().optional() }));
  const event = await prisma.event.findUnique({ where: { id: params.id } });
  if (!event) throw new HttpError(404, "Event not found");
  if (!event.faceSearchEnabled) throw new HttpError(400, "Face search is turned off for this event");
  if (!faceConfigured()) throw new HttpError(503, "Face recognition is not configured");

  // Release claims left behind by a function that timed out.
  await prisma.photo.updateMany({
    where: { eventId: event.id, faceStatus: "PROCESSING", faceUpdatedAt: { lt: new Date(Date.now() - 5 * 60_000) } },
    data: { faceStatus: "PENDING" },
  });
  if (retryFailed) {
    await prisma.photo.updateMany({
      where: { eventId: event.id, status: "READY", faceStatus: "FAILED", faceAttempts: { lt: MAX_ATTEMPTS } },
      data: { faceStatus: "PENDING" },
    });
  }

  await ensureCollection(event.id);

  const candidates = await prisma.photo.findMany({
    where: { eventId: event.id, status: "READY", faceStatus: "PENDING" },
    select: { id: true, previewKey: true },
    orderBy: { createdAt: "asc" },
    take: BATCH,
  });
  const claimed: typeof candidates = [];
  for (const c of candidates) {
    const r = await prisma.photo.updateMany({
      where: { id: c.id, faceStatus: "PENDING" },
      data: { faceStatus: "PROCESSING", faceUpdatedAt: new Date() },
    });
    if (r.count) claimed.push(c);
  }

  let indexed = 0;
  let failed = 0;
  await Promise.all(
    claimed.map(async (p) => {
      try {
        const bytes = await getBytes(p.previewKey); // ~1600px JPEG, well under Rekognition's 5 MB limit
        const faces = await indexFaces(event.id, p.id, bytes);
        await prisma.$transaction([
          prisma.photoFace.deleteMany({ where: { photoId: p.id } }),
          prisma.photoFace.createMany({
            data: faces.map((f) => ({
              photoId: p.id,
              eventId: event.id,
              externalFaceId: f.faceId,
              boundingBox: f.box ?? undefined,
              confidence: f.confidence,
            })),
            skipDuplicates: true,
          }),
          prisma.photo.update({
            where: { id: p.id },
            data: {
              faceStatus: faces.length ? "INDEXED" : "NO_FACES",
              faceError: null,
              faceAttempts: { increment: 1 },
              faceUpdatedAt: new Date(),
            },
          }),
        ]);
        indexed++;
      } catch (e) {
        failed++;
        await prisma.photo
          .update({
            where: { id: p.id },
            data: { faceStatus: "FAILED", faceError: errMessage(e).slice(0, 500), faceAttempts: { increment: 1 }, faceUpdatedAt: new Date() },
          })
          .catch(() => undefined);
      }
    }),
  );

  const remaining = await prisma.photo.count({
    where: { eventId: event.id, status: "READY", faceStatus: { in: ["PENDING", "PROCESSING"] } },
  });
  return NextResponse.json({ processed: claimed.length, indexed, failed, remaining });
});
