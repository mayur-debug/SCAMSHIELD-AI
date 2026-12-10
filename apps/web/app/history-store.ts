"use client";
import { useSyncExternalStore } from "react";
import type { AnalysisResult } from "@scamshield/shared-types";
import {
  decodeState,
  defaultHistory,
  historyKey,
  toSummary,
  mergeHistory,
  type HistoryState,
  type ScanSummary,
} from "../lib/history";

const listeners = new Set<() => void>();
const initial = { ...defaultHistory(), ready: false, error: "" };
let snapshot = initial;
const lockName = "scamshield-history-v1";
export const clearEvent = "scamshield-clear";
function publish(state: HistoryState, error = "") {
  const next = { ...state, ready: true, error };
  if (JSON.stringify(next) === JSON.stringify(snapshot)) return;
  snapshot = next;
  listeners.forEach((listener) => listener());
}
function refresh() {
  try {
    publish(decodeState(localStorage.getItem(historyKey)));
  } catch {
    publish(
      defaultHistory(),
      "Saved history is unavailable or invalid. Storage may be blocked or full. You can clear application data in Privacy settings.",
    );
  }
}
async function mutate(
  change: (state: HistoryState) => HistoryState,
): Promise<HistoryState> {
  if (!navigator.locks)
    throw new Error(
      "Saving history requires a browser with Web Locks support.",
    );
  try {
    return await navigator.locks.request(lockName, () => {
      const previous = decodeState(localStorage.getItem(historyKey));
      const next = change(previous);
      if (
        JSON.stringify(next) !== JSON.stringify(previous) ||
        localStorage.getItem(historyKey) !== null
      ) {
        localStorage.setItem(historyKey, JSON.stringify(next));
      }
      publish(next);
      return next;
    });
  } catch {
    refresh();
    throw new Error(
      "History could not be updated. Check browser storage permissions and available space.",
    );
  }
}
function cleanupExpired() {
  refresh();
  if (localStorage.getItem(historyKey) !== null && !snapshot.error)
    void mutate((state) => state).catch(() => {});
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", cleanupExpired);
    window.addEventListener(clearEvent, refresh);
    try {
      cleanupExpired();
    } catch {
      refresh();
    }
  }
  const timer = setInterval(() => {
    try {
      cleanupExpired();
    } catch {
      refresh();
    }
  }, 60000);
  return () => {
    clearInterval(timer);
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", cleanupExpired);
      window.removeEventListener(clearEvent, refresh);
    }
  };
}
export function useHistory() {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => initial,
  );
}
export function configureHistory(enabled: boolean, retentionDays: 7 | 30 | 90) {
  return mutate((state) => ({
    ...state,
    enabled,
    retentionDays,
    scans: mergeHistory([], state.scans, retentionDays),
  }));
}
export async function saveResult(result: AnalysisResult): Promise<boolean> {
  if (!navigator.locks && !snapshot.enabled) return false;
  let saved = false;
  await mutate((state) => {
    if (!state.enabled) return state;
    saved = true;
    return {
      ...state,
      scans: mergeHistory(
        state.scans,
        [toSummary(result)],
        state.retentionDays,
      ),
    };
  });
  return saved;
}
export function deleteScan(id: string) {
  return mutate((state) => ({
    ...state,
    scans: state.scans.filter((scan) => scan.id !== id),
  }));
}
export function clearHistory() {
  return mutate((state) => ({ ...state, scans: [] }));
}
export function importHistory(scans: ScanSummary[]) {
  return mutate((state) => {
    if (!state.enabled)
      throw new Error("Enable scan history before importing.");
    return {
      ...state,
      scans: mergeHistory(state.scans, scans, state.retentionDays),
    };
  });
}
export async function clearStoredHistory() {
  const clear = () => {
    localStorage.removeItem(historyKey);
    localStorage.removeItem("scamshield-theme");
    publish(defaultHistory());
  };
  if (navigator.locks) await navigator.locks.request(lockName, clear);
  else clear();
  window.dispatchEvent(new Event(clearEvent));
  const channel = new BroadcastChannel(clearEvent);
  channel.postMessage("clear");
  channel.close();
}
