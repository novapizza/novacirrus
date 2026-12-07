export type ConnectionKind = "s3" | "r2" | "s3-compat" | "sftp" | "ftp" | "ftps";

export const KIND_LABEL: Record<ConnectionKind, string> = {
  s3: "S3",
  r2: "R2",
  "s3-compat": "S3-compatible",
  sftp: "SFTP",
  ftp: "FTP",
  ftps: "FTPS",
};

export const S3_KINDS: ConnectionKind[] = ["s3", "r2", "s3-compat"];
export const isS3Family = (k: ConnectionKind) => S3_KINDS.includes(k);

/** FTP/FTPS data-channel mode (mirrors the Rust `FtpMode`). */
export type FtpMode = "active" | "passive" | "extended-passive";

/** What a backend can do. Mirrors the Rust `Caps`; derived from `kind` server-side.
 *  Prefer keying UI behavior off these over checking the connection kind. */
export type Caps = {
  multipart: boolean;
  resume: boolean;
  virtualBuckets: boolean;
  /** Server-side copy/duplicate (S3 family). SFTP/FTP have no copy primitive. */
  serverSideCopy: boolean;
};

export type Connection = {
  id: string;
  name: string;
  kind: ConnectionKind;
  host?: string | null;
  port?: number | null;
  region?: string | null;
  endpoint?: string | null;
  bucket?: string | null;
  defaultPath?: string | null;
  username?: string | null;
  usePathStyle: boolean;
  ftpMode?: FtpMode | null;
  ftpsImplicit?: boolean;
  color: string;
  createdAt?: string | null;
  /** Capability profile from the backend. Present on connections returned by
   *  `list`/`upsert`; absent on unsaved drafts built in the UI. */
  caps?: Caps;
};

export type ConnectionSecret = {
  accessKeyId?: string | null;
  secretAccessKey?: string | null;
  sessionToken?: string | null;
  password?: string | null;
  privateKeyPem?: string | null;
  passphrase?: string | null;
};

export type LocalEntry = {
  name: string;
  path: string;
  kind: "folder" | "file";
  size?: number | null;
  modified?: string | null;
  hidden: boolean;
};

export type ObjectEntry = {
  key: string;
  name: string;
  kind: "folder" | "file";
  size?: number | null;
  modified?: string | null;
  etag?: string | null;
};

export type TransferEvent =
  | { type: "start"; id: string; name: string; total: number; direction: "up" | "down" }
  | { type: "progress"; id: string; transferred: number; total: number }
  | { type: "done"; id: string }
  | { type: "error"; id: string; error: AppError }
  | { type: "canceled"; id: string };

export type LogLevel = "debug" | "info" | "warn" | "error";

/** Structured error IR mirrored from the Rust `AppError`. */
export type ErrorCategory =
  | "auth"
  | "permission"
  | "not-found"
  | "network"
  | "tls"
  | "protocol"
  | "rate-limited"
  | "redirect"
  | "client"
  | "server"
  | "config"
  | "io"
  | "unknown";

export type StatusCode = { proto: "http" | "ftp" | "sftp" | "os"; value: number };

export type AppError = {
  category: ErrorCategory;
  connector?: string | null;
  phase?: string | null;
  code?: StatusCode | null;
  retryable: boolean;
  summary: string;
  detail?: string | null;
  remediation?: string | null;
};

export type LogEntry = {
  id: string;
  ts: number; // epoch millis
  level: LogLevel;
  scope: string; // "connection" | "transfer" | ...
  connector?: string | null;
  phase?: string | null; // "tls" | "passive" | "auth" | "transfer" | ...
  code?: StatusCode | null;
  category?: ErrorCategory | null; // set on error lines
  message: string;
  connection?: string | null;
  fields?: Record<string, unknown>;
};

/** A row in a file pane — the UI-facing shape both panes render. */
export type FileNode = {
  name: string;
  kind: "folder" | "file";
  size?: number;
  /** Last change as epoch milliseconds. FilePane shows it as
   *  `YYYY-MM-DD HH:MM` (24-hour, local time) and sorts by it. */
  modifiedAt?: number;
  /** Old display string, no longer read. Drop it once routes/index.tsx
   *  passes `modifiedAt`. */
  modified?: string;
  ext?: string;
};

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** A unit of transfer work the scheduler can run, cancel, and re-run (retry).
 *  `src`/`dest` are the backend command arguments: for an upload, `src` is the
 *  local path and `dest` the remote target; for a download, `src` is the remote
 *  path and `dest` the local target. */
export type TransferJob = {
  id: string;
  connectionId: string;
  direction: "up" | "down";
  src: string;
  dest: string;
  name: string;
  /** SFTP/FTP share one control connection, so the scheduler runs at most one
   *  transfer per connection for them; S3 (multipart) runs them in parallel. */
  serial: boolean;
};

export type TransferStatus = "queued" | "active" | "done" | "error" | "canceled";

export type Transfer = {
  id: string;
  name: string;
  direction: "up" | "down";
  total: number;
  transferred: number;
  status: TransferStatus;
  error?: AppError;
  startedAt: number;
  /** Smoothed throughput in bytes/sec while active (set from progress ticks). */
  speed?: number;
  /** Last progress sample, for computing `speed`. */
  sample?: { at: number; bytes: number };
  /** The originating job, kept so a failed/canceled transfer can be retried. */
  job: TransferJob;
};

/** Human throughput, e.g. "4.2 MB/s". */
export function formatSpeed(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec)}/s`;
}

/** Human duration from seconds, e.g. "1m 05s" / "12s". */
export function formatEta(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return "";
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return `${m}m ${String(rem).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${String(m % 60).padStart(2, "0")}m`;
}
