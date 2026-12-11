import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const GET = handle(async () => NextResponse.json({ admin: await requireAdmin() }));
