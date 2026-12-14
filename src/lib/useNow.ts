"use client";

import { useSyncExternalStore } from "react";

const MINUTE_MS = 60_000;

// The clock, to the minute. The server snapshot is null: the server and the
// first client render both show no relative time, so the HTML always matches
// and the real "x ago" appears right after hydration. Re-checked every minute,
// so "just now" does not stay on screen for an hour.
function subscribe(onChange: () => void): () => void {
  const timer = setInterval(onChange, MINUTE_MS);
  return () => clearInterval(timer);
}

const minuteNow = () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;

export function useNow(): number | null {
  return useSyncExternalStore(subscribe, minuteNow, () => null);
}
