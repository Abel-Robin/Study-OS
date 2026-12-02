"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface Summary {
  sheets: number;
  topics: number;
  attempts: number;
  flashcards: number;
  badges: number;
  xpEvents: number;
  totalXp: number;
  starBalance: number;
  message: string;
}

export function DataCard({ lastExportedAt }: { lastExportedAt: string | null }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [pendingBody, setPendingBody] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [daysAgo, setDaysAgo] = useState<number | null>(null);

  useEffect(() => {
    if (!lastExportedAt) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDaysAgo(null);
      return;
    }
    setDaysAgo(Math.max(0, Math.floor((Date.now() - new Date(lastExportedAt).getTime()) / 86400000)));
  }, [lastExportedAt]);

  async function handleFile(file: File) {
    setBusy(true);
    setStatus(null);
    try {
      const text = await file.text();
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: text,
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus(data.error ?? "Import failed.");
        return;
      }
      setPendingBody(text);
      setSummary(data.summary);
    } catch {
      setStatus("That file is not a Study OS backup.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport() {
    if (!pendingBody) return;
    setBusy(true);
    try {
      const parsed = JSON.parse(pendingBody);
      parsed.confirm = true;
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus(data.error ?? "Nothing was imported. Your current desk is unchanged.");
        setSummary(null);
        return;
      }
      setSummary(null);
      setPendingBody(null);
      router.push((data.redirect ?? "/") + "?restored=1");
    } catch {
      setStatus("Nothing was imported. Your current desk is unchanged.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
      <div>
        <h2 className="font-display text-xl text-white">Your data</h2>
        <p className="mt-1 text-sm text-white/50">
          Everything in Study OS lives on this device. Download a copy so you can restore it later.
        </p>
      </div>
      <p className="text-xs text-white/40">
        {lastExportedAt === null
          ? "You have never exported this desk."
          : `Last export: ${daysAgo} days ago`}
      </p>
      <div className="flex flex-wrap gap-2">
        <a
          href="/api/export"
          className="rounded-xl bg-ember-400 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
        >
          Download my desk
        </a>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="rounded-xl border border-white/15 px-4 py-2 text-sm text-white/75 transition hover:bg-white/10 hover:text-white"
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
      </div>
      {status && <p className="text-xs text-rose-300">{status}</p>}
      {summary && (
        <div className="rounded-2xl border border-white/10 bg-ink-900/60 p-4 space-y-2">
          <p className="text-sm text-white/80">
            {summary.sheets} sheets, {summary.topics} topics, {summary.attempts} attempts, {summary.flashcards} flashcards, {summary.badges} badges, {summary.xpEvents} XP events
          </p>
          <p className="text-sm text-white/80">
            Total XP {summary.totalXp}, stars {summary.starBalance}
          </p>
          <p className="text-xs text-white/50">{summary.message}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={confirmImport}
              className="rounded-xl bg-ember-400 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300 disabled:opacity-50"
            >
              Confirm restore
            </button>
            <button
              type="button"
              onClick={() => {
                setSummary(null);
                setPendingBody(null);
              }}
              className="rounded-xl border border-white/15 px-4 py-2 text-sm text-white/75 transition hover:bg-white/10"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}