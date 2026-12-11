"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, errorText, formatBytes } from "@/lib/client";

type EventRow = {
  id: string; name: string; slug: string; eventDate: string | null; isPublished: boolean;
  faceSearchEnabled: boolean; hasPin: boolean; photoCount: number; storageBytes: number;
};

export function AdminDashboard() {
  const router = useRouter();
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ events: EventRow[]; totalStorageBytes: number }>("/api/admin/events");
      setEvents(r.events);
      setTotal(r.totalStorageBytes);
    } catch (e) {
      if ((e as { status?: number }).status === 401) router.replace("/admin/login");
      else setErr(errorText(e));
    }
  }, [router]);

  useEffect(() => { load(); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const r = await api<{ event: { id: string } }>("/api/admin/events", { body: { name, eventDate: date || null, pin: pin || null } });
      router.push(`/admin/events/${r.event.id}`);
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  }

  return (
    <>
      <header className="topbar">
        <Link href="/admin" className="brand">Magical Memories</Link>
        <div className="row">
          <Link className="btn small" href="/setup">System status</Link>
          <button className="btn small" onClick={async () => { await api("/api/admin/logout", { method: "POST" }); router.replace("/admin/login"); }}>Sign out</button>
        </div>
      </header>
      <main className="wrap">
        <section className="panel">
          <div className="stats">
            <div><strong>{events?.length ?? "–"}</strong><span className="muted small">events</span></div>
            <div><strong>{events ? events.reduce((a, e) => a + e.photoCount, 0) : "–"}</strong><span className="muted small">photos</span></div>
            <div><strong>{formatBytes(total)}</strong><span className="muted small">stored in R2</span></div>
          </div>
        </section>

        <section className="panel">
          <h2>New event</h2>
          <form className="row" onSubmit={create} style={{ alignItems: "end" }}>
            <label style={{ flex: "2 1 220px" }}>Event name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Patel wedding reception" required /></label>
            <label style={{ flex: "1 1 150px" }}>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label style={{ flex: "1 1 130px" }}>Guest PIN (optional)<input inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="4–8 digits" maxLength={8} /></label>
            <button className="btn primary" disabled={busy}>{busy ? "Creating…" : "Create event"}</button>
          </form>
          {err && <p className="error" role="alert">{err}</p>}
        </section>

        <h2>Events</h2>
        {!events ? <p className="muted">Loading…</p> : events.length === 0 ? (
          <p className="muted">No events yet. Create one above, then upload its photos.</p>
        ) : (
          <div className="cards">
            {events.map((e) => (
              <Link key={e.id} href={`/admin/events/${e.id}`} className="card">
                <h3>{e.name}</h3>
                <p className="small muted" style={{ margin: "0 0 .5rem" }}>
                  {e.eventDate ? new Date(e.eventDate).toLocaleDateString(undefined, { timeZone: "UTC" }) : "No date"} · code <code>{e.slug}</code>
                </p>
                <div className="row small">
                  <span>{e.photoCount} photos</span><span className="muted">{formatBytes(e.storageBytes)}</span>
                  <span className={`badge ${e.isPublished ? "ok" : ""}`}>{e.isPublished ? "Published" : "Hidden"}</span>
                  {e.hasPin && <span className="badge">PIN</span>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
