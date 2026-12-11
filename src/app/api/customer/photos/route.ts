import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handle } from "@/lib/http";
import { requireCustomer } from "@/lib/auth";
import { signPhoto, photoSelect } from "@/lib/photos";

export const dynamic = "force-dynamic";
const PAGE = 60;

export const GET = handle(async (req) => {
  const c = await requireCustomer();
  const cursor = new URL(req.url).searchParams.get("cursor");
  const rows = await prisma.photo.findMany({
    where: { eventId: c.eventId, status: "READY" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: photoSelect,
  });
  const page = rows.slice(0, PAGE);
  return NextResponse.json({
    photos: await Promise.all(page.map(signPhoto)),
    nextCursor: rows.length > PAGE ? page[page.length - 1].id : null,
  });
});
