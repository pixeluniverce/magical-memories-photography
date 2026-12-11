import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { makeSlug } from "@/lib/crypto";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  await requireAdmin();
  const [events, stats] = await Promise.all([
    prisma.event.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.photo.groupBy({ by: ["eventId"], where: { status: "READY" }, _count: { _all: true }, _sum: { storageBytes: true } }),
  ]);
  const byId = new Map(stats.map((s) => [s.eventId, s]));
  return NextResponse.json({
    events: events.map((e) => ({
      id: e.id,
      name: e.name,
      slug: e.slug,
      eventDate: e.eventDate,
      isPublished: e.isPublished,
      faceSearchEnabled: e.faceSearchEnabled,
      hasPin: !!e.pinHash,
      photoCount: byId.get(e.id)?._count._all ?? 0,
      storageBytes: byId.get(e.id)?._sum.storageBytes ?? 0,
      createdAt: e.createdAt,
    })),
    totalStorageBytes: stats.reduce((a, s) => a + (s._sum.storageBytes ?? 0), 0),
  });
});

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  pin: z.string().regex(/^\d{4,8}$/, "must be 4-8 digits").nullable().optional(),
});

export const POST = handle(async (req) => {
  await requireAdmin();
  const body = await readJson(req, createSchema);
  const pinHash = body.pin ? await bcrypt.hash(body.pin, 10) : null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const event = await prisma.event.create({
        data: {
          name: body.name,
          slug: makeSlug(body.name),
          eventDate: body.eventDate ? new Date(`${body.eventDate}T00:00:00Z`) : null,
          pinHash,
        },
      });
      return NextResponse.json({ event: { id: event.id, slug: event.slug } }, { status: 201 });
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002" || attempt === 2) throw e;
    }
  }
  throw new Error("unreachable");
});
