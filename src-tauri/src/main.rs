// No console window behind still in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    still_desktop_lib::run()
}
