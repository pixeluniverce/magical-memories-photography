import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handle } from "@/lib/http";
import { requireCustomer } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Withdraws consent. Selfies are never stored, so there is no selfie biometric data to delete. */
export const DELETE = handle(async () => {
  const c = await requireCustomer();
  await prisma.customerAccess.update({ where: { id: c.customerId }, data: { biometricConsentAt: null } });
  return NextResponse.json({ ok: true });
});
