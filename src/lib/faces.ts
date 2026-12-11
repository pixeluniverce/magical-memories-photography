import {
  RekognitionClient,
  CreateCollectionCommand,
  DeleteCollectionCommand,
  IndexFacesCommand,
  SearchFacesByImageCommand,
  DeleteFacesCommand,
  ListCollectionsCommand,
} from "@aws-sdk/client-rekognition";
import { need, present, FACE_VARS } from "./env";
import { HttpError } from "./http";

let client: RekognitionClient | null = null;
export const faceConfigured = () => present(...FACE_VARS);

function rk(): RekognitionClient {
  if (!client) {
    client = new RekognitionClient({
      region: need("AWS_REKOGNITION_REGION"),
      credentials: {
        accessKeyId: need("AWS_REKOGNITION_ACCESS_KEY_ID"),
        secretAccessKey: need("AWS_REKOGNITION_SECRET_ACCESS_KEY"),
      },
    });
  }
  return client;
}

const errName = (e: unknown) => (e as { name?: string })?.name;

/** One Rekognition collection per event keeps face indexes strictly event-scoped. */
export function collectionId(eventId: string): string {
  const prefix = (process.env.FACE_COLLECTION_PREFIX || "magical-memories").replace(/[^a-zA-Z0-9_.-]/g, "-");
  return `${prefix}-${eventId}`;
}

export async function ensureCollection(eventId: string) {
  try {
    await rk().send(new CreateCollectionCommand({ CollectionId: collectionId(eventId) }));
  } catch (e) {
    if (errName(e) !== "ResourceAlreadyExistsException") throw e;
  }
}

export type IndexedFace = {
  faceId: string;
  box: { left: number; top: number; width: number; height: number } | null;
  confidence: number | null;
};

export async function indexFaces(eventId: string, photoId: string, bytes: Uint8Array): Promise<IndexedFace[]> {
  const r = await rk().send(
    new IndexFacesCommand({
      CollectionId: collectionId(eventId),
      Image: { Bytes: bytes },
      ExternalImageId: photoId,
      MaxFaces: 100,
      QualityFilter: "AUTO",
    }),
  );
  return (r.FaceRecords ?? [])
    .filter((f) => f.Face?.FaceId)
    .map((f) => {
      const b = f.Face!.BoundingBox;
      return {
        faceId: f.Face!.FaceId!,
        box: b ? { left: b.Left ?? 0, top: b.Top ?? 0, width: b.Width ?? 0, height: b.Height ?? 0 } : null,
        confidence: f.Face!.Confidence ?? null,
      };
    });
}

export async function searchFaces(eventId: string, bytes: Uint8Array): Promise<{ photoId: string; similarity: number }[]> {
  const threshold = Math.min(99, Math.max(70, Number(process.env.FACE_MATCH_THRESHOLD) || 90));
  try {
    const r = await rk().send(
      new SearchFacesByImageCommand({
        CollectionId: collectionId(eventId),
        Image: { Bytes: bytes },
        FaceMatchThreshold: threshold,
        MaxFaces: 1000,
        QualityFilter: "AUTO",
      }),
    );
    const best = new Map<string, number>();
    for (const m of r.FaceMatches ?? []) {
      const id = m.Face?.ExternalImageId;
      if (id) best.set(id, Math.max(best.get(id) ?? 0, m.Similarity ?? 0));
    }
    return Array.from(best, ([photoId, similarity]) => ({ photoId, similarity })).sort((a, b) => b.similarity - a.similarity);
  } catch (e) {
    if (errName(e) === "InvalidParameterException")
      throw new HttpError(422, "No clear face found in your selfie. Use a well-lit, front-facing photo.");
    if (errName(e) === "ResourceNotFoundException") return [];
    throw e;
  }
}

export async function deleteFaceIds(eventId: string, faceIds: string[]) {
  for (let i = 0; i < faceIds.length; i += 4096) {
    try {
      await rk().send(new DeleteFacesCommand({ CollectionId: collectionId(eventId), FaceIds: faceIds.slice(i, i + 4096) }));
    } catch (e) {
      if (errName(e) !== "ResourceNotFoundException") throw e;
    }
  }
}

export async function deleteCollection(eventId: string) {
  try {
    await rk().send(new DeleteCollectionCommand({ CollectionId: collectionId(eventId) }));
  } catch (e) {
    if (errName(e) !== "ResourceNotFoundException") throw e;
  }
}

export async function pingFaces() {
  await rk().send(new ListCollectionsCommand({ MaxResults: 1 }));
}
