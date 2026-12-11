import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handle } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  await requireAdmin();
  const [ready, pending] = await Promise.all([
    prisma.photo.aggregate({ where: { status: "READY" }, _sum: { storageBytes: true, sizeBytes: true }, _count: { _all: true } }),
    prisma.photo.count({ where: { status: { not: "READY" } } }),
  ]);
  return NextResponse.json({
    photos: ready._count._all,
    originalsBytes: ready._sum.sizeBytes ?? 0,
    totalBytes: ready._sum.storageBytes ?? 0,
    incompleteUploads: pending,
  });
});
