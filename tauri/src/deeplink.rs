use std::mem;
use std::sync::Mutex;

use log::info;
use tauri::webview::PageLoadEvent;
use tauri::{Emitter, Manager, Url, UserAttentionType, WebviewWindow};
use tauri_plugin_deep_link::DeepLinkExt;

// Events emitted before a page listens are dropped, and the app cannot tell when a page starts listening. The newest
// link that arrives before the first page loads or takes the queue, such as the one that launches the app, waits here
// until a page takes it; later links are emitted as events. A frontend without the take command leaves it here, so the
// next page load drops it instead of opening it long after it was clicked.
pub struct PendingDeepLinks(Mutex<PendingDeepLinksState>);

struct PendingDeepLinksState {
  urls: Vec<Url>,
  should_emit: bool,
}

pub struct Deeplink;

impl Deeplink {
  pub fn init() -> Self {
    Self {}
  }

  pub fn setup(&self, app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    // On macOS the link that launches the app can arrive before the handler below exists. Windows passes it on the
    // command line, which an update relaunch reuses, so taking it there would open the same link again.
    #[cfg(target_os = "macos")]
    let launch_urls = app.deep_link().get_current().ok().flatten().unwrap_or_default();
    #[cfg(not(target_os = "macos"))]
    let launch_urls = Vec::new();

    app.manage(PendingDeepLinks(Mutex::new(PendingDeepLinksState {
      urls: launch_urls,
      should_emit: false,
    })));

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
      if let Some(urls) = queue_unless_emitting(&app_handle, urls) {
        if let Err(err) = window.emit_to(window.label(), "deeplink", &urls) {
          info!("Error emitting deeplink event: {:?}", err);
        }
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

#[tauri::command]
pub fn take_pending_deep_links(pending_deep_links: tauri::State<'_, PendingDeepLinks>) -> Vec<Url> {
  let Ok(mut state) = pending_deep_links.0.lock() else {
    return Vec::new();
  };

  // A frontend that takes the queue is running, possibly before its page finishes loading, so later links are emitted
  state.should_emit = true;
  mem::take(&mut state.urls)
}

pub fn handle_page_load(app: &tauri::AppHandle, event: PageLoadEvent) {
  let Some(pending_deep_links) = app.try_state::<PendingDeepLinks>() else {
    return;
  };
  let Ok(mut state) = pending_deep_links.0.lock() else {
    return;
  };

  match event {
    PageLoadEvent::Started if state.should_emit => state.urls.clear(),
    PageLoadEvent::Started => {}
    PageLoadEvent::Finished => state.should_emit = true,
  }
}

// Returns the URLs back when they should be emitted
fn queue_unless_emitting(app: &tauri::AppHandle, urls: Vec<Url>) -> Option<Vec<Url>> {
  let pending_deep_links = app.state::<PendingDeepLinks>();
  let Ok(mut state) = pending_deep_links.0.lock() else {
    return Some(urls);
  };

  if state.should_emit {
    return Some(urls);
  }

  // A newer link replaces the ones still waiting, such as the launch link clicked again
  state.urls = urls;
  None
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
