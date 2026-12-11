mod commands;
mod connections;
mod error;
mod ftp;
mod interface_size;
mod localfs;
mod logging;
mod remote;
mod s3;
mod secret_store;
mod session;
mod sftp;
mod taxonomy;
mod transfers;

use std::sync::Arc;
use tauri::Manager;


#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // The updater's feed URL and public key exist only in release builds: the
    // release workflow writes them into tauri.updater.conf.json. The plugin
    // refuses to start without them, so a dev build skips it and Settings ›
    // About says updates come with installed releases.
    let context = tauri::generate_context!();
    let updater_configured = context.config().plugins.0.contains_key("updater");

    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_process::init());
    if updater_configured {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }

    builder
        .setup(|app| {
            // Install rustls' default CryptoProvider once at startup (FTPS, S3 TLS).
            let _ = rustls::crypto::ring::default_provider().install_default();

            // Forward protocol-library log records (russh, suppaftp, rustls)
            // into the Debug Log panel.
            logging::init_log_bridge(app.handle().clone());

            let store = connections::Store::load(&app.handle())?;
            app.manage(store);

            // Live session pool: SFTP/FTP connections stay open and are reused
            // across operations until the user disconnects or the server drops.
            app.manage(Arc::new(session::SessionPool::new()));

            // Registry of in-flight transfers, so they can be canceled by id.
            app.manage(Arc::new(transfers::Transfers::new()));

            // SFTP host keys persist next to connections.json (dir created by
            // Store::load above).
            sftp::init_known_hosts(&app.path().app_config_dir()?);

            // Interface size: read before the window exists, so it opens
            // at the saved size (tauri.conf's window has "create": false).
            app.manage(interface_size::InterfaceSize::load(app.path().app_config_dir()?));
            #[cfg(target_os = "macos")]
            {
                // Tauri's default menu, with the size in View.
                use tauri::menu::{Menu, MenuItemKind, PredefinedMenuItem};
                let handle = app.handle();
                let menu = Menu::default(handle)?;
                let [reset, bigger, smaller] = interface_size::menu_items(handle)?;
                for item in menu.items()? {
                    if let MenuItemKind::Submenu(sub) = item {
                        if sub.text()? == "View" {
                            let line = PredefinedMenuItem::separator(handle)?;
                            sub.insert_items(&[&reset, &bigger, &smaller, &line], 0)?;
                        }
                    }
                }
                app.set_menu(menu)?;
            }
            interface_size::build_window(app.handle(), "main")?;

            Ok(())
        })
        .on_window_event(interface_size::on_window_event)
        .on_menu_event(|app, event| match event.id().as_ref() {
            interface_size::MENU_RESET => {
                interface_size::step(app, 0);
            }
            interface_size::MENU_IN => {
                interface_size::step(app, 1);
            }
            interface_size::MENU_OUT => {
                interface_size::step(app, -1);
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_connections,
            commands::upsert_connection,
            commands::delete_connection,
            commands::test_connection,
            commands::connect,
            commands::disconnect,
            commands::is_connected,
            commands::fs_home,
            commands::fs_list,
            commands::fs_parent,
            commands::fs_exists,
            commands::remote_list,
            commands::remote_search,
            commands::remote_download,
            commands::remote_upload,
            commands::remote_delete,
            commands::remote_delete_dir,
            commands::remote_mkdir,
            commands::remote_rename,
            commands::remote_copy,
            commands::remote_exists,
            commands::cancel_transfer,
            commands::window_close,
            commands::window_minimize,
            commands::window_toggle_maximize,
            interface_size::interface_size_get,
            interface_size::interface_size_set,
            interface_size::interface_size_step,
        ])
        .run(context)
        .expect("error while running tauri application");
}
