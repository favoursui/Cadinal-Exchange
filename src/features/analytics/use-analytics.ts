import { useCallback, useSyncExternalStore } from "react";
import { api } from "@/features/trading/api";

type Snapshot = {
  data?: Record<string, unknown>;
  receivedAt?: string;
  delayedSince?: string;
  failed?: boolean;
};
type Subscription = {
  snapshot: Snapshot;
  listeners: Set<() => void>;
  controller: AbortController;
  timer?: ReturnType<typeof setTimeout>;
};

const pending: Snapshot = {};
const subscriptions = new Map<string, Subscription>();

async function refresh(path: string, entry: Subscription) {
  const { signal } = entry.controller;
  try {
    const data = await api("/v1/analytics/" + path, undefined, signal);
    if (signal.aborted) return;
    const receivedAt = new Date().toISOString();
    entry.snapshot = data.status === "delayed" && typeof data.checkedAt === "string"
      ? { data: { ...data, status: "ready" }, receivedAt, delayedSince: data.checkedAt }
      : { data, receivedAt };
  } catch {
    if (signal.aborted) return;
    const last = entry.snapshot;
    entry.snapshot = last.data?.status === "ready"
      ? { ...last, delayedSince: last.delayedSince ?? last.receivedAt }
      : { failed: true };
  }
  entry.timer = setTimeout(() => void refresh(path, entry), 30_000);
  entry.listeners.forEach(notify => notify());
}

// Share requests and polling only while a chart using this exact query is mounted.
export function subscribeAnalytics(path: string, notify: () => void) {
  let entry = subscriptions.get(path);
  if (!entry) {
    entry = { snapshot: pending, listeners: new Set(), controller: new AbortController() };
    subscriptions.set(path, entry);
    void refresh(path, entry);
  }
  entry.listeners.add(notify);
  return () => {
    entry.listeners.delete(notify);
    if (!entry.listeners.size) {
      clearTimeout(entry.timer);
      entry.controller.abort();
      subscriptions.delete(path);
    }
  };
}

export function analyticsSnapshot(path: string) {
  return subscriptions.get(path)?.snapshot ?? pending;
}

export function useAnalytics<T>(path: string, label: string, decode: (data: Record<string, unknown>) => T) {
  const snapshot = useSyncExternalStore(
    useCallback(notify => subscribeAnalytics(path, notify), [path]),
    () => analyticsSnapshot(path),
    () => pending,
  );
  const { data, delayedSince } = snapshot;
  let message = "Loading " + label;
  let value: T | undefined;
  if (data?.status === "indexing") {
    message = "Indexing " + label;
    if (typeof data.lastScannedBlock === "string" && /^\d+$/.test(data.lastScannedBlock)) {
      message += " · block " + data.lastScannedBlock;
    }
  } else if (data?.status === "disabled") {
    message = "Fee collection disabled";
  } else if (data || snapshot.failed) {
    message = label[0].toUpperCase() + label.slice(1) + " unavailable";
    if (data?.status === "ready") {
      try {
        value = decode(data);
      } catch {
        // Reject malformed snapshots instead of substituting a zero.
      }
    }
  }
  const delay = delayedSince && value !== undefined
    ? "Updates delayed · " + new Date(delayedSince).toLocaleString()
    : "";
  return { value, message, delay };
}
