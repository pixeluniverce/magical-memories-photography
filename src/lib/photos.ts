import { presignGet } from "./r2";

type PhotoRow = { id: string; thumbKey: string; previewKey: string; fileName: string; width: number | null; height: number | null };

export async function signPhoto(p: PhotoRow) {
  const [thumbUrl, previewUrl] = await Promise.all([presignGet(p.thumbKey, 3600), presignGet(p.previewKey, 3600)]);
  return { id: p.id, fileName: p.fileName, width: p.width, height: p.height, thumbUrl, previewUrl };
}

export const photoSelect = { id: true, thumbKey: true, previewKey: true, fileName: true, width: true, height: true } as const;
