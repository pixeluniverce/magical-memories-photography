import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { JWTPayload } from "jose";
import { prisma } from "./db";
import { HttpError } from "./http";
import { ADMIN_COOKIE, CUSTOMER_COOKIE, signToken, verifyToken } from "./session";

type AdminClaims = JWTPayload & { sub: string; role: "admin" };
type CustomerClaims = JWTPayload & { role: "customer"; eventId: string; customerId: string };

const secure = process.env.NODE_ENV === "production";
const ADMIN_MAX_AGE = 60 * 60 * 24 * 7;
const CUSTOMER_MAX_AGE = 60 * 60 * 24 * 30;

export async function setAdminCookie(res: NextResponse, adminId: string) {
  const token = await signToken({ sub: adminId, role: "admin" }, ADMIN_MAX_AGE);
  res.cookies.set(ADMIN_COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: ADMIN_MAX_AGE });
}

export async function setCustomerCookie(res: NextResponse, eventId: string, customerId: string) {
  const token = await signToken({ role: "customer", eventId, customerId }, CUSTOMER_MAX_AGE);
  res.cookies.set(CUSTOMER_COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: CUSTOMER_MAX_AGE });
}

export function clearCookie(res: NextResponse, name: typeof ADMIN_COOKIE | typeof CUSTOMER_COOKIE) {
  res.cookies.set(name, "", { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 0 });
}

export async function requireAdmin() {
  const claims = await verifyToken<AdminClaims>(cookies().get(ADMIN_COOKIE)?.value);
  if (!claims || claims.role !== "admin" || !claims.sub) throw new HttpError(401, "Please sign in as an admin");
  const admin = await prisma.admin.findUnique({ where: { id: claims.sub }, select: { id: true, email: true, name: true } });
  if (!admin) throw new HttpError(401, "Please sign in as an admin");
  return admin;
}

export async function getAdmin() {
  try {
    return await requireAdmin();
  } catch {
    return null;
  }
}

export async function getCustomer() {
  const claims = await verifyToken<CustomerClaims>(cookies().get(CUSTOMER_COOKIE)?.value);
  if (!claims || claims.role !== "customer") return null;
  const access = await prisma.customerAccess.findUnique({
    where: { id: claims.customerId },
    include: { event: { select: { id: true, isPublished: true } } },
  });
  if (!access || !access.verifiedAt || access.eventId !== claims.eventId || !access.event.isPublished) return null;
  return { customerId: access.id, eventId: access.eventId, consent: !!access.biometricConsentAt };
}

export async function requireCustomer() {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Please verify your mobile number to view this gallery");
  return c;
}
