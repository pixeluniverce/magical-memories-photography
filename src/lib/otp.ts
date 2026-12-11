import { need, present, OTP_VARS } from "./env";
import { HttpError } from "./http";

export const otpConfigured = () => present(...OTP_VARS);

const authHeader = () =>
  "Basic " + Buffer.from(`${need("TWILIO_ACCOUNT_SID")}:${need("TWILIO_AUTH_TOKEN")}`).toString("base64");
const base = () => `https://verify.twilio.com/v2/Services/${need("TWILIO_VERIFY_SERVICE_SID")}`;

export function normalizePhone(raw: string): string {
  let p = raw.replace(/[\s\-().]/g, "");
  if (/^\d{10}$/.test(p)) p = (process.env.DEFAULT_COUNTRY_CODE || "+91") + p;
  if (p.startsWith("00")) p = "+" + p.slice(2);
  if (!/^\+[1-9]\d{7,14}$/.test(p)) throw new HttpError(400, "Enter a valid mobile number, e.g. +91 98765 43210");
  return p;
}

export async function sendOtp(phone: string) {
  const r = await fetch(`${base()}/Verifications`, {
    method: "POST",
    headers: { Authorization: authHeader(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: phone, Channel: "sms" }),
  });
  if (!r.ok) {
    const j = (await r.json().catch(() => ({}))) as { message?: string };
    throw new HttpError(502, `Could not send the code${j.message ? `: ${j.message}` : ""}`);
  }
}

export async function checkOtp(phone: string, code: string): Promise<boolean> {
  const r = await fetch(`${base()}/VerificationCheck`, {
    method: "POST",
    headers: { Authorization: authHeader(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: phone, Code: code }),
  });
  if (r.status === 404) return false; // expired or already used
  if (!r.ok) throw new HttpError(502, "Could not verify the code right now");
  const j = (await r.json()) as { status?: string };
  return j.status === "approved";
}

export async function pingOtp(): Promise<string> {
  const r = await fetch(base(), { headers: { Authorization: authHeader() } });
  if (!r.ok) throw new Error(`Twilio responded with HTTP ${r.status}`);
  const j = (await r.json()) as { friendly_name?: string };
  return j.friendly_name ?? "Verify service";
}
