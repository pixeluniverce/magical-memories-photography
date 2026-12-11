import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handle } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { presignGet } from "@/lib/r2";

export const dynamic = "force-dynamic";
const PAGE = 48;

export const GET = handle<{ id: string }>(async (req, { params }) => {
  await requireAdmin();
  const url = new URL(req.url);
  const cursor = url.searchParams.get("cursor");
  const filter = url.searchParams.get("filter");
  const rows = await prisma.photo.findMany({
    where: {
      eventId: params.id,
      ...(filter === "face_failed" ? { faceStatus: "FAILED" } : {}),
      ...(filter === "upload_incomplete" ? { status: { not: "READY" } } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    include: { _count: { select: { faces: true } } },
  });
  const page = rows.slice(0, PAGE);
  const photos = await Promise.all(
    page.map(async (p) => ({
      id: p.id,
      fileName: p.fileName,
      status: p.status,
      faceStatus: p.faceStatus,
      faceError: p.faceError,
      faces: p._count.faces,
      sizeBytes: p.sizeBytes,
      thumbUrl: p.status === "READY" ? await presignGet(p.thumbKey, 3600) : null,
    })),
  );
  return NextResponse.json({ photos, nextCursor: rows.length > PAGE ? page[page.length - 1].id : null });
});
