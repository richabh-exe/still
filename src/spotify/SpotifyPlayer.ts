/**
 * PlayerSource backed by Spotify. Two halves:
 *  - still's own device (Web Playback SDK, see webPlayback.ts): the audio
 *    plays inside still, so the Spotify app never has to be opened first;
 *  - the Web API, to start music, read the player and control any other
 *    Spotify Connect device the user picks.
 * When nothing is playing elsewhere, still plays here.
 */
import type { PlayerSource } from '../core/player';
import type { PlayerState, Track } from '../core/types';
import { accessToken, canStream } from './auth';
import { pickImage, sp, SpotifyError, toTrack, type ApiDevice, type ApiPlayer } from './api';
import { LocalDevice, type LocalStatus, type SdkState, type SdkTrack } from './webPlayback';

const now = () => performance.now();

export type PlayerIssue = { kind: 'no-device' } | { kind: 'premium' } | { kind: 'reconnect' } | { kind: 'error'; message: string };

/** Same song even when Spotify relinks it to another URI for this market. */
function sameTrack(a: Track | null, b: Track | null): boolean {
  if (!a || !b) return false;
  return a.uri === b.uri || (a.name === b.name && Math.abs(a.durationMs - b.durationMs) < 2500 && a.artist.split(',')[0] === b.artist.split(',')[0]);
}

function sdkTrack(t: SdkTrack, durationMs: number): Track {
  const idOf = (uri: string) => uri.split(':').pop();
  return {
    uri: t.linked_from?.uri ?? t.uri,
    name: t.name,
    artist: t.artists.map((a) => a.name).join(', '),
    artists: t.artists.map((a) => ({ id: idOf(a.uri), name: a.name })),
    album: t.album.name,
    albumUri: t.album.uri,
    durationMs: durationMs || t.duration_ms || 0,
    imageUrl: pickImage(t.album.images.map((i) => ({ url: i.url, width: i.width ?? null, height: i.height ?? null })), 600),
    isEpisode: t.type === 'episode',
  };
}

export class SpotifyPlayer implements PlayerSource {
  private listeners = new Set<(s: PlayerState) => void>();
  private issueListeners = new Set<(i: PlayerIssue) => void>();
  private localListeners = new Set<(s: LocalStatus) => void>();
  private state: PlayerState = { track: null, positionMs: 0, isPaused: true, playbackSpeed: 1, shuffle: false, repeat: 'off', saved: false, timestamp: now() };
  private timer: ReturnType<typeof setTimeout> | null = null;
  private savedFor = '';
  /** The device Spotify reports as active (null when nothing is). */
  private activeId: string | null = null;
  private activePlaying = false;
  /** A device the user chose in "Play on": stays the target while it is active. */
  private preferredId: string | null = null;
  private stopped = false;
  readonly local: LocalDevice;
  /** The sign-in lacks the `streaming` scope: one reconnect lets still play here. */
  reconnectNeeded = !canStream();
  device: { id: string; name: string; type: string } | null = null;

  constructor() {
    this.local = new LocalDevice(() => accessToken());
    this.local.onStatus((s, message) => {
      if (message === 'autoplay') this.issue({ kind: 'error', message: 'Tap play to start the sound on this device.' });
      else if (message && s === 'ready') this.issue({ kind: 'error', message });
      else if (s === 'needs-reconnect') {
        this.reconnectNeeded = true;
        this.issue({ kind: 'reconnect' });
      }
      if (s === 'ready') this.reconnectNeeded = false;
      for (const fn of this.localListeners) fn(s);
    });
    this.local.onState((s) => this.fromSdk(s));
    void this.poll();
    document.addEventListener('visibilitychange', this.onVisible);
  }

  private onVisible = () => {
    if (document.visibilityState === 'visible') void this.poll();
  };

  private emit(): void {
    for (const l of this.listeners) l(this.state);
  }

  private issue(i: PlayerIssue): void {
    for (const l of this.issueListeners) l(i);
  }

  onIssue(fn: (i: PlayerIssue) => void): () => void {
    this.issueListeners.add(fn);
    return () => this.issueListeners.delete(fn);
  }

  /** Status of still's own device: ready, loading, or why it cannot play here. */
  get localStatus(): LocalStatus {
    return this.local.status;
  }

  onLocalStatus(fn: (s: LocalStatus) => void): () => void {
    this.localListeners.add(fn);
    return () => this.localListeners.delete(fn);
  }

  /** True while the music is coming out of still itself. */
  get playingHere(): boolean {
    return !!this.activeId && this.activeId === this.local.deviceId;
  }

  private schedule(ms: number): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.stopped || document.visibilityState === 'hidden') return;
    this.timer = setTimeout(() => void this.poll(), ms);
  }

  /** Where a new command should go: the user's pick, music already playing elsewhere, else here. */
  private target(): string | null {
    if (this.preferredId && this.preferredId === this.activeId) return this.activeId;
    if (this.activeId && this.activeId !== this.local.deviceId && this.activePlaying) return this.activeId;
    if (this.local.ready) return this.local.deviceId;
    return this.activeId;
  }

  /** still's own device reports instantly; the Web API is polled for everything else. */
  private fromSdk(s: SdkState | null): void {
    if (!s) {
      // Playback moved to another device.
      if (this.playingHere) this.activeId = null;
      this.schedule(300);
      return;
    }
    const cur = s.track_window.current_track;
    if (!cur) return;
    this.activeId = this.local.deviceId;
    this.activePlaying = !s.paused;
    this.device = this.local.deviceId ? { id: this.local.deviceId, name: this.local.name, type: 'Computer' } : null;
    const incoming = sdkTrack(cur, s.duration);
    const keep = sameTrack(this.state.track, incoming);
    const track = keep ? this.state.track! : incoming;
    // The SDK's own timestamp says when `position` was true (epoch ms).
    const age = s.timestamp ? Date.now() - s.timestamp : 0;
    const t = now() - (age > 0 && age < 3000 ? age : 0);
    this.state = {
      track,
      positionMs: s.position,
      isPaused: s.paused,
      playbackSpeed: 1,
      shuffle: s.shuffle,
      repeat: s.repeat_mode === 2 ? 'track' : s.repeat_mode === 1 ? 'context' : 'off',
      saved: keep ? this.state.saved : false,
      timestamp: t,
    };
    this.emit();
    if (!keep || this.savedFor !== track.uri) void this.refreshSaved(track.uri);
    if (!keep) this.schedule(600); // fill in album year and the rest from the Web API
  }

  /** Read the player; App Remote would push this, the Web API needs polling. */
  async poll(): Promise<void> {
    try {
      const t0 = now();
      const p = await sp<ApiPlayer>('/me/player?additional_types=episode');
      const t1 = now();
      if (!p || !p.item) {
        this.device = null;
        this.activeId = null;
        this.activePlaying = false;
        if (this.state.track && !this.state.isPaused) {
          this.state = { ...this.state, positionMs: this.position(), isPaused: true, timestamp: t1 };
          this.emit();
        }
        this.schedule(4000);
        return;
      }
      const apiTrack: Track = toTrack(p.item);
      if (p.device) {
        this.device = { id: p.device.id, name: p.device.name, type: p.device.type };
        this.activeId = p.device.id;
      }
      this.activePlaying = p.is_playing;
      const keep = sameTrack(this.state.track, apiTrack);
      // Keep the URI the stage already uses (relinked tracks differ), take the richer details.
      const track = keep ? { ...apiTrack, uri: this.state.track!.uri } : apiTrack;
      this.state = {
        track,
        positionMs: p.progress_ms ?? 0,
        isPaused: !p.is_playing,
        playbackSpeed: 1,
        shuffle: p.shuffle_state,
        repeat: p.repeat_state,
        saved: keep ? this.state.saved : false,
        // Half the round trip is our best guess at when progress_ms was true.
        timestamp: t0 + (t1 - t0) / 2,
      };
      this.emit();
      if (!keep || this.savedFor !== track.uri) void this.refreshSaved(track.uri);
      // Here, the SDK reports changes as they happen: poll lightly. Elsewhere, poll faster near a track's end.
      const left = track.durationMs - (p.progress_ms ?? 0);
      const here = this.playingHere;
      this.schedule(here ? 5000 : p.is_playing ? Math.min(1500, Math.max(250, left + 150)) : 3000);
    } catch (e) {
      if (e instanceof SpotifyError && e.status === 401) this.stopped = true;
      this.schedule(5000);
    }
  }

  private async refreshSaved(uri: string): Promise<void> {
    this.savedFor = uri;
    try {
      const r = await sp<boolean[]>(`/me/library/contains?uris=${encodeURIComponent(uri)}`);
      if (this.state.track?.uri === uri && r) {
        this.state = { ...this.state, saved: !!r[0] };
        this.emit();
      }
    } catch {
      /* best effort */
    }
  }

  private position(): number {
    const s = this.state;
    return s.isPaused ? s.positionMs : s.positionMs + (now() - s.timestamp);
  }

  private optimistic(patch: Partial<PlayerState>): void {
    this.state = { ...this.state, positionMs: this.position(), timestamp: now(), ...patch };
    this.emit();
  }

  /**
   * Apply a change locally at once, send it, then re-read the truth. Only a
   * command that starts sound may pick a new device; the rest go to the active one.
   */
  private async command(optimistic: Partial<PlayerState>, path: string, init: RequestInit, starts = false): Promise<void> {
    const device = starts ? this.target() : this.activeId;
    if (device && device === this.local.deviceId) this.local.activate();
    this.optimistic(optimistic);
    try {
      const sep = path.includes('?') ? '&' : '?';
      await sp(device && !path.includes('device_id') ? `${path}${sep}device_id=${device}` : path, init);
    } catch (e) {
      this.handle(e);
    }
    this.schedule(350);
  }

  private handle(e: unknown): void {
    if (e instanceof SpotifyError) {
      if (e.status === 404 || e.reason === 'NO_ACTIVE_DEVICE') this.issue({ kind: 'no-device' });
      else if (e.status === 403 && /premium/i.test(e.message)) this.issue({ kind: 'premium' });
      else this.issue({ kind: 'error', message: e.message });
    }
  }

  subscribe(listener: (s: PlayerState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  getState(): PlayerState {
    return this.state;
  }

  play(): void {
    if (this.playingHere) {
      this.optimistic({ isPaused: false });
      void this.local.resume();
      return;
    }
    // Nothing active anywhere: bring the last session here and carry on.
    if (!this.activeId && this.local.ready) {
      this.local.activate();
      this.optimistic({ isPaused: false });
      void this.transfer(this.local.deviceId!, true, false).catch((e) => this.handle(e));
      return;
    }
    void this.command({ isPaused: false }, '/me/player/play', { method: 'PUT' }, true);
  }

  pause(): void {
    if (this.playingHere) {
      this.optimistic({ isPaused: true });
      void this.local.pause();
      return;
    }
    void this.command({ isPaused: true }, '/me/player/pause', { method: 'PUT' });
  }

  togglePlay(): void {
    if (this.state.isPaused) this.play();
    else this.pause();
  }

  next(): void {
    if (this.playingHere) return void this.local.next();
    void this.command({}, '/me/player/next', { method: 'POST' });
  }

  previous(): void {
    if (this.playingHere) return void this.local.previous();
    void this.command({}, '/me/player/previous', { method: 'POST' });
  }

  seek(positionMs: number): void {
    const ms = Math.max(0, Math.round(positionMs));
    if (this.playingHere) {
      this.optimistic({ positionMs: ms });
      void this.local.seek(ms);
      return;
    }
    void this.command({ positionMs: ms }, `/me/player/seek?position_ms=${ms}`, { method: 'PUT' });
  }

  setShuffle(on: boolean): void {
    void this.command({ shuffle: on }, `/me/player/shuffle?state=${on}`, { method: 'PUT' });
  }

  cycleRepeat(): void {
    const next = this.state.repeat === 'off' ? 'context' : this.state.repeat === 'context' ? 'track' : 'off';
    void this.command({ repeat: next }, `/me/player/repeat?state=${next}`, { method: 'PUT' });
  }

  toggleSaved(): void {
    const uri = this.state.track?.uri;
    if (!uri) return;
    const saved = !this.state.saved;
    this.state = { ...this.state, saved };
    this.emit();
    void sp('/me/library', { method: saved ? 'PUT' : 'DELETE', body: JSON.stringify({ uris: [uri] }) }).catch((e) => this.handle(e));
  }

  /** Start a context (album, playlist, artist) or a list of tracks — here unless music is playing elsewhere. */
  async playItems(opts: { contextUri?: string; uris?: string[]; offsetUri?: string }): Promise<void> {
    const body: Record<string, unknown> = {};
    if (opts.contextUri) body.context_uri = opts.contextUri;
    if (opts.uris) body.uris = opts.uris;
    if (opts.offsetUri && !opts.contextUri?.startsWith('spotify:artist:')) body.offset = { uri: opts.offsetUri };
    const send = (device: string | null) => sp(`/me/player/play${device ? `?device_id=${device}` : ''}`, { method: 'PUT', body: JSON.stringify(body) });
    const device = this.target();
    if (device && device === this.local.deviceId) this.local.activate();
    try {
      await send(device);
      this.schedule(400);
    } catch (e) {
      // The remembered device went away: fall back to playing here.
      if (e instanceof SpotifyError && (e.status === 404 || e.reason === 'NO_ACTIVE_DEVICE') && this.local.ready && device !== this.local.deviceId) {
        try {
          await send(this.local.deviceId);
          this.activeId = this.local.deviceId;
          this.schedule(400);
          return;
        } catch (e2) {
          this.handle(e2);
          throw e2;
        }
      }
      this.handle(e);
      throw e;
    }
  }

  async devices(): Promise<ApiDevice[]> {
    const r = await sp<{ devices: ApiDevice[] }>('/me/player/devices');
    return r?.devices ?? [];
  }

  /** Move playback to a device; `remember` makes it the target for later plays. */
  async transfer(deviceId: string, play = true, remember = true): Promise<void> {
    if (remember) this.preferredId = deviceId === this.local.deviceId ? null : deviceId;
    if (deviceId === this.local.deviceId) this.local.activate();
    await sp('/me/player', { method: 'PUT', body: JSON.stringify({ device_ids: [deviceId], play }) });
    this.activeId = deviceId;
    this.activePlaying = play;
    this.schedule(600);
  }

  dispose(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.local.dispose();
    this.listeners.clear();
    this.issueListeners.clear();
    this.localListeners.clear();
  }
}
