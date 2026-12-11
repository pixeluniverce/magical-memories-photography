import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handle, HttpError } from "@/lib/http";
import { getCustomer } from "@/lib/auth";
import { otpConfigured } from "@/lib/otp";
import { faceConfigured } from "@/lib/faces";

export const dynamic = "force-dynamic";

export const GET = handle(async (req) => {
  const code = new URL(req.url).searchParams.get("code")?.trim().toLowerCase();
  if (!code) throw new HttpError(400, "Event code is required");
  const event = await prisma.event.findUnique({ where: { slug: code } });
  if (!event || !event.isPublished) throw new HttpError(404, "We couldn't find a gallery with that code");
  const c = await getCustomer();
  const authenticated = c?.eventId === event.id;
  return NextResponse.json({
    event: {
      name: event.name,
      eventDate: event.eventDate,
      needsPin: !!event.pinHash,
      faceSearch: event.faceSearchEnabled && faceConfigured(),
    },
    authenticated,
    consent: authenticated ? c!.consent : false,
    otpReady: otpConfigured(),
  });
});
