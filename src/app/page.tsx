import Link from "next/link";
import { HomeForm } from "@/components/HomeForm";

export default function Home() {
  return (
    <main>
      <section className="hero">
        <p className="brand" style={{ fontSize: "1.3rem", color: "var(--gold)" }}>Magical Memories Photography</p>
        <h1>Your day, every frame of it.</h1>
        <p className="muted">Enter the event code from your invitation or photographer to open your private gallery. Verify your mobile number, then browse everything or take a selfie to find the photos you’re in.</p>
        <div className="panel" style={{ marginTop: "1.5rem" }}>
          <HomeForm />
        </div>
        <p className="small muted">
          <Link href="/privacy">How we handle your photos and face data</Link> · <Link href="/admin">Studio login</Link>
        </p>
      </section>
    </main>
  );
}
