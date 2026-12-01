"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { recordFocusSessionAction } from "@/app/actions/focus";
import type { FocusSessionResult } from "@/lib/types";

const PRESETS = [15, 25, 50] as const;
const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function FocusTimer({
  streak,
  multiplier,
  showGame = true,
}: {
  streak: number;
  multiplier: number;
  showGame?: boolean;
}) {
  const router = useRouter();
  const [duration, setDuration] = useState<number>(25);
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<FocusSessionResult | null>(null);
  const [isSaving, startTransition] = useTransition();
  const isInitialMount = useRef(true);
  const hasLogged = useRef(false);
  const secondsLeftRef = useRef(25 * 60);

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    secondsLeftRef.current = duration * 60;
    setSecondsLeft(duration * 60);
    setIsRunning(false);
    hasLogged.current = false;
  }, [duration]);

  useEffect(() => {
    if (!isRunning) return;

    const ticker = window.setInterval(() => {
      if (secondsLeftRef.current <= 0) {
        setIsRunning(false);
        return;
      }

      const next = secondsLeftRef.current - 1;
      secondsLeftRef.current = next;
      setSecondsLeft(next);

      if (next > 0) return;

      setIsRunning(false);
      if (hasLogged.current) return;
      hasLogged.current = true;

      startTransition(async () => {
        const response = await recordFocusSessionAction(duration);
        setResult(response);
        router.refresh();
      });
    }, 1000);

    return () => window.clearInterval(ticker);
  }, [duration, isRunning, router, startTransition]);

  const totalSeconds = duration * 60;
  const progress = totalSeconds > 0 ? 1 - secondsLeft / totalSeconds : 0;
  const dashOffset = CIRCUMFERENCE * (1 - progress);

  function handlePreset(minutes: number) {
    if (minutes === duration) return;
    setDuration(minutes);
    setResult(null);
  }

  function handleReset() {
    setIsRunning(false);
    setSecondsLeft(duration * 60);
    secondsLeftRef.current = duration * 60;
    hasLogged.current = false;
    setResult(null);
  }

  return (
    <section className="rounded-3xl border border-white/10 bg-white/[0.035] p-5 backdrop-blur">
      <header className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl text-white">Focus timer</h2>
          {showGame && (
            <p className="mt-1 text-xs text-white/50">
              1 XP per minute · streak ×{multiplier.toFixed(1)}
            </p>
          )}
        </div>
        {showGame && (
          <span className="rounded-full border border-white/10 bg-ink-900/80 px-2.5 py-1 text-xs text-white/60">
            {streak} streak
          </span>
        )}
      </header>

      <div className="relative mx-auto mt-6 grid size-52 place-items-center">
        <svg viewBox="0 0 120 120" className="size-52 -rotate-90">
          <circle
            cx="60"
            cy="60"
            r={RADIUS}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="7"
          />
          <circle
            cx="60"
            cy="60"
            r={RADIUS}
            fill="none"
            stroke="url(#focus-gradient)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-500 ease-linear"
          />
          <defs>
            <linearGradient id="focus-gradient" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffd9a3" />
              <stop offset="100%" stopColor="#f79526" />
            </linearGradient>
          </defs>
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <p className="text-5xl font-semibold tabular-nums tracking-tight text-white">
            {formatClock(secondsLeft)}
          </p>
          <p className="mt-1 text-xs uppercase tracking-[0.25em] text-white/40">
            {isRunning ? "In focus" : secondsLeft === 0 ? "Complete" : "Paused"}
          </p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-3 gap-2">
        {PRESETS.map((minutes) => (
          <button
            key={minutes}
            type="button"
            onClick={() => handlePreset(minutes)}
            className={`rounded-xl border px-2 py-2 text-sm transition ${
              duration === minutes
                ? "border-ember-400/60 bg-ember-400/15 text-ember-300"
                : "border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25 hover:text-white"
            }`}
          >
            {minutes} min
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => {
            if (secondsLeft === 0) {
              setSecondsLeft(duration * 60);
              secondsLeftRef.current = duration * 60;
              hasLogged.current = false;
            }
            setIsRunning(true);
          }}
          disabled={isRunning}
          className="rounded-xl bg-ember-400 px-2 py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-ember-300 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Start
        </button>
        <button
          type="button"
          onClick={() => setIsRunning(false)}
          disabled={!isRunning}
          className="rounded-xl border border-white/15 bg-white/[0.04] px-2 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Pause
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="rounded-xl border border-white/15 bg-white/[0.04] px-2 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10"
        >
          Reset
        </button>
      </div>

      {isSaving && (
        <p className="mt-4 text-center text-xs text-white/50">Saving session…</p>
      )}

      {result && !isSaving && (
        <div
          className={`mt-4 rounded-2xl border px-4 py-3 text-sm ${
            result.ok
              ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-100"
              : "border-rose-400/30 bg-rose-400/10 text-rose-100"
          }`}
        >
          {result.ok ? (
            <>
              <p className="font-semibold">
                {result.minutes} minutes logged
                {showGame ? ` · +${result.xp} XP · +${result.stars} stars` : ""}
              </p>
              {showGame && (
              <p className="mt-1 text-xs text-emerald-100/80">
                Streak is now {result.streak} days (best {result.longestStreak}) · level{" "}
                {result.level} {result.rank}
              </p>
              )}
              {showGame && result.freezesUsed > 0 && (
                <p className="mt-1 text-xs text-emerald-100/70">
                  A streak freeze covered {result.freezesUsed} missed day
                  {result.freezesUsed === 1 ? "" : "s"}.
                </p>
              )}
              {showGame && result.achievements.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs">
                  {result.achievements.map((badge) => (
                    <li key={badge.key}>
                      🏅 {badge.title} — {badge.days} day streak, +{badge.xp} XP, +{badge.stars}{" "}
                      stars
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p>{result.reason}</p>
          )}
        </div>
      )}
    </section>
  );
}
