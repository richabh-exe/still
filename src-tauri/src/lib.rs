//! still for Windows: a Rust (Tauri) shell around the still web app.
//!
//! The UI is the same React/WebGL app the tablet uses, bundled into the exe.
//! Rust owns what a browser tab cannot do:
//! - the Spotify sign-in window (catches the redirect, so no new redirect URI);
//! - Windows media controls (media keys and the volume flyout) and the tray;
//! - global hotkeys;
//! - the always-on-top mini player and true fullscreen for Stage mode;
//! - close-to-tray, single instance and remembered window size.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use souvlaki::{MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig, SeekDirection};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::NewWindowResponse;
use tauri::window::Color;
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

const MAIN: &str = "main";
const LOGIN: &str = "spotify-login";
const TRAY: &str = "still";
/// Host of still's registered Spotify redirect URI (https://still-jet.vercel.app/).
/// The sign-in window never loads it: the redirect is caught here and its code
/// handed to the app, which finishes the PKCE exchange itself.
const REDIRECT_HOST: &str = "still-jet.vercel.app";
/// Mini player size, in logical pixels.
const MINI: f64 = 320.0;
const MINI_MIN: f64 = 220.0;
const NORMAL_MIN: (f64, f64) = (380.0, 520.0);
/// What the window-state plugin remembers. Visibility, decorations and
/// fullscreen are mode-dependent here, so they are never restored.
const SAVED: StateFlags = StateFlags::SIZE.union(StateFlags::POSITION).union(StateFlags::MAXIMIZED);

#[derive(Clone, Serialize)]
struct AuthResult {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
}

/// A transport request for the app's player: from media keys, the Windows
/// media flyout, the tray or a global hotkey.
#[derive(Clone, Serialize)]
struct Control {
    action: &'static str,
    ms: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NowPlaying {
    uri: Option<String>,
    title: String,
    artist: String,
    album: String,
    cover: Option<String>,
    duration_ms: u64,
    position_ms: u64,
    playing: bool,
}

#[derive(Clone, Copy)]
struct Bounds {
    pos: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    maximized: bool,
}

struct TrayItems {
    now: MenuItem<Wry>,
    play: MenuItem<Wry>,
    mini: CheckMenuItem<Wry>,
}

struct Shell {
    media: Mutex<Option<MediaControls>>,
    last_uri: Mutex<Option<String>>,
    /// The normal window's bounds while the mini player is showing.
    normal: Mutex<Option<Bounds>>,
    mini_pos: Mutex<Option<PhysicalPosition<i32>>>,
    close_to_tray: AtomicBool,
    quitting: AtomicBool,
    login_settled: AtomicBool,
    tray: Mutex<Option<TrayItems>>,
}

impl Default for Shell {
    fn default() -> Self {
        Self {
            media: Mutex::new(None),
            last_uri: Mutex::new(None),
            normal: Mutex::new(None),
            mini_pos: Mutex::new(None),
            close_to_tray: AtomicBool::new(true),
            quitting: AtomicBool::new(false),
            login_settled: AtomicBool::new(true),
            tray: Mutex::new(None),
        }
    }
}

/* ───────────── Small helpers ───────────── */

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(MAIN)
}

fn show_main(app: &AppHandle) {
    if let Some(w) = main_window(app) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn control(app: &AppHandle, action: &'static str, ms: Option<i64>) {
    let _ = app.emit_to(MAIN, "media-control", Control { action, ms });
}

/// Pages that belong to the app itself: the bundled build, or Vite in dev.
fn is_app_url(u: &Url) -> bool {
    match u.scheme() {
        "tauri" => true,
        "http" | "https" => {
            u.host_str() == Some("tauri.localhost")
                || (cfg!(debug_assertions) && matches!(u.host_str(), Some("localhost" | "127.0.0.1")) && u.port() == Some(5178))
        }
        "about" | "data" | "blob" => true,
        _ => false,
    }
}

fn is_redirect(u: &Url) -> bool {
    u.scheme() == "https" && u.host_str() == Some(REDIRECT_HOST) && (u.path() == "/" || u.path().is_empty())
}

/// Links that leave the app open in the person's browser instead.
fn open_external(app: &AppHandle, u: &Url) {
    if matches!(u.scheme(), "http" | "https" | "mailto") {
        let _ = app.opener().open_url(u.as_str(), None::<&str>);
    }
}

/// The browser arguments every webview must share (WebView2 refuses a second
/// webview with different arguments in the same data directory).
fn browser_args(app: &AppHandle) -> Option<String> {
    app.config().app.windows.iter().find(|w| w.label == MAIN).and_then(|w| w.additional_browser_args.clone())
}

/* ───────────── Spotify sign-in window ───────────── */

/// Report the sign-in result once, then close the sign-in window.
fn settle_login(app: &AppHandle, result: AuthResult) {
    let shell = app.state::<Shell>();
    if shell.login_settled.swap(true, Ordering::SeqCst) {
        return;
    }
    let _ = app.emit_to(MAIN, "spotify-auth", result);
    show_main(app);
    if let Some(w) = app.get_webview_window(LOGIN) {
        // Never close a webview from inside its own navigation callback.
        tauri::async_runtime::spawn(async move {
            let _ = w.close();
        });
    }
}

/// Async on purpose: a synchronous command runs on the main thread, and creating
/// a webview window there deadlocks on Windows.
#[tauri::command]
async fn open_spotify_login(app: AppHandle, shell: State<'_, Shell>, url: String) -> Result<(), String> {
    let target = Url::parse(&url).map_err(|e| e.to_string())?;
    if target.scheme() != "https" || target.host_str() != Some("accounts.spotify.com") {
        return Err("Only Spotify's sign-in page can open here.".into());
    }
    if let Some(w) = app.get_webview_window(LOGIN) {
        shell.login_settled.store(false, Ordering::SeqCst);
        let _ = w.navigate(target);
        let _ = w.set_focus();
        return Ok(());
    }
    shell.login_settled.store(false, Ordering::SeqCst);
    let nav_app = app.clone();
    let popup_app = app.clone();
    let mut builder = WebviewWindowBuilder::new(&app, LOGIN, WebviewUrl::External(target))
        .title("Connect Spotify · still.")
        .inner_size(480.0, 760.0)
        .min_inner_size(380.0, 560.0)
        .center()
        .theme(Some(tauri::Theme::Dark))
        .background_color(Color(13, 12, 15, 255))
        .on_navigation(move |u| {
            if !is_redirect(u) {
                return true;
            }
            let q: HashMap<String, String> = u.query_pairs().into_owned().collect();
            settle_login(
                &nav_app,
                AuthResult { code: q.get("code").cloned(), state: q.get("state").cloned(), error: q.get("error").cloned() },
            );
            false
        })
        .on_new_window(move |u, _| {
            open_external(&popup_app, &u);
            NewWindowResponse::Deny
        });
    if let Some(args) = browser_args(&app) {
        builder = builder.additional_browser_args(&args);
    }
    if let Some(main) = main_window(&app) {
        builder = builder.parent(&main).map_err(|e| e.to_string())?;
    }
    let win = builder.build().map_err(|e| e.to_string())?;
    let closed_app = app.clone();
    win.on_window_event(move |e| {
        if let WindowEvent::Destroyed = e {
            // Closed by the person before finishing: a cancel, so Connect never hangs.
            settle_login(&closed_app, AuthResult { code: None, state: None, error: Some("access_denied".into()) });
        }
    });
    Ok(())
}

/* ───────────── Now playing → Windows media controls + tray ───────────── */

#[tauri::command]
fn now_playing(app: AppHandle, shell: State<'_, Shell>, info: Option<NowPlaying>) {
    let mut media = shell.media.lock().unwrap();
    let mut last = shell.last_uri.lock().unwrap();
    let tray = shell.tray.lock().unwrap();
    let Some(np) = info else {
        if let Some(mc) = media.as_mut() {
            let _ = mc.set_playback(MediaPlayback::Stopped);
        }
        *last = None;
        if let Some(t) = tray.as_ref() {
            let _ = t.now.set_text("Nothing playing");
            let _ = t.play.set_text("Play");
        }
        if let Some(icon) = app.tray_by_id(TRAY) {
            let _ = icon.set_tooltip(Some("still."));
        }
        return;
    };
    if let Some(mc) = media.as_mut() {
        if *last != np.uri {
            let _ = mc.set_metadata(MediaMetadata {
                title: Some(np.title.as_str()),
                artist: Some(np.artist.as_str()),
                album: Some(np.album.as_str()),
                cover_url: np.cover.as_deref(),
                duration: Some(Duration::from_millis(np.duration_ms)),
            });
        }
        let progress = Some(MediaPosition(Duration::from_millis(np.position_ms)));
        let _ = mc.set_playback(if np.playing { MediaPlayback::Playing { progress } } else { MediaPlayback::Paused { progress } });
    }
    *last = np.uri.clone();
    let line = format!("{} — {}", np.title, np.artist);
    if let Some(t) = tray.as_ref() {
        let _ = t.now.set_text(&line);
        let _ = t.play.set_text(if np.playing { "Pause" } else { "Play" });
    }
    if let Some(icon) = app.tray_by_id(TRAY) {
        // Windows caps tray tooltips at 127 characters.
        let tip: String = format!("still. · {line}").chars().take(120).collect();
        let _ = icon.set_tooltip(Some(&tip));
    }
}

/* ───────────── Mini player and fullscreen ───────────── */

/// Bottom-right corner of the window's monitor, above the taskbar.
fn mini_corner(w: &WebviewWindow) -> Option<PhysicalPosition<i32>> {
    let m = w.current_monitor().ok()??;
    let area = m.work_area();
    let side = (MINI * m.scale_factor()).round() as i32;
    let margin = (24.0 * m.scale_factor()).round() as i32;
    Some(PhysicalPosition::new(
        area.position.x + area.size.width as i32 - side - margin,
        area.position.y + area.size.height as i32 - side - margin,
    ))
}

fn apply_mini(app: &AppHandle, on: bool) -> tauri::Result<bool> {
    let Some(w) = main_window(app) else { return Ok(false) };
    let shell = app.state::<Shell>();
    let mut normal = shell.normal.lock().unwrap();
    if on == normal.is_some() {
        return Ok(on);
    }
    if on {
        if w.is_fullscreen()? {
            w.set_fullscreen(false)?;
        }
        let maximized = w.is_maximized()?;
        if maximized {
            w.unmaximize()?;
        }
        *normal = Some(Bounds { pos: w.outer_position()?, size: w.inner_size()?, maximized });
        w.set_decorations(false)?;
        w.set_shadow(true)?;
        // A double-click on the frameless mini player means "back to full size", never maximize.
        w.set_maximizable(false)?;
        w.set_always_on_top(true)?;
        w.set_min_size(Some(LogicalSize::new(MINI_MIN, MINI_MIN)))?;
        w.set_size(LogicalSize::new(MINI, MINI))?;
        let pos = shell.mini_pos.lock().unwrap().or_else(|| mini_corner(&w));
        if let Some(p) = pos {
            w.set_position(p)?;
        }
        w.show()?;
    } else {
        let b = normal.take().expect("normal bounds while mini");
        *shell.mini_pos.lock().unwrap() = w.outer_position().ok();
        w.set_always_on_top(false)?;
        w.set_maximizable(true)?;
        w.set_decorations(true)?;
        w.set_min_size(Some(LogicalSize::new(NORMAL_MIN.0, NORMAL_MIN.1)))?;
        w.set_size(b.size)?;
        w.set_position(b.pos)?;
        if b.maximized {
            w.maximize()?;
        }
    }
    drop(normal);
    if let Some(t) = shell.tray.lock().unwrap().as_ref() {
        let _ = t.mini.set_checked(on);
    }
    let _ = app.emit_to(MAIN, "mini-changed", on);
    Ok(on)
}

fn toggle_mini(app: &AppHandle) {
    let on = app.state::<Shell>().normal.lock().unwrap().is_some();
    let _ = apply_mini(app, !on);
}

#[tauri::command]
fn set_mini(app: AppHandle, on: bool) -> Result<bool, String> {
    apply_mini(&app, on).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_fullscreen(app: AppHandle, on: bool) -> Result<(), String> {
    let Some(w) = main_window(&app) else { return Ok(()) };
    if on {
        apply_mini(&app, false).map_err(|e| e.to_string())?;
    }
    if w.is_fullscreen().unwrap_or(false) != on {
        w.set_fullscreen(on).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn set_close_to_tray(shell: State<'_, Shell>, on: bool) {
    shell.close_to_tray.store(on, Ordering::SeqCst);
}

/// Leave the mini player and fullscreen first, so the size remembered for
/// next time is the normal window's.
fn quit(app: &AppHandle) {
    let shell = app.state::<Shell>();
    shell.quitting.store(true, Ordering::SeqCst);
    let _ = apply_mini(app, false);
    if let Some(w) = main_window(app) {
        let _ = w.set_fullscreen(false);
    }
    let _ = app.save_window_state(SAVED);
    if let Some(mc) = shell.media.lock().unwrap().as_mut() {
        let _ = mc.detach();
    }
    app.exit(0);
}

/* ───────────── Setup ───────────── */

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let now = MenuItem::with_id(app, "now", "Nothing playing", false, None::<&str>)?;
    let play = MenuItem::with_id(app, "toggle", "Play", true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", "Next", true, None::<&str>)?;
    let prev = MenuItem::with_id(app, "previous", "Previous", true, None::<&str>)?;
    let mini = CheckMenuItem::with_id(app, "mini", "Mini player", true, false, None::<&str>)?;
    let show = MenuItem::with_id(app, "show", "Open still", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit still", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &now,
            &PredefinedMenuItem::separator(app)?,
            &play,
            &next,
            &prev,
            &PredefinedMenuItem::separator(app)?,
            &mini,
            &show,
            &PredefinedMenuItem::separator(app)?,
            &quit_item,
        ],
    )?;
    let mut tray = TrayIconBuilder::with_id(TRAY)
        .tooltip("still.")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "toggle" => control(app, "toggle", None),
            "next" => control(app, "next", None),
            "previous" => control(app, "previous", None),
            "mini" => toggle_mini(app),
            "show" => show_main(app),
            "quit" => quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    *app.state::<Shell>().tray.lock().unwrap() = Some(TrayItems { now, play, mini });
    Ok(())
}

fn attach_media_controls(app: &AppHandle, w: &WebviewWindow) {
    let Ok(hwnd) = w.hwnd() else { return };
    let config = PlatformConfig { display_name: "still", dbus_name: "still", hwnd: Some(hwnd.0 as *mut std::ffi::c_void) };
    let Ok(mut mc) = MediaControls::new(config) else { return };
    let h = app.clone();
    let attached = mc.attach(move |e| match e {
        MediaControlEvent::Play => control(&h, "play", None),
        MediaControlEvent::Pause | MediaControlEvent::Stop => control(&h, "pause", None),
        MediaControlEvent::Toggle => control(&h, "toggle", None),
        MediaControlEvent::Next => control(&h, "next", None),
        MediaControlEvent::Previous => control(&h, "previous", None),
        MediaControlEvent::Seek(d) => control(&h, "seek", Some(if d == SeekDirection::Forward { 10_000 } else { -10_000 })),
        MediaControlEvent::SeekBy(d, by) => {
            let ms = by.as_millis() as i64;
            control(&h, "seek", Some(if d == SeekDirection::Forward { ms } else { -ms }))
        }
        MediaControlEvent::SetPosition(MediaPosition(p)) => control(&h, "position", Some(p.as_millis() as i64)),
        MediaControlEvent::Raise => show_main(&h),
        _ => {}
    });
    if attached.is_ok() {
        let _ = mc.set_playback(MediaPlayback::Stopped);
        *app.state::<Shell>().media.lock().unwrap() = Some(mc);
    }
}

/// Ctrl+Alt+P rather than Ctrl+Alt+Space: launchers and assistants often own the latter.
const HOTKEYS: [(Code, &str); 3] = [(Code::KeyP, "toggle"), (Code::ArrowRight, "next"), (Code::ArrowLeft, "previous")];
const HOTKEY_MODS: Modifiers = Modifiers::CONTROL.union(Modifiers::ALT);

pub fn run() {
    tauri::Builder::default()
        // First, so a second launch only brings the open window forward.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_window_state::Builder::new().with_state_flags(SAVED).with_denylist(&[LOGIN]).build())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, sc, ev| {
                    if ev.state() != ShortcutState::Pressed {
                        return;
                    }
                    if let Some(&(_, action)) = HOTKEYS.iter().find(|(code, _)| sc.matches(HOTKEY_MODS, *code)) {
                        control(app, action, None);
                    }
                })
                .build(),
        )
        .manage(Shell::default())
        .invoke_handler(tauri::generate_handler![open_spotify_login, now_playing, set_mini, set_fullscreen, set_close_to_tray])
        .setup(|app| {
            let handle = app.handle().clone();
            let config = app.config().app.windows.iter().find(|w| w.label == MAIN).cloned().expect("main window in tauri.conf.json");
            let nav = handle.clone();
            let popup = handle.clone();
            let main = WebviewWindowBuilder::from_config(&handle, &config)?
                // The app never leaves its own page; links open in the browser.
                .on_navigation(move |u| {
                    if is_app_url(u) {
                        return true;
                    }
                    open_external(&nav, u);
                    false
                })
                .on_new_window(move |u, _| {
                    open_external(&popup, &u);
                    NewWindowResponse::Deny
                })
                // "Song · Artist — still." on the taskbar, like the browser tab.
                .on_document_title_changed(|w, title| {
                    let _ = w.set_title(&title);
                })
                .build()?;

            // A saved size from an unexpected exit in mini mode is not a real window size.
            if let (Ok(size), Ok(scale)) = (main.inner_size(), main.scale_factor()) {
                let logical = size.to_logical::<f64>(scale);
                if logical.width < NORMAL_MIN.0 || logical.height < NORMAL_MIN.1 {
                    let _ = main.set_size(LogicalSize::new(1280.0, 800.0));
                    let _ = main.center();
                }
            }
            // On a screen smaller than the default window (a 1280 × 800 laptop or tablet), fill it.
            if let (Ok(Some(m)), Ok(outer)) = (main.current_monitor(), main.outer_size()) {
                let area = m.work_area().size;
                if outer.width > area.width || outer.height > area.height {
                    let _ = main.maximize();
                }
            }
            // Created hidden, so the person never sees it jump to its remembered size.
            main.show()?;

            let close_app = handle.clone();
            main.on_window_event(move |e| {
                if let WindowEvent::CloseRequested { api, .. } = e {
                    let shell = close_app.state::<Shell>();
                    if shell.quitting.load(Ordering::SeqCst) {
                        return;
                    }
                    api.prevent_close();
                    if shell.close_to_tray.load(Ordering::SeqCst) {
                        if let Some(w) = main_window(&close_app) {
                            let _ = w.hide();
                        }
                    } else {
                        quit(&close_app);
                    }
                }
            });

            attach_media_controls(&handle, &main);
            build_tray(&handle)?;
            let gs = handle.global_shortcut();
            for (code, _) in HOTKEYS {
                // Another app may own a combination; still works without it.
                let _ = gs.register(Shortcut::new(Some(HOTKEY_MODS), code));
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running still");
}
