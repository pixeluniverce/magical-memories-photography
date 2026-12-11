import Link from "next/link";
export default function NotFound() {
  return (
    <main className="wrap narrow">
      <h1 className="brand" style={{ fontSize: "2rem" }}>Page not found</h1>
      <p className="muted">Check the link or event code and try again.</p>
      <Link className="btn" href="/">Go to the home page</Link>
    </main>
  );
}
