"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorText, putToR2, resizeToJpeg } from "@/lib/client";

type Status = "idle" | "running" | "connected" | "not_configured" | "config_required" | "failed";
type Result = { status: Status; message?: string };
type SetupStatus = { adminExists: boolean | null; database: string; env: Record<string, boolean> };

const CHECKS: { id: string; label: string }[] = [
  { id: "database", label: "Neon database connection" },
  { id: "schema", label: "Database schema" },
  { id: "r2_credentials", label: "Cloudflare R2 credentials" },
  { id: "r2_bucket", label: "R2 bucket access" },
  { id: "thumbnail", label: "Thumbnail generation (in browser)" },
  { id: "upload", label: "Photo upload (browser to R2)" },
  { id: "face", label: "Face recognition (AWS Rekognition)" },
  { id: "otp", label: "Guest OTP (Twilio Verify)" },
  { id: "auth", label: "Authentication configuration" },
];

const LABEL: Record<Status, string> = {
  idle: "Not tested", running: "Testing…", connected: "Connected", not_configured: "Not configured",
  config_required: "Configuration required", failed: "Connection failed",
};
const TONE: Record<Status, string> = { idle: "", running: "", connected: "ok", not_configured: "warn", config_required: "warn", failed: "bad" };

async function makeTestThumbnail(): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = 1200; c.height = 800;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 1200, 800);
  g.addColorStop(0, "#0f6466"); g.addColorStop(1, "#b48a2c");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1200, 800);
  const big = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/jpeg", 0.9));
  return (await resizeToJpeg(big, 480, 0.8)).blob;
}

export function SetupWizard() {
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [token, setToken] = useState("");
  const [results, setResults] = useState<Record<string, Result>>({});
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const thumbRef = useRef<Blob | null>(null);

  const refresh = useCallback(async () => {
    setStatus(await api<SetupStatus>("/api/setup/status"));
    try { await api("/api/admin/me"); setSignedIn(true); } catch { setSignedIn(false); }
  }, []);
  useEffect(() => { refresh().catch((e) => setErr(errorText(e))); }, [refresh]);

  const headers = token ? { "x-setup-token": token } : undefined;
  const set = (id: string, r: Result) => setResults((s) => ({ ...s, [id]: r }));

  async function run(id: string) {
    set(id, { status: "running" });
    try {
      if (id === "thumbnail") {
        const blob = await makeTestThumbnail();
        thumbRef.current = blob;
        set(id, { status: "connected", message: `Created a ${Math.round(blob.size / 1024)} KB JPEG thumbnail with canvas` });
        return;
      }
      if (id === "upload") {
        const blob = thumbRef.current ?? (await makeTestThumbnail());
        const p = await api<Result & { url?: string; key?: string }>("/api/setup/check", { body: { service: "upload_presign" }, headers });
        if (!p.url) { set(id, p); return; }
        await putToR2(p.url, blob, "image/jpeg");
        set(id, await api<Result>("/api/setup/check", { body: { service: "upload_verify", key: p.key }, headers }));
        return;
      }
      set(id, await api<Result>("/api/setup/check", { body: { service: id }, headers }));
    } catch (e) {
      set(id, { status: "failed", message: errorText(e) });
    }
  }

  async function runAll() { for (const c of CHECKS) await run(c.id); }

  async function applyCors() {
    set("cors", { status: "running" });
    try { set("cors", await api<Result>("/api/setup/check", { body: { service: "r2_cors" }, headers })); }
    catch (e) { set("cors", { status: "failed", message: errorText(e) }); }
  }

  async function bootstrap(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (form.password !== form.confirm) { setErr("Passwords do not match"); return; }
    setBusy(true);
    try {
      await api("/api/setup/bootstrap", { body: { setupToken: token, name: form.name, email: form.email, password: form.password } });
      await refresh();
    } catch (e) { setErr(errorText(e)); }
    setBusy(false);
  }

  const canCheck = signedIn || (status?.adminExists === false && token.length >= 16) || status?.adminExists === null;
  const allGood = CHECKS.every((c) => results[c.id]?.status === "connected");

  return (
    <main className="wrap" style={{ maxWidth: 820 }}>
      <h1 className="brand" style={{ fontSize: "2.2rem" }}>Setup and system status</h1>
      {!status ? <p className="muted">{err || "Checking…"}</p> : (
        <>
          {status.database === "unreachable" && (
            <p className="notice">The database can’t be reached or migrations haven’t run. Check DATABASE_URL / DIRECT_URL in Vercel and redeploy. Enter the setup token below to run diagnostics.</p>
          )}

          {!signedIn && status.adminExists !== true && (
            <section className="panel stack">
              <h2>Create the first admin</h2>
              <p className="small muted">Enter the SETUP_TOKEN value you saved in Vercel. This form only works while no admin exists.</p>
              <label>Setup token<input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" /></label>
              {status.adminExists === false && (
                <form className="stack" onSubmit={bootstrap}>
                  <label>Your name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
                  <label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="username" required /></label>
                  <label>Password (10+ characters)<input type="password" value={form.password} minLength={10} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" required /></label>
                  <label>Confirm password<input type="password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" required /></label>
                  {err && <p className="error" role="alert">{err}</p>}
                  <button className="btn primary" disabled={busy || token.length < 16}>{busy ? "Creating…" : "Create admin account"}</button>
                </form>
              )}
            </section>
          )}

          {!signedIn && status.adminExists === true && (
            <p className="notice">An admin account exists. <Link href="/admin/login">Sign in</Link> to run the service checks.</p>
          )}

          <section className="panel">
            <div className="row spread">
              <h2>Service checks</h2>
              <button className="btn primary" disabled={!canCheck} onClick={runAll}>Test everything</button>
            </div>
            <table className="checks">
              <tbody>
                {CHECKS.map((c) => {
                  const r = results[c.id] ?? { status: "idle" as Status };
                  return (
                    <tr key={c.id}>
                      <td style={{ width: "40%" }}><strong>{c.label}</strong></td>
                      <td>
                        <span className={`badge ${TONE[r.status]}`}>{LABEL[r.status]}</span>
                        {r.message && <div className="small muted" style={{ marginTop: ".25rem", wordBreak: "break-word" }}>{r.message}</div>}
                      </td>
                      <td style={{ textAlign: "right" }}><button className="btn small" disabled={!canCheck || r.status === "running"} onClick={() => run(c.id)}>Test</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {allGood && <p className="badge ok" style={{ fontSize: "1rem", marginTop: "1rem" }}>Ready for production</p>}
          </section>

          <section className="panel stack">
            <h2>Allow browser uploads to R2 (one-time)</h2>
            <p className="small muted">The bucket needs a CORS rule allowing this site to PUT files and read the ETag header. If your R2 token has bucket-settings permission (Admin Read &amp; Write), apply it here. Otherwise add it in the Cloudflare dashboard as described in docs/R2_SETUP.md.</p>
            <div className="row">
              <button className="btn" disabled={!canCheck} onClick={applyCors}>Apply CORS rule for this domain</button>
              {results.cors && <span className={`badge ${TONE[results.cors.status]}`}>{LABEL[results.cors.status]}</span>}
            </div>
            {results.cors?.message && <p className="small muted">{results.cors.message}</p>}
          </section>
          {signedIn && <Link className="btn" href="/admin">Go to the studio dashboard</Link>}
        </>
      )}
    </main>
  );
}
