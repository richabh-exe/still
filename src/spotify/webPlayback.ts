/**
 * still as its own Spotify Connect device, through Spotify's Web Playback SDK.
 * With it the app plays the audio itself: nothing else has to be open first.
 * Needs Spotify Premium, the `streaming` scope and a browser with EME (DRM),
 * which every current desktop and mobile Chrome, Edge, Firefox and Safari has.
 */

export interface SdkImage { url: string; width?: number | null; height?: number | null; size?: string }
export interface SdkTrack {
  uri: string;
  id: string | null;
  type: 'track' | 'episode' | 'ad';
  name: string;
  duration_ms?: number;
  album: { uri: string; name: string; images: SdkImage[] };
  artists: Array<{ uri: string; name: string }>;
  linked_from?: { uri: string | null; id: string | null };
}
export interface SdkState {
  paused: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat_mode: 0 | 1 | 2;
  timestamp?: number;
  loading?: boolean;
  context?: { uri: string | null };
  track_window: { current_track: SdkTrack | null };
}

interface SdkPlayer {
  connect(): Promise<boolean>;
  disconnect(): void;
  addListener(event: string, cb: (arg: never) => void): boolean;
  getCurrentState(): Promise<SdkState | null>;
  activateElement(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(ms: number): Promise<void>;
  previousTrack(): Promise<void>;
  nextTrack(): Promise<void>;
}

interface SdkOptions {
  name: string;
  getOAuthToken: (cb: (token: string) => void) => void;
  volume?: number;
  enableMediaSession?: boolean;
}

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: { Player: new (opts: SdkOptions) => SdkPlayer };
  }
}

/** loading → ready; or why it cannot play here. */
export type LocalStatus = 'loading' | 'ready' | 'unsupported' | 'needs-reconnect' | 'premium' | 'offline';

const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';

let sdkPromise: Promise<boolean> | null = null;

/** Load the SDK script once; resolves false when it cannot run here. */
function loadSdk(): Promise<boolean> {
  sdkPromise ??= new Promise<boolean>((resolve) => {
    if (window.Spotify?.Player) return resolve(true);
    if (typeof navigator.requestMediaKeySystemAccess !== 'function') return resolve(false);
    const timer = setTimeout(() => resolve(!!window.Spotify?.Player), 20000);
    window.onSpotifyWebPlaybackSDKReady = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const s = document.createElement('script');
    s.src = SDK_URL;
    s.async = true;
    s.onerror = () => {
      clearTimeout(timer);
      sdkPromise = null; // allow a retry later (offline at start)
      resolve(false);
    };
    document.head.appendChild(s);
  });
  return sdkPromise;
}

/** "still · Tablet" — how this device shows up in every Spotify app's device list. */
export function localDeviceName(): string {
  if (__STILL_DESKTOP__) return 'still · Desktop';
  const ua = navigator.userAgent;
  const kind = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? 'Tablet' : /iPhone|Android|Mobile/i.test(ua) ? 'Phone' : 'Web';
  return `still · ${kind}`;
}

export class LocalDevice {
  status: LocalStatus = 'loading';
  deviceId: string | null = null;
  readonly name = localDeviceName();
  private player: SdkPlayer | null = null;
  private activated = false;
  private disposed = false;
  private stateFns = new Set<(s: SdkState | null) => void>();
  private statusFns = new Set<(s: LocalStatus, message?: string) => void>();
  private readonly getToken: () => Promise<string | null>;

  constructor(getToken: () => Promise<string | null>) {
    this.getToken = getToken;
    // Browsers only let audio start from a tap: unlock the SDK's audio element
    // inside the first gestures (capture phase, before any handler runs).
    for (const ev of ['pointerup', 'keydown', 'touchend'] as const) document.addEventListener(ev, this.unlock, { capture: true, passive: true });
    void this.start();
  }

  private async start(): Promise<void> {
    const ok = await loadSdk();
    if (this.disposed) return;
    if (!ok || !window.Spotify?.Player) return this.setStatus('unsupported');
    const player = new window.Spotify.Player({
      name: this.name,
      volume: 1,
      // The Windows app reports to Windows' media controls from Rust instead.
      enableMediaSession: !__STILL_DESKTOP__,
      getOAuthToken: (cb) => {
        void this.getToken().then((t) => t && cb(t));
      },
    });
    this.player = player;
    player.addListener('ready', (({ device_id }: { device_id: string }) => {
      this.deviceId = device_id;
      this.setStatus('ready');
    }) as (arg: never) => void);
    player.addListener('not_ready', (() => {
      this.setStatus('offline');
    }) as (arg: never) => void);
    player.addListener('player_state_changed', ((s: SdkState | null) => {
      for (const fn of this.stateFns) fn(s);
    }) as (arg: never) => void);
    player.addListener('initialization_error', (() => this.setStatus('unsupported')) as (arg: never) => void);
    player.addListener('authentication_error', (({ message }: { message: string }) => {
      // Tokens from before still could play here lack the `streaming` scope.
      this.setStatus('needs-reconnect', message);
    }) as (arg: never) => void);
    player.addListener('account_error', (() => this.setStatus('premium')) as (arg: never) => void);
    player.addListener('playback_error', (({ message }: { message: string }) => {
      for (const fn of this.statusFns) fn(this.status, message);
    }) as (arg: never) => void);
    player.addListener('autoplay_failed', (() => {
      this.activated = false;
      for (const fn of this.statusFns) fn(this.status, 'autoplay');
    }) as (arg: never) => void);
    const connected = await player.connect().catch(() => false);
    if (!connected && this.status === 'loading') this.setStatus('unsupported');
  }

  private setStatus(s: LocalStatus, message?: string): void {
    this.status = s;
    for (const fn of this.statusFns) fn(s, message);
  }

  private unlock = () => {
    this.activate();
  };

  /** Call from inside a tap so audio may start. Cheap; safe to repeat. */
  activate(): void {
    if (this.activated || !this.player) return;
    this.activated = true;
    this.player.activateElement().catch(() => {
      this.activated = false;
    });
  }

  get ready(): boolean {
    return this.status === 'ready' && !!this.deviceId;
  }

  onState(fn: (s: SdkState | null) => void): () => void {
    this.stateFns.add(fn);
    return () => this.stateFns.delete(fn);
  }

  onStatus(fn: (s: LocalStatus, message?: string) => void): () => void {
    this.statusFns.add(fn);
    return () => this.statusFns.delete(fn);
  }

  pause(): Promise<void> {
    return this.player?.pause() ?? Promise.resolve();
  }

  resume(): Promise<void> {
    this.activate();
    return this.player?.resume() ?? Promise.resolve();
  }

  seek(ms: number): Promise<void> {
    return this.player?.seek(ms) ?? Promise.resolve();
  }

  next(): Promise<void> {
    return this.player?.nextTrack() ?? Promise.resolve();
  }

  previous(): Promise<void> {
    return this.player?.previousTrack() ?? Promise.resolve();
  }

  current(): Promise<SdkState | null> {
    return this.player?.getCurrentState() ?? Promise.resolve(null);
  }

  dispose(): void {
    this.disposed = true;
    for (const ev of ['pointerup', 'keydown', 'touchend'] as const) document.removeEventListener(ev, this.unlock, { capture: true });
    this.player?.disconnect();
    this.player = null;
    this.stateFns.clear();
    this.statusFns.clear();
  }
}
