import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  HeadBucketCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  GetBucketCorsCommand,
  PutBucketCorsCommand,
  type CORSRule,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { need, present, R2_VARS } from "./env";

let client: S3Client | null = null;

export const r2Configured = () => present(...R2_VARS);

export function r2(): S3Client {
  if (!client) {
    client = new S3Client({
      region: "auto",
      endpoint: `https://${need("CLOUDFLARE_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: need("CLOUDFLARE_R2_ACCESS_KEY_ID"),
        secretAccessKey: need("CLOUDFLARE_R2_SECRET_ACCESS_KEY"),
      },
    });
  }
  return client;
}

export const bucket = () => need("CLOUDFLARE_R2_BUCKET_NAME");

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export const objectKeys = {
  prefix: (eventId: string) => `events/${eventId}/`,
  original: (eventId: string, photoId: string, contentType: string) =>
    `events/${eventId}/original/${photoId}.${EXT[contentType] ?? "bin"}`,
  preview: (eventId: string, photoId: string) => `events/${eventId}/preview/${photoId}.jpg`,
  thumb: (eventId: string, photoId: string) => `events/${eventId}/thumb/${photoId}.jpg`,
};

const errName = (e: unknown) => (e as { name?: string })?.name;

export function presignPut(key: string, contentType: string, expiresIn = 900) {
  return getSignedUrl(r2(), new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: contentType }), { expiresIn });
}

export function presignGet(key: string, expiresIn = 3600, downloadName?: string) {
  return getSignedUrl(
    r2(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
      ...(downloadName
        ? { ResponseContentDisposition: `attachment; filename="${downloadName.replace(/["\\\r\n]/g, "_")}"` }
        : {}),
    }),
    { expiresIn },
  );
}

export async function headObject(key: string): Promise<{ size: number } | null> {
  try {
    const r = await r2().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return { size: r.ContentLength ?? 0 };
  } catch (e) {
    if (errName(e) === "NotFound" || errName(e) === "NoSuchKey") return null;
    throw e;
  }
}

export async function getBytes(key: string): Promise<Uint8Array> {
  const r = await r2().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  if (!r.Body) throw new Error(`Object ${key} has no body`);
  return r.Body.transformToByteArray();
}

export async function deleteKeys(keys: string[]): Promise<void> {
  const list = keys.filter(Boolean);
  for (let i = 0; i < list.length; i += 1000) {
    const chunk = list.slice(i, i + 1000);
    await r2().send(
      new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true } }),
    );
  }
}

export async function deletePrefix(prefix: string): Promise<number> {
  let token: string | undefined;
  let total = 0;
  do {
    const r = await r2().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: token }));
    const keys = (r.Contents ?? []).map((o) => o.Key!).filter(Boolean);
    if (keys.length) await deleteKeys(keys);
    total += keys.length;
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  return total;
}

export async function createMultipart(key: string, contentType: string): Promise<string> {
  const r = await r2().send(new CreateMultipartUploadCommand({ Bucket: bucket(), Key: key, ContentType: contentType }));
  if (!r.UploadId) throw new Error("R2 did not return an UploadId");
  return r.UploadId;
}

export function presignPart(key: string, uploadId: string, partNumber: number, expiresIn = 900) {
  return getSignedUrl(
    r2(),
    new UploadPartCommand({ Bucket: bucket(), Key: key, UploadId: uploadId, PartNumber: partNumber }),
    { expiresIn },
  );
}

export async function completeMultipart(key: string, uploadId: string, parts: { PartNumber: number; ETag: string }[]) {
  const sorted = [...parts].sort((a, b) => a.PartNumber - b.PartNumber);
  await r2().send(
    new CompleteMultipartUploadCommand({ Bucket: bucket(), Key: key, UploadId: uploadId, MultipartUpload: { Parts: sorted } }),
  );
}

export async function abortMultipart(key: string, uploadId: string) {
  try {
    await r2().send(new AbortMultipartUploadCommand({ Bucket: bucket(), Key: key, UploadId: uploadId }));
  } catch {
    /* already completed or aborted */
  }
}

export async function headBucket() {
  await r2().send(new HeadBucketCommand({ Bucket: bucket() }));
}

/** Adds a CORS rule for `origin` (keeps existing rules). Needs an R2 token with bucket-settings permission. */
export async function ensureCors(origin: string): Promise<"already" | "added"> {
  let rules: CORSRule[] = [];
  try {
    const r = await r2().send(new GetBucketCorsCommand({ Bucket: bucket() }));
    rules = r.CORSRules ?? [];
  } catch (e) {
    if (errName(e) !== "NoSuchCORSConfiguration") throw e;
  }
  const ok = rules.some(
    (r) =>
      (r.AllowedOrigins ?? []).some((o) => o === origin || o === "*") &&
      (r.AllowedMethods ?? []).includes("PUT") &&
      (r.ExposeHeaders ?? []).some((h) => h.toLowerCase() === "etag"),
  );
  if (ok) return "already";
  rules.push({
    AllowedOrigins: [origin],
    AllowedMethods: ["GET", "PUT", "HEAD"],
    AllowedHeaders: ["*"],
    ExposeHeaders: ["ETag"],
    MaxAgeSeconds: 3600,
  });
  await r2().send(new PutBucketCorsCommand({ Bucket: bucket(), CORSConfiguration: { CORSRules: rules } }));
  return "added";
}
