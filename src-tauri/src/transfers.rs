//! In-flight transfer registry — the handle that makes a transfer cancelable.
//!
//! Each upload/download command registers a cancel channel keyed by the
//! frontend-supplied transfer id while it runs, and removes it when finished.
//! The command races the transfer future against this channel with `select!`;
//! `cancel` fires the channel, which drops the transfer future at its next await
//! point (every chunk) — that is how the UI's per-row Cancel and the queue Stop
//! work, without spawning a separate task.
//!
//! Dropping the future mid-write leaves a stateful backend's control connection
//! (SFTP/FTP) unusable, so the command layer evicts the session after a cancel
//! and the next operation reconnects.

use std::collections::HashMap;
use std::sync::Mutex;
use tokio::sync::oneshot;

/// Registry of running transfers, managed in Tauri state.
#[derive(Default)]
pub struct Transfers {
    map: Mutex<HashMap<String, oneshot::Sender<()>>>,
}

impl Transfers {
    pub fn new() -> Self {
        Self::default()
    }

    /// Register a running transfer and return the receiver the command should
    /// race against its transfer future. A duplicate id replaces the old entry.
    pub fn register(&self, id: &str) -> oneshot::Receiver<()> {
        let (tx, rx) = oneshot::channel();
        self.map.lock().unwrap().insert(id.to_string(), tx);
        rx
    }

    /// Drop a transfer's entry once it has finished (success, error, or canceled).
    /// Idempotent.
    pub fn finish(&self, id: &str) {
        self.map.lock().unwrap().remove(id);
    }

    /// Request cancellation of a running transfer. Returns whether a matching
    /// live transfer existed.
    pub fn cancel(&self, id: &str) -> bool {
        if let Some(tx) = self.map.lock().unwrap().remove(id) {
            let _ = tx.send(());
            true
        } else {
            false
        }
    }
}
