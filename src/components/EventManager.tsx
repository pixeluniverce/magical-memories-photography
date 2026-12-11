"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorText, formatBytes, pool, putToR2, resizeToJpeg, retry, sha256Hex } from "@/lib/client";

type EventInfo = {
  event: { id: string; name: string; slug: string; eventDate: string | null; isPublished: boolean; faceSearchEnabled: boolean; hasPin: boolean };
  photoCounts: Record<string, number>;
  faceCounts: Record<string, number>;
  storageBytes: number;
  faceCount: number;
  customers: number;
  services: { face: boolean; r2: boolean };
};
type Photo = { id: string; fileName: string; status: string; faceStatus: string; faceError: string | null; faces: number; sizeBytes: number; thumbUrl: string | null };
type QueueItem = { key: string; file: File; status: "queued" | "preparing" | "uploading" | "done" | "duplicate" | "error"; progress: number; error?: string };
type Presign = {
  duplicate: boolean; photoId: string; previewUrl?: string; thumbUrl?: string;
  original?: { mode: "single"; url: string } | { mode: "multipart"; partSize: number; partCount: number };
};

const ACCEPT = ["image/jpeg", "image/png", "image/webp"];
const PART_BATCH = 20;

export function EventManager({ id }: { id: string }) {
  const router = useRouter();
  const [info, setInfo] = useState<EventInfo | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [msg, setMsg] = useState("");
  const [over, setOver] = useState(false);
  const [pin, setPin] = useState("");
  const stopRef = useRef(false);

  const onAuthError = useCallback((e: unknown) => {
    if ((e as { status?: number }).status === 401) router.replace("/admin/login");
    else setMsg(errorText(e));
  }, [router]);

  const loadInfo = useCallback(async () => {
    try { setInfo(await api<EventInfo>(`/api/admin/events/${id}`)); } catch (e) { onAuthError(e); }
  }, [id, onAuthError]);

  const loadPhotos = useCallback(async (more = false, from: string | null = null) => {
    try {
      const qs = new URLSearchParams();
      if (more && from) qs.set("cursor", from);
      if (filter) qs.set("filter", filter);
      const r = await api<{ photos: Photo[]; nextCursor: string | null }>(`/api/admin/events/${id}/photos?${qs}`);
      setPhotos((p) => (more ? [...p, ...r.photos] : r.photos));
      setCursor(r.nextCursor);
    } catch (e) { onAuthError(e); }
  }, [id, filter, onAuthError]);

  useEffect(() => { loadInfo(); }, [loadInfo]);
  useEffect(() => { loadPhotos(); }, [loadPhotos]);

  const update = (key: string, patch: Partial<QueueItem>) => setQueue((q) => q.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  async function uploadOne(item: QueueItem) {
    const { file, key } = item;
    if (!ACCEPT.includes(file.type)) throw new Error("Only JPEG, PNG or WebP files are supported");
    update(key, { status: "preparing", progress: 0, error: undefined });
    const [hash, thumb, preview] = await Promise.all([sha256Hex(file), resizeToJpeg(file, 480, 0.8), resizeToJpeg(file, 1600, 0.85)]);
    const p = await api<Presign>("/api/admin/uploads/presign", {
      body: { eventId: id, fileName: file.name, contentType: file.type, size: file.size, sha256: hash, width: preview.srcW, height: preview.srcH },
    });
    if (p.duplicate) { update(key, { status: "duplicate", progress: 100 }); return; }
    update(key, { status: "uploading" });
    await retry(() => putToR2(p.thumbUrl!, thumb.blob, "image/jpeg"));
    await retry(() => putToR2(p.previewUrl!, preview.blob, "image/jpeg"));
    const o = p.original!;
    if (o.mode === "single") {
      await retry(() => putToR2(o.url, file, file.type, (l) => update(key, { progress: Math.round((l / file.size) * 100) })));
    } else {
      const parts: { PartNumber: number; ETag: string }[] = [];
      let done = 0;
      for (let start = 1; start <= o.partCount; start += PART_BATCH) {
        const nums = Array.from({ length: Math.min(PART_BATCH, o.partCount - start + 1) }, (_, i) => start + i);
        const { urls } = await api<{ urls: Record<string, string> }>("/api/admin/uploads/multipart", { body: { action: "parts", photoId: p.photoId, partNumbers: nums } });
        await pool(nums, 4, async (n) => {
          const blob = file.slice((n - 1) * o.partSize, Math.min(file.size, n * o.partSize));
          const etag = await retry(() => putToR2(urls[String(n)], blob, null));
          if (!etag) throw new Error("R2 returned no ETag. Add ETag to the bucket CORS ExposeHeaders (see setup).");
          parts.push({ PartNumber: n, ETag: etag });
          done += blob.size;
          update(key, { progress: Math.round((done / file.size) * 100) });
        });
      }
      await api("/api/admin/uploads/multipart", { body: { action: "complete", photoId: p.photoId, parts } });
    }
    await api("/api/admin/uploads/complete", { body: { photoId: p.photoId } });
    update(key, { status: "done", progress: 100 });
  }

  async function runQueue(items: QueueItem[]) {
    setUploading(true);
    await pool(items, 3, async (item) => {
      try { await uploadOne(item); } catch (e) { update(item.key, { status: "error", error: errorText(e) }); }
    });
    setUploading(false);
    loadInfo();
    loadPhotos();
  }

  function addFiles(list: FileList | File[]) {
    const items: QueueItem[] = Array.from(list).map((file) => ({ key: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`, file, status: "queued", progress: 0 }));
    if (!items.length) return;
    setQueue((q) => [...items, ...q.filter((i) => i.status !== "done" && i.status !== "duplicate")]);
    runQueue(items);
  }

  async function runIndexing(retryFailed: boolean) {
    setIndexing(true);
    setMsg("");
    stopRef.current = false;
    let first = true;
    try {
      while (!stopRef.current) {
        const r = await api<{ processed: number; remaining: number }>(`/api/admin/events/${id}/index-faces`, { body: { retryFailed: retryFailed && first } });
        first = false;
        await loadInfo();
        if (r.processed === 0 || r.remaining === 0) break;
      }
    } catch (e) { onAuthError(e); }
    setIndexing(false);
    loadPhotos();
  }

  async function patch(body: Record<string, unknown>) {
    try { await api(`/api/admin/events/${id}`, { method: "PATCH", body }); await loadInfo(); } catch (e) { onAuthError(e); }
  }

  async function delPhoto(pid: string) {
    if (!confirm("Delete this photo permanently? Its files and face data will be removed.")) return;
    try { await api(`/api/admin/photos/${pid}`, { method: "DELETE" }); setPhotos((p) => p.filter((x) => x.id !== pid)); loadInfo(); } catch (e) { onAuthError(e); }
  }

  if (!info) return <main className="wrap"><p className="muted">{msg || "Loading…"}</p></main>;
  const { event, faceCounts: fc, photoCounts: pc } = info;
  const ready = pc.READY ?? 0;
  const pendingFaces = (fc.PENDING ?? 0) + (fc.PROCESSING ?? 0);
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/g/${event.slug}` : `/g/${event.slug}`;
  const failedUploads = queue.filter((q) => q.status === "error");

  return (
    <>
      <header className="topbar">
        <Link href="/admin" className="brand">Magical Memories</Link>
        <Link className="btn small" href="/admin">All events</Link>
      </header>
      <main className="wrap">
        <section className="panel stack">
          <div className="row spread">
            <div>
              <h1 className="brand" style={{ fontSize: "2rem" }}>{event.name}</h1>
              <p className="small muted" style={{ margin: 0 }}>Guest link: <a href={shareUrl} target="_blank" rel="noreferrer">{shareUrl}</a></p>
            </div>
            <button className="btn small" onClick={() => navigator.clipboard?.writeText(shareUrl)}>Copy guest link</button>
          </div>
          <div className="stats">
            <div><strong>{ready}</strong><span className="muted small">photos</span></div>
            <div><strong>{formatBytes(info.storageBytes)}</strong><span className="muted small">storage</span></div>
            <div><strong>{info.faceCount}</strong><span className="muted small">faces indexed</span></div>
            <div><strong>{info.customers}</strong><span className="muted small">verified guests</span></div>
          </div>
          <div className="row">
            <label className="check"><input type="checkbox" checked={event.isPublished} onChange={(e) => patch({ isPublished: e.target.checked })} /> Gallery visible to guests</label>
            <label className="check"><input type="checkbox" checked={event.faceSearchEnabled} onChange={(e) => patch({ faceSearchEnabled: e.target.checked })} /> Selfie search</label>
          </div>
          <div className="row">
            <input style={{ maxWidth: 180 }} inputMode="numeric" placeholder={event.hasPin ? "New PIN" : "Set a PIN"} value={pin} maxLength={8} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
            <button className="btn small" disabled={pin.length < 4} onClick={async () => { await patch({ pin }); setPin(""); }}>Save PIN</button>
            {event.hasPin && <button className="btn small" onClick={() => patch({ pin: null })}>Remove PIN</button>}
          </div>
          {msg && <p className="error" role="alert">{msg}</p>}
        </section>

        <section className="panel stack">
          <h2>Upload photos</h2>
          {!info.services.r2 && <p className="notice">Cloudflare R2 is not configured. Open System status to finish setup.</p>}
          <div
            className={`drop ${over ? "over" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files); }}
          >
            <p style={{ marginTop: 0 }}>Drop JPEG, PNG or WebP files here, or</p>
            <label className="btn primary" style={{ display: "inline-flex" }}>
              Choose photos
              <input type="file" accept={ACCEPT.join(",")} multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
            </label>
            <p className="small muted">Files go straight from this browser to R2. Duplicates are skipped automatically; files over 20 MB upload in parts.</p>
          </div>
          {queue.length > 0 && (
            <>
              <div className="row spread small">
                <span>{queue.filter((q) => q.status === "done").length} uploaded · {queue.filter((q) => q.status === "duplicate").length} duplicates · {failedUploads.length} failed {uploading && "· working…"}</span>
                <div className="row">
                  {failedUploads.length > 0 && !uploading && <button className="btn small" onClick={() => runQueue(failedUploads)}>Retry failed uploads</button>}
                  {!uploading && <button className="btn small" onClick={() => setQueue([])}>Clear list</button>}
                </div>
              </div>
              <div className="queue">
                {queue.map((q) => (
                  <div key={q.key} className="item">
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{q.file.name}</span>
                    <span className={`badge ${q.status === "done" ? "ok" : q.status === "error" ? "bad" : q.status === "duplicate" ? "warn" : ""}`}>{q.status}</span>
                    {q.error ? <span className="error small" style={{ gridColumn: "1 / -1" }}>{q.error}</span> : <div className="progress" style={{ gridColumn: "1 / -1" }}><span style={{ width: `${q.progress}%` }} /></div>}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="panel stack">
          <h2>Face indexing</h2>
          {!info.services.face ? (
            <p className="notice">Face recognition credentials are not set. Selfie search will stay off until they are configured.</p>
          ) : !event.faceSearchEnabled ? (
            <p className="muted">Selfie search is off for this event.</p>
          ) : (
            <>
              <div className="row small">
                <span className="badge ok">{fc.INDEXED ?? 0} with faces</span>
                <span className="badge">{fc.NO_FACES ?? 0} no faces</span>
                <span className="badge warn">{pendingFaces} waiting</span>
                <span className="badge bad">{fc.FAILED ?? 0} failed</span>
              </div>
              <div className="progress"><span style={{ width: `${ready ? Math.round(((ready - pendingFaces - (fc.SKIPPED ?? 0)) / ready) * 100) : 0}%` }} /></div>
              <div className="row">
                {indexing ? (
                  <button className="btn" onClick={() => { stopRef.current = true; }}>Pause after this batch</button>
                ) : (
                  <>
                    <button className="btn primary" disabled={!pendingFaces} onClick={() => runIndexing(false)}>Index {pendingFaces} photo(s)</button>
                    <button className="btn" disabled={!fc.FAILED} onClick={() => runIndexing(true)}>Retry failed</button>
                  </>
                )}
              </div>
              <p className="small muted">Photos are processed in batches of six. Keep this page open while indexing runs; you can pause and resume at any time.</p>
            </>
          )}
        </section>

        <section className="panel stack">
          <div className="row spread">
            <h2>Photos</h2>
            <select value={filter} onChange={(e) => setFilter(e.target.value)} className="btn small" aria-label="Filter photos">
              <option value="">All photos</option>
              <option value="face_failed">Face indexing failed</option>
              <option value="upload_incomplete">Incomplete uploads</option>
            </select>
          </div>
          {photos.length === 0 ? <p className="muted">No photos to show.</p> : (
            <div className="grid">
              {photos.map((p) => (
                <div key={p.id} className="tile" title={p.faceError ?? p.fileName}>
                  {p.thumbUrl ? <img src={p.thumbUrl} alt={p.fileName} loading="lazy" /> : <div style={{ padding: ".5rem" }} className="small">{p.fileName}</div>}
                  <div className="meta">
                    {p.status !== "READY" && <span className="badge">{p.status.toLowerCase()}</span>}
                    {p.faces > 0 && <span className="badge">{p.faces} face{p.faces > 1 ? "s" : ""}</span>}
                    {p.faceStatus === "FAILED" && <span className="badge">face error</span>}
                    <a className="badge" href={`/api/admin/photos/${p.id}`} style={{ textDecoration: "none" }}>original</a>
                    <button className="badge" style={{ cursor: "pointer" }} onClick={() => delPhoto(p.id)}>delete</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {cursor && <button className="btn" onClick={() => loadPhotos(true, cursor)}>Load more</button>}
        </section>

        <section className="panel stack">
          <h2>Data and deletion</h2>
          <p className="small muted">Deleting face data removes this event’s entire face index from Rekognition and the database, and turns selfie search off. Photos stay.</p>
          <div className="row">
            <button className="btn danger" onClick={async () => {
              if (!confirm("Delete all face data for this event?")) return;
              try { await api(`/api/admin/events/${id}/faces`, { method: "DELETE" }); loadInfo(); loadPhotos(); } catch (e) { onAuthError(e); }
            }}>Delete face data</button>
            <button className="btn danger" onClick={async () => {
              if (prompt(`Type the event name to delete everything permanently:\n${event.name}`) !== event.name) return;
              try { await api(`/api/admin/events/${id}`, { method: "DELETE" }); router.replace("/admin"); } catch (e) { onAuthError(e); }
            }}>Delete event and all photos</button>
          </div>
        </section>
      </main>
    </>
  );
}
