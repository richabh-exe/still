/**
 * The Windows app's bridge to its Rust shell (src-tauri/src/lib.rs).
 * Only reached behind `__STILL_DESKTOP__`, so the web build drops it entirely.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

export interface AuthResult {
  code: string | null;
  state: string | null;
  error: string | null;
}

/** A transport request from media keys, the Windows media flyout, the tray or a global hotkey. */
export interface Control {
  action: 'play' | 'pause' | 'toggle' | 'next' | 'previous' | 'seek' | 'position';
  ms: number | null;
}

export interface NowPlaying {
  uri: string;
  title: string;
  artist: string;
  album: string;
  cover: string | null;
  durationMs: number;
  positionMs: number;
  playing: boolean;
}

const quiet = <T,>(p: Promise<T>) => p.catch(() => undefined);

/** Opens Spotify's sign-in in its own window; the result arrives through onSpotifyAuth. */
export const openSpotifyLogin = (url: string) => invoke<void>('open_spotify_login', { url });
export const onSpotifyAuth = (fn: (r: AuthResult) => void): Promise<UnlistenFn> => listen<AuthResult>('spotify-auth', (e) => fn(e.payload));

export const reportNowPlaying = (info: NowPlaying | null) => quiet(invoke('now_playing', { info }));
export const onControl = (fn: (c: Control) => void): Promise<UnlistenFn> => listen<Control>('media-control', (e) => fn(e.payload));

export const setMini = (on: boolean) => quiet(invoke<boolean>('set_mini', { on }));
export const onMiniChanged = (fn: (on: boolean) => void): Promise<UnlistenFn> => listen<boolean>('mini-changed', (e) => fn(e.payload));
export const setFullscreen = (on: boolean) => quiet(invoke('set_fullscreen', { on }));
export const setCloseToTray = (on: boolean) => quiet(invoke('set_close_to_tray', { on }));
/** Moves the frameless mini player with the pointer. */
export const startDragging = () => quiet(getCurrentWindow().startDragging());

/** Global hotkeys registered by the shell (shown in Settings). */
export const HOTKEYS: Array<[string, string]> = [
  ['Ctrl + Alt + P', 'Play or pause, from any app'],
  ['Ctrl + Alt + → / ←', 'Next or previous song, from any app'],
  ['Media keys', 'Play/pause, next, previous'],
  ['Ctrl + M', 'Mini player'],
  ['F11', 'Fullscreen Stage'],
];
