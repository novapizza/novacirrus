import { useEffect, useRef, useState } from "react";
import {
  type Connection,
  type ConnectionKind,
  type ConnectionSecret,
  isS3Family,
} from "@/lib/cirrus/types";
import { api, getPlatform } from "@/lib/cirrus/ipc";
import { errText } from "@/lib/cirrus/errors";
import { Dialog } from "@/components/nova/Dialog";
import { Segmented } from "@/components/nova/Segmented";
import { Select, Toggle } from "@/components/nova/SettingsRows";
import { MessageBox } from "@/components/nova/MessageBox";
import { ColorSwatches } from "@/components/nova/ColorSwatches";
import { ACCENT_BUTTON, BUTTON, TEXT_FIELD } from "@/components/nova/button-classes";
import { formatColor, parseColor } from "@/shared/theme-colors";
import { useDialogFocus } from "./ConfirmDialog";

type Props = {
  open: boolean;
  onClose: () => void;
  initial?: Connection | null;
  onSaved?: (c: Connection) => void;
};

const KINDS: { id: ConnectionKind; label: string; desc: string }[] = [
  { id: "s3", label: "S3", desc: "Amazon S3" },
  { id: "r2", label: "R2", desc: "Cloudflare R2" },
  { id: "s3-compat", label: "S3-compatible", desc: "MinIO, B2, Wasabi…" },
  { id: "sftp", label: "SFTP", desc: "File transfer over SSH" },
  { id: "ftp", label: "FTP", desc: "Plain FTP, not encrypted" },
  { id: "ftps", label: "FTPS", desc: "FTP over TLS" },
];

/** The connection colour a new connection gets, and the Default swatch. */
const DEFAULT_COLOR = "oklch(0.62 0.19 255)";

/** NovaFinder's tag colours (NovaFinder/src/renderer/store/tagStore.ts,
 *  TAG_COLORS), lowercase so ColorSwatches can match a saved pick. */
const COLOR_PRESETS = [
  { value: "#ff5e58", name: "Red" },
  { value: "#ffa04d", name: "Orange" },
  { value: "#ffd04a", name: "Yellow" },
  { value: "#59d067", name: "Green" },
  { value: "#c974e2", name: "Purple" },
  { value: "#b0b0b0", name: "Grey" },
];

/** A colour as `#rrggbb` for the swatches and the picker (a hex stays as
 *  it is, so a preset still matches); a value they can't read shows as the
 *  default. */
function toHex(css: string): string {
  if (/^#[0-9a-f]{6}$/i.test(css)) return css.toLowerCase();
  try {
    return formatColor(parseColor(css));
  } catch {
    return formatColor(parseColor(DEFAULT_COLOR));
  }
}

const KEYCHAIN_LINE: Record<ReturnType<typeof getPlatform>, string> = {
  mac: "NovaCirrus keeps passwords and keys in the macOS Keychain.",
  win: "NovaCirrus keeps passwords and keys in Windows Credential Manager.",
  linux: "NovaCirrus keeps passwords and keys in the system keyring.",
};

/** A syntactically valid IPv4/IPv6 address, `localhost`, or a dotted domain. */
function isValidHost(host: string): boolean {
  if (host === "localhost") return true;
  // IPv4 with each octet in 0–255.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return host.split(".").every((o) => Number(o) <= 255);
  }
  // IPv6 (loose: hex groups and colons).
  if (host.includes(":")) return /^[0-9a-fA-F:]+$/.test(host) && host.split(":").length >= 3;
  // Domain: one or more labels then an alphabetic TLD (requires at least one dot).
  return /^(?=.{1,253}$)([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/.test(host);
}

/** A valid http(s) URL, for the S3 endpoint override. */
function isValidUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function emptyConnection(): Connection {
  return {
    id: "",
    name: "",
    kind: "s3",
    host: "",
    port: null,
    region: "",
    endpoint: "",
    bucket: "",
    defaultPath: "",
    username: "",
    usePathStyle: false,
    ftpMode: "passive",
    ftpsImplicit: false,
    color: DEFAULT_COLOR,
  };
}

/** A message box under the fields: a failure or a test result. */
type Notice = { kind: "error" | "success"; message: string; detail?: string };

/** The New connection and Edit connection dialog (NovaCirrus guide ›
 *  Dialogs). */
export function ConnectSheet({ open, onClose, initial, onSaved }: Props) {
  const [conn, setConn] = useState<Connection>(initial ?? emptyConnection());
  const [secret, setSecret] = useState<ConnectionSecret>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // SFTP auth is either/or: a password OR a private key, never both.
  const [sshAuth, setSshAuth] = useState<"password" | "key">("password");
  // Per-kind drafts: what you typed under one kind is kept for that kind, but
  // never cloned into another. Switching tabs snapshots the current kind here
  // and restores the target kind's own draft (or a clean form if none yet).
  type Draft = { conn: Connection; secret: ConnectionSecret; sshAuth: "password" | "key" };
  const [drafts, setDrafts] = useState<Partial<Record<ConnectionKind, Draft>>>({});

  const anchor = useDialogFocus(open, false);
  // The colour row, to tell whether its Custom picker is open: Esc or a
  // press outside then closes only the picker (Nova › Callouts), not the
  // dialog.
  const swatchesRef = useRef<HTMLDivElement>(null);
  const pressClosedPicker = useRef(false);
  const pickerOpen = () => !!swatchesRef.current?.querySelector('[role="dialog"]');
  useEffect(() => {
    if (!open) return;
    // Registered before the picker's own listener, so it sees the picker
    // still open on the press that closes it.
    const onDown = () => {
      if (!pickerOpen()) return;
      pressClosedPicker.current = true;
      // Only for this press: its mousedown comes in the same task.
      setTimeout(() => {
        pressClosedPicker.current = false;
      }, 0);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open]);
  const cancel = () => {
    if (pickerOpen() || pressClosedPicker.current) return;
    onClose();
  };

  useEffect(() => {
    if (open) {
      setConn(initial ?? emptyConnection());
      setSecret({});
      setNotice(null);
      setSshAuth("password");
      setDrafts({});
    }
  }, [open, initial]);

  // Switching method drops the other credential so we never submit both.
  const chooseSshAuth = (method: "password" | "key") => {
    setSshAuth(method);
    setSecret((s) =>
      method === "password"
        ? { ...s, privateKeyPem: "", passphrase: "" }
        : { ...s, password: "" },
    );
  };

  const update = <K extends keyof Connection>(key: K, value: Connection[K]) =>
    setConn((c) => ({ ...c, [key]: value }));

  // Switching kind keeps what you typed for the current kind (snapshotted into
  // drafts) and restores the target kind's own draft; values are never cloned
  // across kinds. Identity (id/createdAt/color) is preserved so an in-progress
  // edit still targets the same saved connection, in the colour picked last.
  const changeKind = (kind: ConnectionKind) => {
    if (kind === conn.kind) return;
    setDrafts((d) => ({ ...d, [conn.kind]: { conn, secret, sshAuth } }));
    const saved = drafts[kind];
    if (saved) {
      setConn({ ...saved.conn, color: conn.color });
      setSecret(saved.secret);
      setSshAuth(saved.sshAuth);
    } else {
      setConn((c) => ({ ...emptyConnection(), kind, id: c.id, createdAt: c.createdAt, color: c.color }));
      setSecret({});
      setSshAuth("password");
    }
    setNotice(null);
  };

  async function save({ test }: { test: boolean }) {
    if (!valid) return; // guarded; the buttons are also disabled while invalid
    setSaving(true);
    setNotice(null);
    try {
      const saved = await api.upsertConnection(conn, secret);
      if (test) {
        try {
          const msg = await api.testConnection(saved.id);
          // The backend says "OK: connected, cwd=/home/deploy"; the box
          // already says it worked.
          const detail = msg.replace(/^OK\s*[—:-]?\s*/, "");
          setNotice({ kind: "success", message: "Connected", detail: detail || undefined });
        } catch (e) {
          setNotice({ kind: "error", message: "Couldn't connect", detail: errText(e) });
          return;
        }
      }
      onSaved?.(saved);
      if (!test) onClose();
    } catch (e) {
      setNotice({ kind: "error", message: "Couldn't save connection", detail: errText(e) });
    } finally {
      setSaving(false);
    }
  }

  const showS3 = isS3Family(conn.kind);
  const showSsh = conn.kind === "sftp";
  const showFtp = conn.kind === "ftp" || conn.kind === "ftps";

  // Required fields per kind, so we never persist a blank/unusable connection.
  // On edit, secrets aren't reloaded into the form (they live in the keychain),
  // so credential fields are only required when creating a new connection.
  const isEdit = !!initial?.id;
  const t = (v?: string | null) => (v ?? "").trim();
  const problems: string[] = [];
  if (!t(conn.name)) problems.push("Name");
  if (showS3) {
    if (conn.kind === "r2" || conn.kind === "s3-compat") {
      if (!t(conn.endpoint)) problems.push("Endpoint URL");
      else if (!isValidUrl(t(conn.endpoint))) problems.push("a valid endpoint URL (https://…)");
    }
    if (!isEdit) {
      if (!t(secret.accessKeyId)) problems.push("Access key ID");
      if (!t(secret.secretAccessKey)) problems.push("Secret access key");
    }
  }
  if (showSsh || showFtp) {
    // Host must be a real IP or domain, not just any non-empty string.
    if (!t(conn.host)) problems.push("Host");
    else if (!isValidHost(t(conn.host))) problems.push("a valid host (IP or domain)");
    // No anonymous / default credentials: an explicit username is always required.
    if (!t(conn.username)) problems.push("Username");
  }
  if (!isEdit) {
    // A real credential is required (default/empty is not accepted).
    if (showSsh) {
      if (sshAuth === "password" && !t(secret.password)) problems.push("Password");
      if (sshAuth === "key" && !t(secret.privateKeyPem)) problems.push("Private key");
    }
    if (showFtp && !t(secret.password)) problems.push("Password");
  }
  const valid = problems.length === 0;

  if (!open) return null;

  // The saved colour as the swatches see it: the default colour is the
  // Default swatch (null); anything else as hex.
  const colorValue = !conn.color || conn.color === DEFAULT_COLOR ? null : toHex(conn.color);

  return (
    <Dialog
      title={isEdit ? "Edit connection" : "New connection"}
      body={KEYCHAIN_LINE[getPlatform()]}
      onCancel={cancel}
      width={600}
      buttons={
        <>
          <button type="button" onClick={onClose} disabled={saving} className={BUTTON}>
            Cancel
          </button>
          <button type="button" onClick={() => save({ test: true })} disabled={saving || !valid} className={BUTTON}>
            Save and test
          </button>
          <button type="button" onClick={() => save({ test: false })} disabled={saving || !valid} className={ACCENT_BUTTON}>
            {saving ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <div ref={anchor} className="flex flex-col gap-2">
        <Segmented
          stretch
          value={conn.kind}
          onChange={changeKind}
          options={KINDS.map((k) => ({ key: k.id, label: k.label }))}
        />
        <p className="text-xs text-fg-secondary">{KINDS.find((k) => k.id === conn.kind)?.desc}</p>
      </div>

      {/* Outside the scrolling fields, so the colour picker's callout isn't
          clipped by them. */}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name" value={conn.name} onChange={(v) => update("name", v)} placeholder="Production Web" autoFocus />
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-fg">Choose colour</span>
          <div ref={swatchesRef} className="h-8 flex items-center">
            <ColorSwatches
              kind="content"
              value={colorValue}
              defaultColor={DEFAULT_COLOR}
              presets={COLOR_PRESETS}
              onChange={(next) => update("color", next ?? DEFAULT_COLOR)}
              onPreview={() => {}}
              clamp={toHex}
              label="colour"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 max-h-[min(420px,calc(100vh-360px))] overflow-y-auto">
        {showS3 && (
          <>
            <div className="col-span-2">
              <Field
                label="Endpoint URL"
                value={conn.endpoint ?? ""}
                onChange={(v) => update("endpoint", v)}
                placeholder={
                  conn.kind === "r2"
                    ? "https://<account>.r2.cloudflarestorage.com"
                    : conn.kind === "s3-compat"
                      ? "https://s3.example.com"
                      : "Leave empty for AWS"
                }
              />
            </div>
            <Field label="Region" value={conn.region ?? ""} onChange={(v) => update("region", v)} placeholder="auto" />
            <Field label="Default bucket" value={conn.bucket ?? ""} onChange={(v) => update("bucket", v)} placeholder="Optional" />
            <div className="col-span-2">
              <Field label="Default path" value={conn.defaultPath ?? ""} onChange={(v) => update("defaultPath", v)} placeholder="Optional" />
            </div>
            <div className="col-span-2">
              <Field
                label="Access key ID"
                value={secret.accessKeyId ?? ""}
                onChange={(v) => setSecret((s) => ({ ...s, accessKeyId: v }))}
                placeholder="AKIA…"
              />
            </div>
            <div className="col-span-2">
              <Field
                label="Secret access key"
                value={secret.secretAccessKey ?? ""}
                onChange={(v) => setSecret((s) => ({ ...s, secretAccessKey: v }))}
                placeholder="••••••••"
                type="password"
              />
            </div>
            <label className="col-span-2 flex items-center justify-between gap-6">
              <span className="min-w-0">
                <span className="block text-[11px] font-semibold text-fg">Use path-style addresses</span>
                <span className="block mt-1 text-[10px] font-medium text-fg-secondary">
                  MinIO and some other S3-compatible servers need it.
                </span>
              </span>
              <Toggle checked={conn.usePathStyle} onChange={(v) => update("usePathStyle", v)} label="Use path-style addresses" />
            </label>
          </>
        )}

        {(showSsh || showFtp) && (
          <>
            <Field label="Host" value={conn.host ?? ""} onChange={(v) => update("host", v)} placeholder="example.com" />
            <Field
              label="Port"
              value={conn.port?.toString() ?? ""}
              onChange={(v) => update("port", v ? Number(v) : null)}
              placeholder={showSsh ? "22" : conn.kind === "ftps" && conn.ftpsImplicit ? "990" : "21"}
            />
            {showFtp && (
              <>
                <Labelled label="Transfer mode">
                  <Select
                    full
                    label="Transfer mode"
                    value={conn.ftpMode ?? "passive"}
                    onChange={(v) => update("ftpMode", v as Connection["ftpMode"])}
                    options={[
                      { value: "passive", label: "Passive (PASV)" },
                      { value: "extended-passive", label: "Extended passive (EPSV)" },
                      { value: "active", label: "Active (PORT)" },
                    ]}
                  />
                </Labelled>
                {conn.kind === "ftps" && (
                  <Labelled label="TLS negotiation">
                    <Select
                      full
                      label="TLS negotiation"
                      value={conn.ftpsImplicit ? "implicit" : "explicit"}
                      onChange={(v) => update("ftpsImplicit", v === "implicit")}
                      options={[
                        { value: "explicit", label: "Explicit (AUTH TLS, port 21)" },
                        { value: "implicit", label: "Implicit (TLS on connect, port 990)" },
                      ]}
                    />
                  </Labelled>
                )}
              </>
            )}
            <Field label="Username" value={conn.username ?? ""} onChange={(v) => update("username", v)} placeholder="deploy" />
            {showFtp && (
              <div className={conn.kind === "ftp" ? "col-span-2" : undefined}>
                <Field
                  label="Password"
                  value={secret.password ?? ""}
                  onChange={(v) => setSecret((s) => ({ ...s, password: v }))}
                  placeholder="••••••••"
                  type="password"
                />
              </div>
            )}
            {showSsh && (
              <>
                <div>
                  <Labelled label="Authentication">
                    <Segmented
                      stretch
                      value={sshAuth}
                      onChange={chooseSshAuth}
                      options={[
                        { key: "password", label: "Password" },
                        { key: "key", label: "Private key" },
                      ]}
                    />
                  </Labelled>
                </div>

                {sshAuth === "password" ? (
                  <div className="col-span-2">
                    <Field
                      label="Password"
                      value={secret.password ?? ""}
                      onChange={(v) => setSecret((s) => ({ ...s, password: v }))}
                      placeholder="••••••••"
                      type="password"
                    />
                  </div>
                ) : (
                  <>
                    <div className="col-span-2">
                      <Field
                        label="Private key (PEM)"
                        value={secret.privateKeyPem ?? ""}
                        onChange={(v) => setSecret((s) => ({ ...s, privateKeyPem: v }))}
                        placeholder="-----BEGIN OPENSSH PRIVATE KEY-----…"
                        type="password"
                      />
                    </div>
                    <div className="col-span-2">
                      <Field
                        label="Key passphrase"
                        value={secret.passphrase ?? ""}
                        onChange={(v) => setSecret((s) => ({ ...s, passphrase: v }))}
                        placeholder="Optional"
                        type="password"
                      />
                    </div>
                  </>
                )}
                <div className="col-span-2">
                  <MessageBox
                    kind="info"
                    message="NovaCirrus trusts a server's host key the first time and refuses it if it changes."
                  />
                </div>
              </>
            )}
          </>
        )}
      </div>

      {notice && <MessageBox kind={notice.kind} message={notice.message} detail={notice.detail} />}
      {!valid && !notice && (
        <p className="text-xs text-fg-secondary">Required to save: {problems.join(", ")}.</p>
      )}
    </Dialog>
  );
}

/** A label at the Item rank, 4px over its control (copied from Settings ›
 *  Row: label over description). */
function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold text-fg">{label}</span>
      {children}
    </div>
  );
}

function Field({
  label,
  placeholder,
  type = "text",
  value,
  onChange,
  autoFocus,
}: {
  label: string;
  placeholder?: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold text-fg">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        // Stop the webview from remembering values across connections and
        // offering / copying one connection's input into another's form.
        autoComplete={type === "password" ? "new-password" : "off"}
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        data-1p-ignore
        data-lpignore="true"
        className={`${TEXT_FIELD} w-full`}
      />
    </label>
  );
}
