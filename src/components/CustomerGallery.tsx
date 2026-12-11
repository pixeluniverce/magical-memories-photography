"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, blobToBase64, errorText, resizeToJpeg } from "@/lib/client";

type Info = { event: { name: string; eventDate: string | null; needsPin: boolean; faceSearch: boolean }; authenticated: boolean; consent: boolean; otpReady: boolean };
type Photo = { id: string; fileName: string; thumbUrl: string; previewUrl: string };

export function CustomerGallery({ code }: { code: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [fatal, setFatal] = useState("");
  const [stage, setStage] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [otp, setOtp] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"all" | "mine">("all");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [mine, setMine] = useState<Photo[] | null>(null);
  const [consent, setConsent] = useState(false);
  const [open, setOpen] = useState<Photo | null>(null);

  const loadInfo = useCallback(async () => {
    try { setInfo(await api<Info>(`/api/customer/session?code=${encodeURIComponent(code)}`)); }
    catch (e) { setFatal(errorText(e)); }
  }, [code]);

  const loadPhotos = useCallback(async (from: string | null) => {
    const r = await api<{ photos: Photo[]; nextCursor: string | null }>(`/api/customer/photos${from ? `?cursor=${from}` : ""}`);
    setPhotos((p) => (from ? [...p, ...r.photos] : r.photos));
    setCursor(r.nextCursor);
  }, []);

  useEffect(() => { loadInfo(); }, [loadInfo]);
  useEffect(() => { if (info?.authenticated) loadPhotos(null).catch((e) => setErr(errorText(e))); }, [info?.authenticated, loadPhotos]);

  async function step(fn: () => Promise<void>) {
    setBusy(true); setErr("");
    try { await fn(); } catch (e) { setErr(errorText(e)); }
    setBusy(false);
  }

  async function search(file: File) {
    await step(async () => {
      const { blob } = await resizeToJpeg(file, 1024, 0.9);
      const r = await api<{ photos: Photo[] }>("/api/customer/search", { body: { image: await blobToBase64(blob), consent: true } });
      setMine(r.photos);
    });
  }

  if (fatal) return <main className="wrap narrow" style={{ paddingTop: "3rem" }}><h1 className="brand">Gallery unavailable</h1><p>{fatal}</p><Link className="btn" href="/">Try another code</Link></main>;
  if (!info) return <main className="wrap"><p className="muted">Opening gallery…</p></main>;

  const title = (
    <div>
      <h1 className="brand" style={{ fontSize: "2rem", margin: 0 }}>{info.event.name}</h1>
      {info.event.eventDate && <p className="small muted" style={{ margin: 0 }}>{new Date(info.event.eventDate).toLocaleDateString(undefined, { dateStyle: "long", timeZone: "UTC" })}</p>}
    </div>
  );

  if (!info.authenticated) {
    return (
      <main className="wrap narrow" style={{ paddingTop: "2.5rem" }}>
        <p className="brand" style={{ color: "var(--gold)", fontSize: "1.1rem" }}>Magical Memories Photography</p>
        {title}
        <div className="panel stack" style={{ marginTop: "1.25rem" }}>
          {!info.otpReady ? <p className="notice">Sign-in by mobile number isn’t set up yet. Please check back soon.</p> : stage === "phone" ? (
            <form className="stack" onSubmit={(e) => { e.preventDefault(); step(async () => { const r = await api<{ phone: string }>("/api/customer/otp/send", { body: { code, phone, pin: pin || undefined } }); setPhone(r.phone); setStage("otp"); }); }}>
              <p style={{ margin: 0 }}>We’ll text you a one-time code to open this private gallery.</p>
              <label>Mobile number<input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" required /></label>
              {info.event.needsPin && <label>Event PIN<input inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} maxLength={8} required /></label>}
              {err && <p className="error" role="alert">{err}</p>}
              <button className="btn primary" disabled={busy}>{busy ? "Sending…" : "Send code"}</button>
            </form>
          ) : (
            <form className="stack" onSubmit={(e) => { e.preventDefault(); step(async () => { await api("/api/customer/otp/verify", { body: { code, phone, otp } }); await loadInfo(); }); }}>
              <p style={{ margin: 0 }}>Enter the code sent to {phone}.</p>
              <label>Code<input inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} maxLength={10} required /></label>
              {err && <p className="error" role="alert">{err}</p>}
              <button className="btn primary" disabled={busy}>{busy ? "Checking…" : "Open gallery"}</button>
              <button type="button" className="btn" onClick={() => { setStage("phone"); setOtp(""); setErr(""); }}>Use a different number</button>
            </form>
          )}
        </div>
      </main>
    );
  }

  const list = tab === "all" ? photos : mine ?? [];

  return (
    <>
      <header className="topbar">
        {title}
        <button className="btn small" onClick={async () => { await api("/api/customer/logout", { method: "POST" }); loadInfo(); }}>Sign out</button>
      </header>
      <main className="wrap">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "all"} onClick={() => setTab("all")}>All photos</button>
          {info.event.faceSearch && <button role="tab" aria-selected={tab === "mine"} onClick={() => setTab("mine")}>Find my photos</button>}
        </div>

        {tab === "mine" && (
          <section className="panel stack">
            <p style={{ margin: 0 }}>Take or choose a clear, front-facing selfie. We compare it only with faces in this event’s photos and don’t keep it.</p>
            <label className="check"><input type="checkbox" checked={consent || info.consent} onChange={(e) => setConsent(e.target.checked)} /> I agree to my selfie being used for face matching in this gallery. <Link href="/privacy">Details</Link></label>
            <label className="btn primary" style={{ justifySelf: "start", opacity: consent || info.consent ? 1 : 0.55 }}>
              {busy ? "Searching…" : "Take or choose a selfie"}
              <input type="file" accept="image/*" capture="user" hidden disabled={busy || !(consent || info.consent)} onChange={(e) => { const f = e.target.files?.[0]; if (f) search(f); e.target.value = ""; }} />
            </label>
            {err && <p className="error" role="alert">{err}</p>}
            {mine && <p className="muted" style={{ margin: 0 }}>{mine.length ? `We found ${mine.length} photo${mine.length > 1 ? "s" : ""} of you.` : "No matches yet. Try another selfie with good light, or browse all photos."}</p>}
            {(info.consent || consent) && (
              <button className="btn small" style={{ justifySelf: "start" }} onClick={() => step(async () => { await api("/api/customer/biometric", { method: "DELETE" }); setConsent(false); setMine(null); await loadInfo(); })}>Withdraw face-search consent</button>
            )}
          </section>
        )}

        {tab === "all" && photos.length === 0 && <p className="muted">Photos haven’t been added yet. Check back soon.</p>}
        <div className="grid">
          {list.map((p) => (
            <button key={p.id} className="tile" onClick={() => setOpen(p)} aria-label={`Open ${p.fileName}`}>
              <img src={p.thumbUrl} alt="" loading="lazy" />
            </button>
          ))}
        </div>
        {tab === "all" && cursor && <p style={{ textAlign: "center" }}><button className="btn" onClick={() => loadPhotos(cursor)}>Load more</button></p>}
      </main>

      {open && (
        <div className="lightbox" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          <div className="holder"><img src={open.previewUrl} alt={open.fileName} /></div>
          <div className="bar" onClick={(e) => e.stopPropagation()}>
            <a className="btn primary" href={`/api/customer/download?id=${open.id}`}>Download original</a>
            <button className="btn" onClick={() => setOpen(null)}>Close</button>
          </div>
        </div>
      )}
    </>
  );
}
