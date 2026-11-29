use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObjectProtocol};
use objc2::{ClassType, MainThreadMarker, msg_send, sel};
use objc2_foundation::{NSArray, NSString};
use objc2_web_kit::{WKPreferences, WKWebViewConfiguration};

// On displays faster than 60 Hz, WebKit keeps page rendering updates (`requestAnimationFrame`, style, layout,
// main-thread animations) near 60 fps unless this internal feature is off. WKWebView has no public API for it.
const PREFER_60_FPS_FEATURE_KEY: &str = "PreferPageRenderingUpdatesNear60FPSEnabled";

pub fn create_webview_configuration(mtm: MainThreadMarker) -> Retained<WKWebViewConfiguration> {
  let configuration = unsafe { WKWebViewConfiguration::new(mtm) };
  let preferences = unsafe { configuration.preferences() };
  disable_feature(&preferences, PREFER_60_FPS_FEATURE_KEY);

  configuration
}

fn disable_feature(preferences: &WKPreferences, key: &str) {
  // `+_features` and `-_setEnabled:forFeature:` are private WebKit API, so check that they exist before sending them
  let class = WKPreferences::class();
  if !class.metaclass().responds_to(sel!(_features))
    || !preferences.respondsToSelector(sel!(_setEnabled:forFeature:))
  {
    log::warn!("WebKit feature API is unavailable, cannot disable {key}");
    return;
  }

  let features: Retained<NSArray<AnyObject>> = unsafe { msg_send![class, _features] };
  let feature = features.iter().find(|feature| {
    let feature_key: Option<Retained<NSString>> = unsafe { msg_send![&**feature, key] };
    feature_key.is_some_and(|feature_key| feature_key.to_string() == key)
  });

  match feature {
    Some(feature) => unsafe {
      let _: () = msg_send![preferences, _setEnabled: false, forFeature: &*feature];
    },
    None => log::warn!("WebKit feature {key} is not found"),
  }
}
