use crate::connections::{Connection, ConnectionKind, ConnectionSecret, Store};
use crate::error::{Error, Result};
use crate::localfs::{self, LocalEntry};
use crate::logging::{log_error, LogBuilder};
use crate::remote::{self, Caps, Remote};
use crate::s3::{self, emit_transfer_canceled};
use crate::session::SessionPool;
use crate::taxonomy::{Level, Phase};
use crate::transfers::Transfers;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, State};

/// Stateful backends keep one live control connection; aborting a transfer
/// mid-stream leaves it unusable, so a canceled transfer evicts the session and
/// the next operation reconnects. S3 is stateless, so there is nothing to evict.
fn is_stateful(c: &Connection) -> bool {
    matches!(c.kind, ConnectionKind::Sftp | ConnectionKind::Ftp | ConnectionKind::Ftps)
}

/// A connection plus its capability profile, as the frontend sees it. `caps` is
/// derived (not persisted) so the UI can key behavior off capabilities instead
/// of matching on `kind`. The connection's own fields are flattened in, so this
/// is wire-compatible with the bare `Connection` shape plus a `caps` object.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionView {
    #[serde(flatten)]
    connection: Connection,
    caps: Caps,
}

impl ConnectionView {
    fn of(connection: Connection) -> Self {
        let caps = Caps::for_kind(connection.kind);
        Self { connection, caps }
    }
}

#[tauri::command]
pub async fn list_connections(store: State<'_, Arc<Store>>) -> Result<Vec<ConnectionView>> {
    Ok(store.list().into_iter().map(ConnectionView::of).collect())
}

#[tauri::command]
pub async fn upsert_connection(
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    connection: Connection,
    secret: Option<ConnectionSecret>,
) -> Result<ConnectionView> {
    // Drop any live session so edited host/credentials take effect on reconnect.
    pool.evict(&connection.id).await;
    store.upsert(connection, secret).map(ConnectionView::of)
}

#[tauri::command]
pub async fn delete_connection(
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    id: String,
) -> Result<()> {
    pool.disconnect(&id).await; // close any live session before the config is gone
    store.delete(&id)
}

/// Verify we can reach the remote. Dispatches to the right backend.
#[tauri::command]
pub async fn test_connection(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    id: String,
) -> Result<String> {
    let c = store.get(&id).ok_or_else(|| Error::NotFound(id.clone()))?;
    let s = store.read_secret(&id)?;
    LogBuilder::new(Level::Info, "connection")
        .connector(c.kind)
        .phase(Phase::Connect)
        .connection(Some(&c.name))
        .message("Testing connection")
        .emit(&app);
    match remote::test(&c, &s).await {
        Ok(msg) => {
            LogBuilder::new(Level::Info, "connection")
                .connector(c.kind)
                .phase(Phase::Connect)
                .connection(Some(&c.name))
                .message(&msg)
                .emit(&app);
            Ok(msg)
        }
        Err(e) => {
            log_error(&app, "connection", Some(&c.name), "Test failed", &e);
            Err(e)
        }
    }
}

/// Open and pool a live session (the explicit "Connect" action). The handshake
/// — and any auth / host-key failure — happens here, so the UI can show a
/// connecting state and surface errors before showing the remote as connected.
#[tauri::command]
pub async fn connect(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    id: String,
) -> Result<()> {
    let c = store.get(&id).ok_or_else(|| Error::NotFound(id.clone()))?;
    let s = store.read_secret(&id)?;
    LogBuilder::new(Level::Info, "connection")
        .connector(c.kind)
        .phase(Phase::Connect)
        .connection(Some(&c.name))
        .message("Connecting")
        .emit(&app);
    match pool.connect(&c, &s).await {
        Ok(()) => {
            LogBuilder::new(Level::Info, "connection")
                .connector(c.kind)
                .phase(Phase::Connect)
                .connection(Some(&c.name))
                .message("Connected")
                .emit(&app);
            Ok(())
        }
        Err(e) => {
            log_error(&app, "connection", Some(&c.name), "Connect failed", &e);
            Err(e)
        }
    }
}

/// Close a pooled session (the explicit "Disconnect" action). Idempotent.
#[tauri::command]
pub async fn disconnect(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    id: String,
) -> Result<()> {
    pool.disconnect(&id).await;
    if let Some(c) = store.get(&id) {
        LogBuilder::new(Level::Info, "connection")
            .connector(c.kind)
            .phase(Phase::Connect)
            .connection(Some(&c.name))
            .message("Disconnected")
            .emit(&app);
    }
    Ok(())
}

/// Whether a connection currently has a live pooled session.
#[tauri::command]
pub async fn is_connected(pool: State<'_, Arc<SessionPool>>, id: String) -> Result<bool> {
    Ok(pool.is_connected(&id).await)
}

/// Short, log-friendly form of a path: its last segment (or "/" for the root).
fn display_path(p: &str) -> String {
    let trimmed = p.trim_end_matches('/');
    if trimmed.is_empty() {
        return "/".to_string();
    }
    trimmed.rsplit('/').next().unwrap_or(trimmed).to_string()
}

// --- Unified remote commands (any backend) ---

#[tauri::command]
pub async fn remote_list(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    connection_id: String,
    path: String,
) -> Result<Vec<s3::ObjectEntry>> {
    let c = store.get(&connection_id).ok_or_else(|| Error::NotFound(connection_id.clone()))?;
    let s = store.read_secret(&connection_id)?;
    LogBuilder::new(Level::Debug, "connection")
        .connector(c.kind)
        .phase(Phase::List)
        .connection(Some(&c.name))
        .message(format!("List {}", display_path(&path)))
        .emit(&app);
    let backend = resolve_backend(&app, &pool, &c, &s).await?;
    match backend.list(&path).await {
        Ok(v) => {
            LogBuilder::new(Level::Debug, "connection")
                .connector(c.kind)
                .phase(Phase::List)
                .connection(Some(&c.name))
                .field("count", v.len() as i64)
                .message(format!("Listed {} item(s)", v.len()))
                .emit(&app);
            Ok(v)
        }
        Err(e) => {
            pool.note_op_error(&app, &connection_id, &e).await;
            log_error(&app, "connection", Some(&c.name), "List failed", &e);
            Err(e)
        }
    }
}

/// Resolve the live pooled backend for `c`, logging a connect failure. Shared by
/// the remote_* commands so a dropped session reconnects transparently on use.
async fn resolve_backend(
    app: &AppHandle,
    pool: &SessionPool,
    c: &Connection,
    s: &ConnectionSecret,
) -> Result<Arc<dyn Remote>> {
    pool.get_or_connect(c, s).await.map_err(|e| {
        log_error(app, "connection", Some(&c.name), "Connect failed", &e);
        e
    })
}

#[tauri::command]
pub async fn remote_search(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    connection_id: String,
    path: String,
    query: String,
) -> Result<Vec<s3::ObjectEntry>> {
    let c = store.get(&connection_id).ok_or_else(|| Error::NotFound(connection_id.clone()))?;
    let s = store.read_secret(&connection_id)?;
    LogBuilder::new(Level::Info, "connection")
        .connector(c.kind)
        .phase(Phase::Search)
        .connection(Some(&c.name))
        .message(format!("Search \"{query}\" in {}", display_path(&path)))
        .emit(&app);
    let backend = resolve_backend(&app, &pool, &c, &s).await?;
    match remote::search(backend.as_ref(), &path, &query).await {
        Ok(v) => {
            LogBuilder::new(Level::Info, "connection")
                .connector(c.kind)
                .phase(Phase::Search)
                .connection(Some(&c.name))
                .field("count", v.len() as i64)
                .message(format!("Search found {} result(s)", v.len()))
                .emit(&app);
            Ok(v)
        }
        Err(e) => {
            pool.note_op_error(&app, &connection_id, &e).await;
            log_error(&app, "connection", Some(&c.name), "Search failed", &e);
            Err(e)
        }
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments)] // Tauri injects State params; the rest are the args.
pub async fn remote_download(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    transfers: State<'_, Arc<Transfers>>,
    connection_id: String,
    path: String,
    dest: String,
    transfer_id: String,
) -> Result<String> {
    let c = store.get(&connection_id).ok_or_else(|| Error::NotFound(connection_id.clone()))?;
    let s = store.read_secret(&connection_id)?;
    let id = transfer_id;
    LogBuilder::new(Level::Info, "transfer")
        .connector(c.kind)
        .phase(Phase::Transfer)
        .connection(Some(&c.name))
        .message(format!("Download {}", display_path(&path)))
        .emit(&app);
    let backend = resolve_backend(&app, &pool, &c, &s).await?;
    let dest_path = PathBuf::from(dest);
    // Race the transfer against a cancel signal; a fired signal drops the
    // transfer future at its next await point.
    let cancel = transfers.register(&id);
    let outcome = tokio::select! {
        res = backend.download(&app, &path, dest_path.as_path(), id.clone()) => Some(res),
        _ = cancel => None,
    };
    transfers.finish(&id);
    match outcome {
        Some(Ok(())) => {
            LogBuilder::new(Level::Info, "transfer")
                .connector(c.kind)
                .phase(Phase::Transfer)
                .connection(Some(&c.name))
                .message(format!("Downloaded {}", display_path(&path)))
                .emit(&app);
            Ok(id)
        }
        Some(Err(e)) => {
            pool.note_op_error(&app, &connection_id, &e).await;
            log_error(&app, "transfer", Some(&c.name), "Download failed", &e);
            Err(e)
        }
        None => {
            on_cancel(&app, &pool, &c, &connection_id, &id, "Download").await;
            Ok(id)
        }
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments)] // Tauri injects State params; the rest are the args.
pub async fn remote_upload(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    transfers: State<'_, Arc<Transfers>>,
    connection_id: String,
    src: String,
    path: String,
    transfer_id: String,
) -> Result<String> {
    let c = store.get(&connection_id).ok_or_else(|| Error::NotFound(connection_id.clone()))?;
    let s = store.read_secret(&connection_id)?;
    let id = transfer_id;
    let name = display_path(&src);
    LogBuilder::new(Level::Info, "transfer")
        .connector(c.kind)
        .phase(Phase::Transfer)
        .connection(Some(&c.name))
        .message(format!("Upload {name}"))
        .emit(&app);
    let backend = resolve_backend(&app, &pool, &c, &s).await?;
    let src_path = PathBuf::from(&src);
    let cancel = transfers.register(&id);
    let outcome = tokio::select! {
        res = remote::upload(backend.as_ref(), &app, src_path.as_path(), &path, id.clone()) => Some(res),
        _ = cancel => None,
    };
    transfers.finish(&id);
    match outcome {
        Some(Ok(())) => {
            LogBuilder::new(Level::Info, "transfer")
                .connector(c.kind)
                .phase(Phase::Transfer)
                .connection(Some(&c.name))
                .message(format!("Uploaded {name}"))
                .emit(&app);
            Ok(id)
        }
        Some(Err(e)) => {
            pool.note_op_error(&app, &connection_id, &e).await;
            log_error(&app, "transfer", Some(&c.name), "Upload failed", &e);
            Err(e)
        }
        None => {
            on_cancel(&app, &pool, &c, &connection_id, &id, "Upload").await;
            Ok(id)
        }
    }
}

/// Shared cancel cleanup: tell the UI the transfer was canceled (not failed),
/// and evict a stateful session whose stream the abort left half-finished.
async fn on_cancel(
    app: &AppHandle,
    pool: &SessionPool,
    c: &Connection,
    connection_id: &str,
    id: &str,
    verb: &str,
) {
    emit_transfer_canceled(app, id);
    if is_stateful(c) {
        pool.evict(connection_id).await;
    }
    LogBuilder::new(Level::Info, "transfer")
        .connector(c.kind)
        .phase(Phase::Transfer)
        .connection(Some(&c.name))
        .message(format!("{verb} canceled"))
        .emit(app);
}

/// Request cancellation of an in-flight transfer by its id. Returns whether a
/// matching live transfer was found (a no-op if it already finished).
#[tauri::command]
pub async fn cancel_transfer(
    transfers: State<'_, Arc<Transfers>>,
    transfer_id: String,
) -> Result<bool> {
    Ok(transfers.cancel(&transfer_id))
}

/// Whether a remote path already exists — the upload conflict pre-flight.
#[tauri::command]
pub async fn remote_exists(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    connection_id: String,
    path: String,
    is_dir: bool,
) -> Result<bool> {
    let c = store.get(&connection_id).ok_or_else(|| Error::NotFound(connection_id.clone()))?;
    let s = store.read_secret(&connection_id)?;
    let backend = resolve_backend(&app, &pool, &c, &s).await?;
    match backend.exists(&path, is_dir).await {
        Ok(v) => Ok(v),
        Err(e) => {
            pool.note_op_error(&app, &connection_id, &e).await;
            Err(e)
        }
    }
}

#[tauri::command]
pub async fn remote_delete(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    connection_id: String,
    path: String,
) -> Result<()> {
    let c = store.get(&connection_id).ok_or_else(|| Error::NotFound(connection_id.clone()))?;
    let s = store.read_secret(&connection_id)?;
    LogBuilder::new(Level::Warn, "connection")
        .connector(c.kind)
        .phase(Phase::Delete)
        .connection(Some(&c.name))
        .message(format!("Delete {}", display_path(&path)))
        .emit(&app);
    let backend = resolve_backend(&app, &pool, &c, &s).await?;
    match backend.delete(&path).await {
        Ok(()) => Ok(()),
        Err(e) => {
            pool.note_op_error(&app, &connection_id, &e).await;
            log_error(&app, "connection", Some(&c.name), "Delete failed", &e);
            Err(e)
        }
    }
}

/// Recursively delete a folder and everything under it.
#[tauri::command]
pub async fn remote_delete_dir(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    connection_id: String,
    path: String,
) -> Result<()> {
    let c = store.get(&connection_id).ok_or_else(|| Error::NotFound(connection_id.clone()))?;
    let s = store.read_secret(&connection_id)?;
    LogBuilder::new(Level::Warn, "connection")
        .connector(c.kind)
        .phase(Phase::Delete)
        .connection(Some(&c.name))
        .message(format!("Delete folder {}", display_path(&path)))
        .emit(&app);
    let backend = resolve_backend(&app, &pool, &c, &s).await?;
    match backend.delete_dir(&path).await {
        Ok(()) => Ok(()),
        Err(e) => {
            pool.note_op_error(&app, &connection_id, &e).await;
            log_error(&app, "connection", Some(&c.name), "Delete folder failed", &e);
            Err(e)
        }
    }
}

/// Create a new empty folder at `path`.
#[tauri::command]
pub async fn remote_mkdir(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    connection_id: String,
    path: String,
) -> Result<()> {
    let c = store.get(&connection_id).ok_or_else(|| Error::NotFound(connection_id.clone()))?;
    let s = store.read_secret(&connection_id)?;
    LogBuilder::new(Level::Info, "connection")
        .connector(c.kind)
        .phase(Phase::Mkdir)
        .connection(Some(&c.name))
        .message(format!("New folder {}", display_path(&path)))
        .emit(&app);
    let backend = resolve_backend(&app, &pool, &c, &s).await?;
    match backend.mkdir(&path).await {
        Ok(()) => Ok(()),
        Err(e) => {
            pool.note_op_error(&app, &connection_id, &e).await;
            log_error(&app, "connection", Some(&c.name), "New folder failed", &e);
            Err(e)
        }
    }
}

/// Rename / move `from` to `to` within the same connection.
#[tauri::command]
pub async fn remote_rename(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    connection_id: String,
    from: String,
    to: String,
    is_dir: bool,
) -> Result<()> {
    let c = store.get(&connection_id).ok_or_else(|| Error::NotFound(connection_id.clone()))?;
    let s = store.read_secret(&connection_id)?;
    LogBuilder::new(Level::Info, "connection")
        .connector(c.kind)
        .phase(Phase::Rename)
        .connection(Some(&c.name))
        .message(format!("Rename {} → {}", display_path(&from), display_path(&to)))
        .emit(&app);
    let backend = resolve_backend(&app, &pool, &c, &s).await?;
    match backend.rename(&from, &to, is_dir).await {
        Ok(()) => Ok(()),
        Err(e) => {
            pool.note_op_error(&app, &connection_id, &e).await;
            log_error(&app, "connection", Some(&c.name), "Rename failed", &e);
            Err(e)
        }
    }
}

/// Server-side copy of `from` to `to` (S3 family only).
#[tauri::command]
pub async fn remote_copy(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    pool: State<'_, Arc<SessionPool>>,
    connection_id: String,
    from: String,
    to: String,
    is_dir: bool,
) -> Result<()> {
    let c = store.get(&connection_id).ok_or_else(|| Error::NotFound(connection_id.clone()))?;
    let s = store.read_secret(&connection_id)?;
    LogBuilder::new(Level::Info, "connection")
        .connector(c.kind)
        .phase(Phase::Copy)
        .connection(Some(&c.name))
        .message(format!("Copy {} → {}", display_path(&from), display_path(&to)))
        .emit(&app);
    let backend = resolve_backend(&app, &pool, &c, &s).await?;
    match backend.copy(&from, &to, is_dir).await {
        Ok(()) => Ok(()),
        Err(e) => {
            pool.note_op_error(&app, &connection_id, &e).await;
            log_error(&app, "connection", Some(&c.name), "Copy failed", &e);
            Err(e)
        }
    }
}

// --- Local filesystem ---

#[tauri::command]
pub async fn fs_home() -> Result<String> {
    localfs::home_dir()
}

#[tauri::command]
pub async fn fs_list(path: String, show_hidden: Option<bool>) -> Result<Vec<LocalEntry>> {
    localfs::list(&path, show_hidden.unwrap_or(false))
}

#[tauri::command]
pub async fn fs_parent(path: String) -> Result<String> {
    localfs::parent(&path)
}

/// Whether a local path already exists — the download conflict pre-flight.
#[tauri::command]
pub async fn fs_exists(path: String) -> Result<bool> {
    Ok(localfs::exists(&path))
}

// --- Window controls ---

#[tauri::command]
pub async fn window_close(window: tauri::Window) -> Result<()> {
    window.close()?;
    Ok(())
}

#[tauri::command]
pub async fn window_minimize(window: tauri::Window) -> Result<()> {
    window.minimize()?;
    Ok(())
}

#[tauri::command]
pub async fn window_toggle_maximize(window: tauri::Window) -> Result<()> {
    if window.is_maximized().unwrap_or(false) {
        window.unmaximize()?;
    } else {
        window.maximize()?;
    }
    Ok(())
}
