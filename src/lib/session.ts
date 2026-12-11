// Edge-safe JWT helpers (used by middleware and route handlers).
import { SignJWT, jwtVerify, type JWTPayload } from "jose";

export const ADMIN_COOKIE = "mm_admin";
export const CUSTOMER_COOKIE = "mm_customer";

function key(): Uint8Array {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set and at least 32 characters long");
  return new TextEncoder().encode(s);
}

export async function signToken(payload: JWTPayload, maxAgeSec: number): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + maxAgeSec)
    .sign(key());
}

export async function verifyToken<T extends JWTPayload>(token?: string | null): Promise<T | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return payload as T;
  } catch {
    return null;
  }
}
