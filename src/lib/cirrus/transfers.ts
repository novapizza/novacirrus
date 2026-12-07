import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { api } from "./ipc";
import type { AppError, Transfer, TransferJob, TransferEvent } from "./types";

/// A transfer queue with real scheduling: jobs are enqueued, run up to a
/// concurrency limit (per-connection serialized for SFTP/FTP), and can be
/// canceled, paused/resumed, and retried. The backend owns the byte-pushing and
/// emits `transfer` events keyed by the job id the scheduler assigned; this
/// module turns those into live rows with throughput/ETA.

/** A job description without an id — the scheduler assigns the id on enqueue. */
export type NewTransferJob = Omit<TransferJob, "id">;

export const DEFAULT_CONCURRENCY = 3;
export const MAX_CONCURRENCY = 8;
/** Minimum gap between throughput samples, so the rate isn't dominated by noise. */
const SAMPLE_MS = 400;

let unlisten: UnlistenFn | null = null;
const subscribers = new Set<(t: Transfer[]) => void>();
const controlSubs = new Set<(c: QueueControls) => void>();
const settledSubs = new Set<(t: Transfer) => void>();
const state = new Map<string, Transfer>();

let concurrency = DEFAULT_CONCURRENCY;
let paused = false;

export type QueueControls = { concurrency: number; paused: boolean };

function emit() {
  // Newest first; `startedAt` is the enqueue time, so order is stable across
  // a row's lifecycle (it isn't reset when the transfer actually starts).
  const list = Array.from(state.values()).sort((a, b) => b.startedAt - a.startedAt);
  for (const s of subscribers) s(list);
}

function emitControls() {
  const c: QueueControls = { concurrency, paused };
  for (const s of controlSubs) s(c);
}

function asAppError(e: unknown): AppError {
  if (e && typeof e === "object" && "summary" in e) return e as AppError;
  return {
    category: "unknown",
    retryable: false,
    summary: typeof e === "string" ? e : "Transfer failed",
  };
}

async function ensureListener() {
  if (unlisten) return;
  unlisten = await listen<TransferEvent>("transfer", (e) => {
    const p = e.payload;
    const now = Date.now();
    const cur = state.get(p.id);
    switch (p.type) {
      case "start":
        if (cur) {
          state.set(p.id, {
            ...cur,
            name: p.name || cur.name,
            total: p.total,
            direction: p.direction,
            status: cur.status === "queued" ? "active" : cur.status,
            sample: cur.sample ?? { at: now, bytes: 0 },
          });
        }
        break;
      case "progress":
        if (cur) state.set(p.id, applyProgress(cur, p.transferred, p.total || cur.total, now));
        break;
      case "done":
        if (cur) {
          const done = { ...cur, status: "done" as const, transferred: cur.total || cur.transferred, speed: undefined, sample: undefined };
          state.set(p.id, done);
          for (const s of settledSubs) s(done);
          pump();
        }
        break;
      case "error":
        if (cur) {
          state.set(p.id, { ...cur, status: "error", error: p.error, speed: undefined, sample: undefined });
          pump();
        }
        break;
      case "canceled":
        if (cur) {
          state.set(p.id, { ...cur, status: "canceled", speed: undefined, sample: undefined });
          pump();
        }
        break;
    }
    emit();
  });
}

/** Fold a progress tick into a row, refreshing the smoothed throughput when a
 *  full sample window has elapsed (an EMA keeps the rate readable). */
function applyProgress(cur: Transfer, transferred: number, total: number, now: number): Transfer {
  const sample = cur.sample;
  if (sample) {
    const dt = (now - sample.at) / 1000;
    if (dt >= SAMPLE_MS / 1000) {
      const inst = Math.max(0, (transferred - sample.bytes) / dt);
      const speed = cur.speed == null ? inst : cur.speed * 0.6 + inst * 0.4;
      return { ...cur, transferred, total, speed, sample: { at: now, bytes: transferred } };
    }
  }
  return { ...cur, transferred, total };
}

// ----- Scheduler -----

function activeCount(): number {
  let n = 0;
  for (const t of state.values()) if (t.status === "active") n++;
  return n;
}

/** Start as many queued jobs as the concurrency limit (and per-connection
 *  serialization) allow. Safe to call often — it's a no-op when full or paused. */
function pump() {
  if (paused) return;
  let active = activeCount();
  if (active >= concurrency) return;
  // Connections with a live transfer, for the serial (SFTP/FTP) gate.
  const busy = new Set<string>();
  for (const t of state.values()) if (t.status === "active") busy.add(t.job.connectionId);

  for (const t of state.values()) {
    if (active >= concurrency) break;
    if (t.status !== "queued") continue;
    if (t.job.serial && busy.has(t.job.connectionId)) continue;
    start(t);
    active++;
    busy.add(t.job.connectionId);
  }
}

function start(t: Transfer) {
  const now = Date.now();
  state.set(t.id, { ...t, status: "active", sample: { at: now, bytes: 0 } });
  emit();
  const job = t.job;
  const run =
    job.direction === "up"
      ? api.remoteUpload(job.connectionId, job.src, job.dest, job.id)
      : api.remoteDownload(job.connectionId, job.src, job.dest, job.id);

  run
    .then(() => {
      // Safety net: the `done` event normally settles the row; if it was lost,
      // a clean command return still marks it done.
      const c = state.get(job.id);
      if (c && c.status === "active") {
        state.set(job.id, { ...c, status: "done", transferred: c.total || c.transferred, speed: undefined, sample: undefined });
        emit();
      }
    })
    .catch((err) => {
      const c = state.get(job.id);
      if (c && c.status === "active") {
        state.set(job.id, { ...c, status: "error", error: asAppError(err), speed: undefined, sample: undefined });
        emit();
      }
    })
    .finally(() => pump());
}

/** Enqueue jobs; each gets a fresh id and starts as soon as a slot frees. */
export function enqueueTransfers(jobs: NewTransferJob[]) {
  ensureListener();
  const now = Date.now();
  for (const j of jobs) {
    const id = crypto.randomUUID();
    const job: TransferJob = { ...j, id };
    state.set(id, {
      id,
      name: j.name,
      direction: j.direction,
      total: 0,
      transferred: 0,
      status: "queued",
      startedAt: now,
      job,
    });
  }
  emit();
  pump();
}

/** Cancel a queued job (drop it) or an in-flight one (abort it in the backend). */
export function cancelTransfer(id: string) {
  const t = state.get(id);
  if (!t) return;
  if (t.status === "queued") {
    state.set(id, { ...t, status: "canceled" });
    emit();
    pump();
    return;
  }
  if (t.status === "active") {
    // The backend emits a `canceled` event when the abort lands.
    api.cancelTransfer(id).catch(() => {});
  }
}

/** Re-run a failed or canceled transfer as a fresh job. */
export function retryTransfer(id: string) {
  const t = state.get(id);
  if (!t || (t.status !== "error" && t.status !== "canceled")) return;
  state.delete(id);
  const { id: _omit, ...job } = t.job;
  enqueueTransfers([job]);
}

/** Re-run every failed transfer. */
export function retryAllFailed() {
  const jobs: NewTransferJob[] = [];
  for (const [id, t] of state) {
    if (t.status === "error") {
      const { id: _omit, ...job } = t.job;
      jobs.push(job);
      state.delete(id);
    }
  }
  if (jobs.length) enqueueTransfers(jobs);
}

export function setConcurrency(n: number) {
  concurrency = Math.max(1, Math.min(MAX_CONCURRENCY, Math.round(n)));
  emitControls();
  pump();
}

/** Pause the queue: in-flight transfers keep running, but no new ones start. */
export function pauseQueue() {
  paused = true;
  emitControls();
}

export function resumeQueue() {
  paused = false;
  emitControls();
  pump();
}

export function clearDoneTransfers() {
  for (const [id, t] of state) {
    if (t.status === "done" || t.status === "error" || t.status === "canceled") state.delete(id);
  }
  emit();
}

export function dismissTransfer(id: string) {
  const t = state.get(id);
  if (!t || t.status === "active" || t.status === "queued") return;
  state.delete(id);
  emit();
}

// ----- Hooks -----

export function useTransfers(): Transfer[] {
  const [list, setList] = useState<Transfer[]>([]);
  useEffect(() => {
    subscribers.add(setList);
    ensureListener();
    setList(Array.from(state.values()).sort((a, b) => b.startedAt - a.startedAt));
    return () => {
      subscribers.delete(setList);
    };
  }, []);
  return list;
}

/** Subscribe to successfully completed transfers — used to refresh the affected
 *  pane once a download/upload lands. Returns an unsubscribe fn. */
export function onTransferSettled(cb: (t: Transfer) => void): () => void {
  settledSubs.add(cb);
  return () => {
    settledSubs.delete(cb);
  };
}

export function useQueueControls(): QueueControls {
  const [c, setC] = useState<QueueControls>({ concurrency, paused });
  useEffect(() => {
    controlSubs.add(setC);
    setC({ concurrency, paused });
    return () => {
      controlSubs.delete(setC);
    };
  }, []);
  return c;
}
