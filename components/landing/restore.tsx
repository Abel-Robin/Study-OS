"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export function LandingRestore() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  async function handleFile(file: File) {
    setBusy(true);
    setStatus(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      parsed.confirm = true;
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus(data.error ?? "That file is not a Study OS backup.");
        return;
      }
      router.push((data.redirect ?? "/") + "?restored=1");
    } catch {
      setStatus("That file is not a Study OS backup.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="text-sm text-ember-300 underline underline-offset-2 hover:text-ember-200 disabled:opacity-50"
      >
        Restore from a file
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = "";
        }}
      />
      {status && <p className="mt-2 text-xs text-rose-300">{status}</p>}
    </div>
  );
}