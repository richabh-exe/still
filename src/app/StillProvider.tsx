import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PlaybackClock, normaliseOffset } from '../core/clock';
import { chooseScene, type Choice } from '../core/engine';
import { lyricDensity } from '../core/lyrics';
import type { PlayerSource } from '../core/player';
import { SCENES } from '../core/scenes';
import type { LyricsState, PlayerState, SceneId, Track } from '../core/types';
import { DEMO_TRACKS } from '../data/demo';
import { DemoCatalog, SpotifyCatalog, type Catalog } from '../library/catalog';
import { lyricsFor } from '../library/enrich';
import { DemoPlayer } from '../player/DemoPlayer';
import { useSystemReducedMotion } from '../platform/hooks';
import { load, loadRaw, save } from '../platform/storage';
import { artworkFromFile, type Artwork } from '../render/covers';
import { onMiniChanged, onSpotifyAuth } from '../desktop/bridge';
import { finishSignIn, handleRedirect, isSignedIn, logout, startLogin } from '../spotify/auth';
import { SpotifyPlayer, type PlayerIssue } from '../spotify/SpotifyPlayer';
import type { LocalStatus } from '../spotify/webPlayback';
import { chromeFor, glParams, loadTrackData, type Frame, type TrackData } from './frame';
import { DEFAULT_PREFS, DEFAULT_SETTINGS, migrateSettings, type Settings, type TrackPrefs } from './settings';

export type Motion = 'full' | 'reduced' | 'off';
export type Source = 'demo' | 'spotify';

export interface UiState {
  lyricsOpen: boolean;
  pickerOpen: boolean;
  settingsOpen: boolean;
  devicesOpen: boolean;
  stage: boolean;
  /** Windows app: the window is the always-on-top mini player. */
  mini: boolean;
}

export interface StillApi {
  source: Source;
  player: PlayerSource;
  spotify: SpotifyPlayer | null;
  catalog: Catalog;
  state: PlayerState;
  track: Track | null;
  clock: PlaybackClock;
  frame: Frame | null;
  lyrics: LyricsState;
  offsetMs: number;
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  prefs: TrackPrefs;
  pickScene: (id: SceneId | null) => void;
  toggleExclude: (id: SceneId) => void;
  nudgeOffset: (deltaMs: number) => void;
  resetPicks: () => void;
  beatSync: { bpm: number; offsetMs: number } | null;
  setBeatSync: (v: { bpm: number; offsetMs: number } | null) => void;
  motion: Motion;
  ui: UiState;
  setUi: (patch: Partial<UiState>) => void;
  applyImage: (file: File) => Promise<void>;
  toast: string | null;
  say: (msg: string) => void;
  connect: () => Promise<void>;
  disconnect: () => void;
  authError: string | null;
  /** still's own Spotify device: ready to play here, or why not. Null in the demo. */
  localStatus: LocalStatus | null;
  /** The saved sign-in predates in-app playback: one reconnect adds it. */
  needsReconnect: boolean;
}

const Ctx = createContext<StillApi | null>(null);

/* One player per source for the page's lifetime (StrictMode-safe). */
let demoPlayer: DemoPlayer | null = null;
let spotifyPlayer: SpotifyPlayer | null = null;
const getDemo = () => (demoPlayer ??= new DemoPlayer(DEMO_TRACKS));
const getSpotify = () => (spotifyPlayer ??= new SpotifyPlayer());

const LYRICS_LATENCY_MS = 360;
const LOADING: LyricsState = { kind: 'loading' };

export function StillProvider({ children }: { children: ReactNode }) {
  const [source, setSource] = useState<Source>(() => (isSignedIn() ? 'spotify' : 'demo'));
  const [authError, setAuthError] = useState<string | null>(null);
  const spotify = source === 'spotify' ? getSpotify() : null;
  const player: PlayerSource = spotify ?? getDemo();
  const catalog = useMemo<Catalog>(() => (spotify ? new SpotifyCatalog(spotify) : new DemoCatalog(getDemo())), [spotify]);
  const clock = useMemo(() => new PlaybackClock(() => performance.now()), []);
  const [state, setState] = useState<PlayerState>(() => player.getState());
  const [settings, setSettings] = useState<Settings>(() => {
    const raw = loadRaw<Partial<Settings> | null>('settings', null);
    return migrateSettings(load('settings', DEFAULT_SETTINGS), raw?.knownScenes, raw !== null);
  });
  const [prefs, setPrefs] = useState<TrackPrefs>(() => load('prefs', DEFAULT_PREFS));
  const [ui, setUiState] = useState<UiState>({ lyricsOpen: false, pickerOpen: false, settingsOpen: false, devicesOpen: false, stage: false, mini: false });
  const [data, setData] = useState<TrackData | null>(null);
  const [liveLyrics, setLiveLyrics] = useState<{ uri: string; lyrics: LyricsState } | null>(null);
  const [overrides, setOverrides] = useState<Record<string, Artwork>>({});
  const [decision, setDecision] = useState<{ uri: string; choice: Choice } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<LocalStatus | null>(null);
  const [, setPlayerGen] = useState(0);
  const [needsReconnect, setNeedsReconnect] = useState(false);
  // Scene history with the song it was for: replays of one song never count as variety.
  const history = useRef<Array<{ uri: string; scene: SceneId }>>(
    loadRaw<unknown[]>('history.v2', []).filter((h): h is { uri: string; scene: SceneId } => typeof h === 'object' && h !== null && 'uri' in h),
  );
  const systemReduced = useSystemReducedMotion();

  const say = useCallback((msg: string) => setToast(msg), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  // After a sign-in attempt: show why it failed, or switch to Spotify.
  const signedIn = useCallback(
    (err: string | null, returning: boolean) => {
      if (err) setAuthError(err);
      else if (isSignedIn()) {
        // A reconnect brings new permissions: start a fresh player with the new token.
        if (returning && spotifyPlayer) {
          spotifyPlayer.dispose();
          spotifyPlayer = null;
          setPlayerGen((g) => g + 1);
        }
        setSource('spotify');
        if (returning || new URLSearchParams(window.location.search).size === 0) say('Connected to Spotify');
      }
    },
    [say],
  );

  // Finish a Spotify sign-in if this load is the redirect back.
  useEffect(() => {
    const returning = new URLSearchParams(window.location.search).has('code');
    void handleRedirect().then((err) => signedIn(err, returning));
  }, [signedIn]);

  // Windows app: sign-in happens in a Rust window, which sends the result here.
  useEffect(() => {
    if (!__STILL_DESKTOP__) return;
    const offs = [
      onSpotifyAuth((r) => void finishSignIn(r.code, r.state, r.error).then((err) => signedIn(err, !err))),
      onMiniChanged((mini) => setUiState((u) => ({ ...u, mini, stage: mini ? false : u.stage }))),
    ];
    return () => offs.forEach((p) => void p.then((off) => off()));
  }, [signedIn]);

  // PlayerState → clock re-anchor (sync model) → React state.
  useEffect(
    () =>
      player.subscribe((s) => {
        clock.reanchor({ positionMs: s.positionMs, timestamp: s.timestamp, speed: s.playbackSpeed, paused: s.isPaused, durationMs: s.track?.durationMs ?? 0 });
        setState(s);
      }),
    [player, clock],
  );

  useEffect(() => {
    if (!spotify) return;
    setLocalStatus(spotify.localStatus);
    setNeedsReconnect(spotify.reconnectNeeded);
    const offStatus = spotify.onLocalStatus((s) => {
      setLocalStatus(s);
      if (s === 'ready') setNeedsReconnect(false);
    });
    const offIssue = spotify.onIssue((i: PlayerIssue) => {
      if (i.kind === 'no-device') setUiState((u) => ({ ...u, devicesOpen: true }));
      else if (i.kind === 'premium') say('Playback needs Spotify Premium.');
      else if (i.kind === 'reconnect') setNeedsReconnect(true);
      else say(i.message);
    });
    return () => {
      offStatus();
      offIssue();
    };
  }, [spotify, say]);

  const uri = state.track?.uri ?? null;
  const track = state.track;
  const demo = useMemo(() => (source === 'demo' ? DEMO_TRACKS.find((t) => t.uri === uri) ?? null : null), [source, uri]);
  const trackRef = useRef(track);
  trackRef.current = track;

  // Gather everything about the track. Palette is on-device and fast.
  useEffect(() => {
    const t = trackRef.current;
    if (!t) return;
    let alive = true;
    if (demo) DemoCatalog.notePlayed(demo.uri);
    void loadTrackData(t, overrides[t.uri], demo ?? undefined).then((d) => {
      if (alive) setData(d);
    });
    return () => {
      alive = false;
    };
  }, [uri, demo, overrides]);

  // Lyrics: demo lyrics "arrive" after a beat; real ones come from LRCLIB.
  const dataUri = data?.track.uri;
  const dataLyrics = data?.lyrics;
  useEffect(() => {
    const t = trackRef.current;
    if (!t) return;
    let alive = true;
    if (demo) {
      if (dataUri !== demo.uri || !dataLyrics) return;
      const timer = setTimeout(() => alive && setLiveLyrics({ uri: demo.uri, lyrics: dataLyrics }), LYRICS_LATENCY_MS);
      return () => {
        alive = false;
        clearTimeout(timer);
      };
    }
    void lyricsFor(t).then((l) => alive && setLiveLyrics({ uri: t.uri, lyrics: l }));
    return () => {
      alive = false;
    };
  }, [uri, demo, dataUri, dataLyrics]);

  // Decide the scene: once per track change, again only when the user changes a mode or a pick.
  const currentPick = data ? prefs.picks[data.track.uri] : undefined;
  const currentExcluded = data ? prefs.excluded[data.track.uri] : undefined;
  useEffect(() => {
    if (!data) return;
    const songUri = data.track.uri;
    const prior = history.current.filter((h) => h.uri !== songUri);
    const choice = chooseScene({
      seed: data.seed,
      signals: data.signals,
      mode: settings.mode,
      pinned: settings.pinned,
      sequence: settings.sequence,
      albumKey: data.track.album,
      history: prior.map((h) => h.scene),
      manualPick: currentPick,
      excluded: currentExcluded,
      enabled: settings.enabled,
      varietyBoost: settings.varietyBoost,
    });
    history.current = [...prior, { uri: songUri, scene: choice.sceneId }].slice(-24);
    save('history.v2', history.current);
    setDecision({ uri: data.track.uri, choice });
  }, [data, settings.mode, settings.pinned, settings.sequence, settings.varietyBoost, settings.enabled, currentPick, currentExcluded]);

  const lyrics: LyricsState = useMemo(() => (!data || !liveLyrics || liveLyrics.uri !== data.track.uri ? LOADING : liveLyrics.lyrics), [data, liveLyrics]);

  const frame = useMemo<Frame | null>(() => {
    if (!data || !decision || decision.uri !== data.track.uri) return null;
    const sceneId = decision.choice.sceneId;
    // Lyrics that arrive after the decision inform the signals shown, never the scene (PRD §06).
    const density = lyrics.kind === 'synced' ? lyricDensity(lyrics.lines) : data.signals.lyricDensity;
    return {
      ...data,
      lyrics,
      signals: { ...data.signals, lyricDensity: density },
      sceneId,
      choice: decision.choice,
      chrome: chromeFor(sceneId, data.palette, settings.highContrast),
      gl: glParams(sceneId, data, data.signals.energy ?? 0.5),
    };
  }, [data, decision, settings.highContrast, lyrics]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      save('settings', next);
      return next;
    });
  }, []);

  const writePrefs = useCallback((f: (p: TrackPrefs) => TrackPrefs) => {
    setPrefs((p) => {
      const next = f(p);
      save('prefs', next);
      return next;
    });
  }, []);

  const pickScene = useCallback(
    (id: SceneId | null) => {
      if (!uri) return;
      writePrefs((p) => {
        const picks = { ...p.picks };
        if (id) picks[uri] = id;
        else delete picks[uri];
        return { ...p, picks };
      });
      say(id ? `${SCENES[id].name} saved for this song` : 'Back to automatic for this song');
    },
    [uri, writePrefs, say],
  );

  const toggleExclude = useCallback(
    (id: SceneId) => {
      if (!uri) return;
      writePrefs((p) => {
        const cur = new Set(p.excluded[uri] ?? []);
        const removing = cur.has(id);
        if (removing) cur.delete(id);
        else cur.add(id);
        say(removing ? `${SCENES[id].name} allowed again for this song` : `${SCENES[id].name} won’t be used for this song`);
        const picks = { ...p.picks };
        if (!removing && picks[uri] === id) delete picks[uri];
        return { ...p, picks, excluded: { ...p.excluded, [uri]: [...cur] } };
      });
    },
    [uri, writePrefs, say],
  );

  const nudgeOffset = useCallback(
    (delta: number) => {
      if (!uri) return;
      writePrefs((p) => ({ ...p, offsets: { ...p.offsets, [uri]: normaliseOffset((p.offsets[uri] ?? 0) + delta) } }));
    },
    [uri, writePrefs],
  );

  const setBeatSync = useCallback(
    (v: { bpm: number; offsetMs: number } | null) => {
      if (!uri) return;
      writePrefs((p) => {
        const beats = { ...(p.beats ?? {}) };
        if (v) beats[uri] = v;
        else delete beats[uri];
        return { ...p, beats };
      });
      say(v ? `Beat synced: ${Math.round(v.bpm)} BPM` : 'Beat sync cleared for this song');
    },
    [uri, writePrefs, say],
  );

  const resetPicks = useCallback(() => {
    writePrefs(() => DEFAULT_PREFS);
    say('Per-song scene picks cleared');
  }, [writePrefs, say]);

  const setUi = useCallback((patch: Partial<UiState>) => setUiState((u) => ({ ...u, ...patch })), []);

  const applyImage = useCallback(
    async (file: File) => {
      if (!uri || !file.type.startsWith('image/')) return;
      try {
        const art = await artworkFromFile(file);
        setOverrides((o) => ({ ...o, [uri]: art }));
        say('Using your image for this song — palette re-read');
      } catch {
        say('That image could not be read. Try a JPG or PNG.');
      }
    },
    [uri, say],
  );

  const connect = useCallback(async () => {
    try {
      setAuthError(null);
      await startLogin();
    } catch (e) {
      setAuthError((e as Error).message);
    }
  }, []);

  const disconnect = useCallback(() => {
    logout();
    spotifyPlayer?.dispose();
    spotifyPlayer = null;
    setSource('demo');
    setData(null);
    say('Disconnected from Spotify — showing the demo reel');
  }, [say]);

  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __still: object }).__still = { player, update, setUi, catalog };
  }, [player, update, setUi, catalog]);

  const motion: Motion = settings.motion === 'system' ? (systemReduced ? 'reduced' : 'full') : settings.motion;
  const offsetMs = uri ? prefs.offsets[uri] ?? 0 : 0;

  const api: StillApi = {
    source, player, spotify, catalog, state, track, clock, frame, lyrics, offsetMs, settings, update, prefs,
    pickScene, toggleExclude, nudgeOffset, resetPicks, beatSync: uri ? prefs.beats?.[uri] ?? null : null, setBeatSync,
    motion, ui, setUi, applyImage, toast, say, connect, disconnect, authError,
    localStatus: spotify ? localStatus : null, needsReconnect: !!spotify && needsReconnect,
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useStill(): StillApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStill outside StillProvider');
  return v;
}
