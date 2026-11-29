use log::info;
use tauri::{Emitter, Manager, UserAttentionType, WebviewWindow};
use tauri_plugin_deep_link::DeepLinkExt;

pub struct Deeplink;

impl Deeplink {
  pub fn init() -> Self {
    Self {}
  }

  pub fn setup(&self, app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    // Clone the app handle for use in the closure
    let app_handle = app.clone();

    // Set up the deep link event handler
    app.deep_link().on_open_url(move |event| {
      // Store URLs to avoid calling event.urls() multiple times (it consumes the event)
      let urls = event.urls();
      info!("Deep link received: {:?}", urls);

      // The last window is hidden on close, not destroyed, so one always exists
      let Some(window) = find_target_window(&app_handle) else {
        info!("No window to handle deep link");
        return;
      };

      // Emit to this window only; the frontend listens on its own window
      if let Err(err) = window.emit_to(window.label(), "deeplink", &urls) {
        info!("Error emitting deeplink event: {:?}", err);
      }

      // Request user attention and focus the window
      if let Err(err) = window.request_user_attention(Some(UserAttentionType::Informational)) {
        info!("Error requesting user attention: {:?}", err);
      }

      if let Err(err) = window.show() {
        info!("Error showing window: {:?}", err);
      }

      if let Err(err) = window.unminimize() {
        info!("Error unminimizing window: {:?}", err);
      }

      if let Err(err) = window.set_focus() {
        info!("Error setting focus: {:?}", err);
      }
    });

    Ok(())
  }
}

// Windows have UUID labels, so pick the focused one, then a shown one, then any (e.g. the hidden last one)
fn find_target_window(app: &tauri::AppHandle) -> Option<WebviewWindow> {
  let windows = app.webview_windows();

  windows
    .values()
    .find(|window| window.is_focused().unwrap_or(false))
    .or_else(|| {
      windows.values().find(|window| {
        window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false)
      })
    })
    .or_else(|| windows.values().next())
    .cloned()
}
