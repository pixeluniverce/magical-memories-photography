export class ConfigError extends Error {
  constructor(public variable: string) {
    super(`Configuration required: environment variable ${variable} is not set`);
    this.name = "ConfigError";
  }
}

export function need(name: string): string {
  const v = process.env[name];
  if (!v || !v.trim()) throw new ConfigError(name);
  return v.trim();
}

export function present(...names: string[]): boolean {
  return names.every((n) => !!process.env[n]?.trim());
}

export const R2_VARS = [
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_R2_ACCESS_KEY_ID",
  "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
  "CLOUDFLARE_R2_BUCKET_NAME",
];
export const FACE_VARS = ["AWS_REKOGNITION_REGION", "AWS_REKOGNITION_ACCESS_KEY_ID", "AWS_REKOGNITION_SECRET_ACCESS_KEY"];
export const OTP_VARS = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_VERIFY_SERVICE_SID"];
