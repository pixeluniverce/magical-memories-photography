import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson, HttpError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { faceConfigured, deleteCollection } from "@/lib/faces";
import { r2Configured, deletePrefix, objectKeys } from "@/lib/r2";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type P = { id: string };

async function load(id: string) {
  const e = await prisma.event.findUnique({ where: { id } });
  if (!e) throw new HttpError(404, "Event not found");
  return e;
}

export const GET = handle<P>(async (_req, { params }) => {
  await requireAdmin();
  const e = await load(params.id);
  const [byStatus, byFace, storage, faceCount, customers] = await Promise.all([
    prisma.photo.groupBy({ by: ["status"], where: { eventId: e.id }, _count: { _all: true } }),
    prisma.photo.groupBy({ by: ["faceStatus"], where: { eventId: e.id, status: "READY" }, _count: { _all: true } }),
    prisma.photo.aggregate({ where: { eventId: e.id }, _sum: { storageBytes: true } }),
    prisma.photoFace.count({ where: { eventId: e.id } }),
    prisma.customerAccess.count({ where: { eventId: e.id, verifiedAt: { not: null } } }),
  ]);
  return NextResponse.json({
    event: {
      id: e.id,
      name: e.name,
      slug: e.slug,
      eventDate: e.eventDate,
      isPublished: e.isPublished,
      faceSearchEnabled: e.faceSearchEnabled,
      hasPin: !!e.pinHash,
    },
    photoCounts: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
    faceCounts: Object.fromEntries(byFace.map((r) => [r.faceStatus, r._count._all])),
    storageBytes: storage._sum.storageBytes ?? 0,
    faceCount,
    customers,
    services: { face: faceConfigured(), r2: r2Configured() },
  });
});

const patchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  isPublished: z.boolean().optional(),
  faceSearchEnabled: z.boolean().optional(),
  pin: z.string().regex(/^\d{4,8}$/, "must be 4-8 digits").nullable().optional(),
});

export const PATCH = handle<P>(async (req, { params }) => {
  await requireAdmin();
  const e = await load(params.id);
  const b = await readJson(req, patchSchema);
  await prisma.event.update({
    where: { id: e.id },
    data: {
      name: b.name,
      eventDate: b.eventDate === undefined ? undefined : b.eventDate ? new Date(`${b.eventDate}T00:00:00Z`) : null,
      isPublished: b.isPublished,
      faceSearchEnabled: b.faceSearchEnabled,
      pinHash: b.pin === undefined ? undefined : b.pin ? await bcrypt.hash(b.pin, 10) : null,
    },
  });
  if (b.faceSearchEnabled === true && !e.faceSearchEnabled) {
    await prisma.photo.updateMany({ where: { eventId: e.id, status: "READY", faceStatus: "SKIPPED" }, data: { faceStatus: "PENDING" } });
  }
  return NextResponse.json({ ok: true });
});

/** Secure deletion: R2 objects, the event's face collection, then all database rows (cascade). */
export const DELETE = handle<P>(async (_req, { params }) => {
  await requireAdmin();
  const e = await load(params.id);
  const [photos, faces] = await Promise.all([
    prisma.photo.count({ where: { eventId: e.id } }),
    prisma.photoFace.count({ where: { eventId: e.id } }),
  ]);
  if (faces > 0 && !faceConfigured()) throw new HttpError(503, "Face recognition credentials are needed to delete this event's face data");
  if (photos > 0 && !r2Configured()) throw new HttpError(503, "R2 credentials are needed to delete this event's photos");
  if (faceConfigured()) await deleteCollection(e.id);
  const removed = r2Configured() ? await deletePrefix(objectKeys.prefix(e.id)) : 0;
  await prisma.event.delete({ where: { id: e.id } });
  return NextResponse.json({ ok: true, objectsDeleted: removed });
});
