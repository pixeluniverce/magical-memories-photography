import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handle, HttpError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { faceConfigured, deleteCollection } from "@/lib/faces";

export const dynamic = "force-dynamic";

/** Biometric deletion for an entire event: removes the face collection and all face records. */
export const DELETE = handle<{ id: string }>(async (_req, { params }) => {
  await requireAdmin();
  const event = await prisma.event.findUnique({ where: { id: params.id } });
  if (!event) throw new HttpError(404, "Event not found");
  const count = await prisma.photoFace.count({ where: { eventId: event.id } });
  if (faceConfigured()) await deleteCollection(event.id);
  else if (count > 0) throw new HttpError(503, "Face recognition credentials are needed to delete remote face data");
  await prisma.$transaction([
    prisma.photoFace.deleteMany({ where: { eventId: event.id } }),
    prisma.photo.updateMany({ where: { eventId: event.id }, data: { faceStatus: "SKIPPED", faceError: null, faceAttempts: 0 } }),
    prisma.event.update({ where: { id: event.id }, data: { faceSearchEnabled: false } }),
    prisma.customerAccess.updateMany({ where: { eventId: event.id }, data: { biometricConsentAt: null } }),
  ]);
  return NextResponse.json({ ok: true, facesDeleted: count });
});
