import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handle, HttpError } from "@/lib/http";
import { requireCustomer } from "@/lib/auth";
import { presignGet } from "@/lib/r2";

export const dynamic = "force-dynamic";

export const GET = handle(async (req) => {
  const c = await requireCustomer();
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "Photo id is required");
  const photo = await prisma.photo.findFirst({ where: { id, eventId: c.eventId, status: "READY" } });
  if (!photo) throw new HttpError(404, "Photo not found");
  return NextResponse.redirect(await presignGet(photo.originalKey, 300, photo.fileName), 302);
});
