// Only the commands listed here exist, and capabilities/main.json grants them
// to the main window alone (the Spotify sign-in window gets none).
const COMMANDS: &[&str] = &["open_spotify_login", "now_playing", "set_mini", "set_fullscreen", "set_close_to_tray"];

fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)))
        .expect("failed to run tauri-build");
}
