import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, readJson, HttpError } from "@/lib/http";
import { requireCustomer } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { faceConfigured, searchFaces } from "@/lib/faces";
import { signPhoto, photoSelect } from "@/lib/photos";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const schema = z.object({ image: z.string().min(100).max(6_000_000), consent: z.literal(true) });

/** Event-scoped selfie search. The selfie is processed in memory and never stored. */
export const POST = handle(async (req) => {
  const c = await requireCustomer();
  const body = await readJson(req, schema);
  const event = await prisma.event.findUnique({ where: { id: c.eventId } });
  if (!event?.faceSearchEnabled) throw new HttpError(400, "Face search is not available for this event");
  if (!faceConfigured()) throw new HttpError(503, "Face search is not configured yet");
  await rateLimit(`search:${c.customerId}`, 30, 3600);

  const bytes = Buffer.from(body.image, "base64");
  if (bytes.length > 4.5 * 1024 * 1024) throw new HttpError(413, "Selfie is too large");

  if (!c.consent) await prisma.customerAccess.update({ where: { id: c.customerId }, data: { biometricConsentAt: new Date() } });

  const matches = await searchFaces(event.id, bytes);
  if (!matches.length) return NextResponse.json({ photos: [] });
  const score = new Map(matches.map((m) => [m.photoId, m.similarity]));
  const rows = await prisma.photo.findMany({
    where: { id: { in: matches.map((m) => m.photoId) }, eventId: event.id, status: "READY" },
    select: photoSelect,
  });
  rows.sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0));
  return NextResponse.json({ photos: await Promise.all(rows.map(signPhoto)) });
});
