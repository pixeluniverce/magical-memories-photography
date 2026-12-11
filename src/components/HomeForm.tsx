"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function HomeForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const c = code.trim().toLowerCase();
        if (c) router.push(`/g/${encodeURIComponent(c)}`);
      }}
    >
      <label>
        Event code
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. patel-wedding-3fa21c" autoCapitalize="none" autoCorrect="off" required />
      </label>
      <button className="btn primary">Open gallery</button>
    </form>
  );
}
