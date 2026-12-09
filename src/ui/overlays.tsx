import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { chromeFor, cssVars, glParams, type Frame } from '../app/frame';
import { useActiveLine, useSyncedLines, useTick } from '../app/lyricHooks';
import type { BeatIntensity, LyricSize, MotionSetting, PreviewDevice } from '../app/settings';
import { tapToSync } from '../platform/beatListener';
import { HOTKEYS, setMini } from '../desktop/bridge';
import { BUILT_IN_CLIENT_ID, getOwnClientId, redirectUri, setClientId, usesOwnApp } from '../spotify/auth';
import { useStill } from '../app/StillProvider';
import { toHex } from '../core/color';
import { REEL, SCENES } from '../core/scenes';
import type { SceneId, SceneMode } from '../core/types';
import { DEMO_TRACKS } from '../data/demo';
import { pulseShapes } from '../render/sceneGl';
import { snapshot } from '../render/StageRenderer';
import { TREATMENTS } from '../scenes/treatments';
import { Scrubber, Transport } from './controls';
import { Close, ImageIcon } from './icons';
import { LyricList } from './lyrics';

const EASE_SETTLE = [0.16, 1, 0.3, 1] as const;

/* ───────────── Sheet (dialog shell) ───────────── */

function Sheet({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('button, [href], input, select, [tabindex]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
      if (e.key === 'Tab' && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input, select, [tabindex]:not([tabindex="-1"])')];
        if (!f.length) return;
        const first = f[0]!, last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      opener?.focus?.();
    };
  }, []);
  return (
    <motion.div className="sheet-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
      <div className="sheet-scrim" onClick={onClose} />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`sheet ${className}`}
        initial={{ y: 28, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 20, opacity: 0, transition: { duration: 0.18 } }}
        transition={{ duration: 0.32, ease: EASE_SETTLE }}
      >
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="ctl ctl--icon" aria-label="Close" onClick={onClose}>
            <Close size={20} />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
      </motion.div>
    </motion.div>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'is-on' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="toggle">
      <span className="toggle-text">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-ui" aria-hidden="true" />
    </label>
  );
}

/* ───────────── Lyrics view ───────────── */

export function LyricsView({ tablet }: { tablet: boolean }) {
  const { ui, setUi, frame, state } = useStill();
  const close = () => setUi({ lyricsOpen: false });
  const drag = useDragControls();
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wake = () => {
    setIdle(false);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    if (tablet) idleTimer.current = setTimeout(() => setIdle(true), 4000);
  };
  useEffect(() => {
    if (!ui.lyricsOpen) return;
    wake();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.lyricsOpen, tablet]);

  return (
    <AnimatePresence>
      {ui.lyricsOpen && frame && (
        <motion.div
          className={`lyrics-view ${idle ? 'is-idle' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label={`Lyrics: ${state.track?.name ?? ''}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.32 }}
          onPointerMove={wake}
          onPointerDown={wake}
        >
          <div className="lv-backdrop" />
          <motion.div
            className="lv-sheet"
            drag="y"
            dragControls={drag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 650) close();
            }}
            initial={{ y: 36 }}
            animate={{ y: 0 }}
            exit={{ y: 36 }}
            transition={{ duration: 0.4, ease: EASE_SETTLE }}
          >
            <header className="lv-head" onPointerDown={(e) => drag.start(e)}>
              <span className="lv-grip" aria-hidden="true" />
              <img className="lv-art" src={frame.artwork.url} alt="" />
              <div className="lv-meta">
                <strong>{state.track?.name}</strong>
                <span>{state.track?.artist}</span>
              </div>
              <button type="button" className="ctl ctl--icon" aria-label="Close lyrics" onClick={close} autoFocus>
                <Close size={22} />
              </button>
            </header>
            <LyricList variant="view" />
            <footer className="lv-foot">
              <Scrubber />
              <Transport />
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ───────────── Scene picker ───────────── */

function frameAs(frame: Frame, id: SceneId, highContrast: boolean): Frame {
  return { ...frame, sceneId: id, chrome: chromeFor(id, frame.palette, highContrast), gl: glParams(id, frame, frame.signals.energy ?? 0.5) };
}

function SceneCard({ frame, id, active, excluded, onPick, onExclude }: { frame: Frame; id: SceneId; active: boolean; excluded: boolean; onPick: () => void; onExclude: () => void }) {
  const { settings } = useStill();
  const f = useMemo(() => frameAs(frame, id, settings.highContrast), [frame, id, settings.highContrast]);
  const thumb = useMemo(() => {
    const art = { x: 0.15, y: 0.42, w: 0.7, h: 0.56 };
    f.gl.shapes.set(pulseShapes(f.seed, art, 0.8));
    return snapshot(f.gl, { art, horizon: art.y, textTop: 0, beat: 0.15, night: 0, day: new Date().getHours() / 24, play: 0, pointer: [0, 0], gain: 0 }, 240, 300);
  }, [f]);
  const T = TREATMENTS[id];
  const meta = SCENES[id];
  return (
    <div className={`scene-card ${active ? 'is-active' : ''} ${excluded ? 'is-excluded' : ''}`} style={cssVars(f.chrome) as React.CSSProperties} data-scene={id}>
      <button type="button" className="scene-card-main" onClick={onPick} aria-pressed={active} aria-label={`${meta.name}: ${meta.blurb}`} disabled={excluded}>
        <span className="scene-thumb" style={thumb ? { backgroundImage: `url(${thumb})` } : undefined}>
          <span className="scene-thumb-slot" data-scene={id}>
            <T frame={f} mini />
          </span>
        </span>
        <span className="scene-card-name">{meta.name}</span>
        <span className="scene-card-mood">{meta.mood}</span>
      </button>
      <button type="button" className="scene-card-x" onClick={onExclude} aria-pressed={excluded} aria-label={excluded ? `Allow ${meta.name} for this song` : `Never use ${meta.name} for this song`} title={excluded ? 'Allow again' : 'Never for this song'}>
        {excluded ? 'Allow' : 'Never'}
      </button>
    </div>
  );
}

function WhyThisScene({ frame }: { frame: Frame }) {
  const ranked = [...REEL].sort((a, b) => frame.choice.scores[b].score - frame.choice.scores[a].score);
  const s = frame.signals;
  const source: Record<string, string> = {
    auto: 'Highest score for this song’s signals.',
    variety: 'Variety boost: the top scene had played three times in a row, so the runner-up is showing.',
    manual: 'You picked this scene for this song.',
    pinned: 'Pinned for every song.',
    sequence: 'Next in your sequence.',
    shuffle: 'Shuffled, avoiding the last two scenes.',
    episode: 'Podcast episodes always use Studio.',
  };
  return (
    <details className="why">
      <summary>Why {SCENES[frame.sceneId].name}?</summary>
      <p className="why-source">{source[frame.choice.source]}</p>
      <ol className="why-scores">
        {ranked.map((id) => (
          <li key={id} className={id === frame.sceneId ? 'is-winner' : ''}>
            <span>{SCENES[id].name}</span>
            <span className="bar" style={{ '--v': frame.choice.scores[id].score } as React.CSSProperties} />
            <span className="num">{frame.choice.scores[id].score.toFixed(2)}</span>
          </li>
        ))}
      </ol>
      <dl className="why-signals">
        {s.tempo !== undefined && (<><dt>Tempo</dt><dd>{Math.round(s.tempo)} bpm</dd></>)}
        {s.energy !== undefined && (<><dt>Energy</dt><dd>{s.energy.toFixed(2)}</dd></>)}
        {s.valence !== undefined && (<><dt>Valence</dt><dd>{s.valence.toFixed(2)}</dd></>)}
        {s.acousticness !== undefined && (<><dt>Acoustic</dt><dd>{s.acousticness.toFixed(2)}</dd></>)}
        {s.tags && (<><dt>Tags</dt><dd>{s.tags.join(', ')}</dd></>)}
        {s.releaseYear && (<><dt>Released</dt><dd>{s.releaseYear}</dd></>)}
        {s.lyricDensity !== undefined && (<><dt>Lyric density</dt><dd>{s.lyricDensity.toFixed(1)} lines/min</dd></>)}
        {s.palette && (<><dt>Palette</dt><dd>brightness {s.palette.brightness.toFixed(2)}, saturation {s.palette.saturation.toFixed(2)}</dd></>)}
      </dl>
    </details>
  );
}

export function ScenePicker() {
  const { ui, setUi, frame, settings, update, prefs, pickScene, toggleExclude, state } = useStill();
  const uri = state.track?.uri ?? '';
  const excluded = new Set(prefs.excluded[uri] ?? []);
  const close = () => setUi({ pickerOpen: false });
  return (
    <AnimatePresence>
      {ui.pickerOpen && frame && (
        <Sheet title="Scenes" onClose={close} className="sheet--picker">
          <Segmented<SceneMode>
            label="Scene mode"
            value={settings.mode}
            onChange={(mode) => update({ mode })}
            options={[['auto', 'Auto'], ['pinned', 'Pinned'], ['sequence', 'Sequence'], ['shuffle', 'Shuffle']]}
          />
          <p className="picker-hint">
            {settings.mode === 'auto' && 'still picks a scene from each song’s mood. Tap a scene to keep it for this song.'}
            {settings.mode === 'pinned' && 'One scene for everything. Each song still gets its own colours and seed.'}
            {settings.mode === 'sequence' && 'Scenes follow a set pattern.'}
            {settings.mode === 'shuffle' && 'A random scene per song, never one of the last two.'}
          </p>
          {settings.mode === 'sequence' && (
            <Segmented
              label="Sequence"
              value={settings.sequence}
              onChange={(sequence) => update({ sequence })}
              options={[['rotate', 'Every song'], ['album', 'Per album']]}
            />
          )}
          {frame.sceneId === 'studio' ? (
            <p className="picker-hint">Podcasts always use Studio. Scenes apply to music.</p>
          ) : (
            <div className="picker-grid">
              {REEL.map((id) => (
                <SceneCard
                  key={id}
                  frame={frame}
                  id={id}
                  active={frame.sceneId === id}
                  excluded={excluded.has(id)}
                  onPick={() => (settings.mode === 'pinned' ? update({ pinned: id }) : pickScene(id))}
                  onExclude={() => toggleExclude(id)}
                />
              ))}
            </div>
          )}
          <div className="picker-foot">
            {prefs.picks[uri] && (
              <button type="button" className="btn-text" onClick={() => pickScene(null)}>
                Back to automatic for this song
              </button>
            )}
            <Toggle label="Variety boost" hint="Avoid the same scene four songs in a row" checked={settings.varietyBoost} onChange={(varietyBoost) => update({ varietyBoost })} />
          </div>
          <WhyThisScene frame={frame} />
        </Sheet>
      )}
    </AnimatePresence>
  );
}

/* ───────────── Beat: tap to sync ───────────── */

function TapSync() {
  const { clock, frame, beatSync, setBeatSync, state } = useStill();
  const taps = useRef<number[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [count, setCount] = useState(0);
  const finish = () => {
    const r = tapToSync(taps.current);
    taps.current = [];
    setCount(0);
    if (r) setBeatSync(r);
  };
  const tap = () => {
    if (timer.current) clearTimeout(timer.current);
    taps.current.push(clock.position());
    setCount(taps.current.length);
    if (taps.current.length >= 8) finish();
    else timer.current = setTimeout(finish, 1600);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const known = frame?.signals.tempo;
  const status = beatSync
    ? `Synced by you: ${Math.round(beatSync.bpm)} BPM`
    : known
      ? `Tempo from track data: ${Math.round(known)} BPM. Tap to line up the downbeat.`
      : 'No tempo known for this song. Tap along to set one.';
  return (
    <div className="tap-sync">
      <button type="button" className={`tap-pad ${count ? 'is-tapping' : ''}`} onClick={tap} disabled={state.isPaused} aria-describedby="tap-status">
        <span className="tap-ring" aria-hidden="true" />
        {state.isPaused ? 'Play the song, then tap' : count ? `${count} — keep tapping` : 'Tap on the beat'}
      </button>
      <p id="tap-status" className="set-hint">
        {status}{' '}
        {beatSync && (
          <button type="button" className="btn-text" onClick={() => setBeatSync(null)}>
            Clear
          </button>
        )}
      </p>
    </div>
  );
}

/* ───────────── Settings ───────────── */

function SpotifySettings({ source, connect, disconnect, authError }: { source: 'demo' | 'spotify'; connect: () => Promise<void>; disconnect: () => void; authError: string | null }) {
  const { localStatus, needsReconnect, setUi } = useStill();
  // Someone who already pasted a different Client ID sees that setup opened.
  const ownApp = usesOwnApp();
  return (
    <section className="set-group">
      <h3>Spotify</h3>
      {source === 'spotify' ? (
        <>
          <p className="set-hint">
            {localStatus === 'ready'
              ? 'Connected. still plays music on this device by itself, no Spotify app needed. It can also play on any other Spotify device.'
              : localStatus === 'unsupported'
                ? 'Connected. This browser can’t play Spotify audio itself, so still controls the Spotify app or another Spotify device.'
                : localStatus === 'premium'
                  ? 'Connected. Playing music needs Spotify Premium.'
                  : 'Connected. Getting this device ready to play…'}
          </p>
          {needsReconnect && (
            <>
              <p className="set-hint">One more step: reconnect so Spotify lets still play the audio itself.</p>
              <button type="button" className="btn-solid" onClick={() => void connect()}>Reconnect Spotify</button>
            </>
          )}
          <div className="copy-row">
            <button type="button" className="btn-line" onClick={() => setUi({ settingsOpen: false, devicesOpen: true })}>Choose where to play</button>
            <button type="button" className="btn-line" onClick={disconnect}>Disconnect Spotify</button>
          </div>
        </>
      ) : BUILT_IN_CLIENT_ID ? (
        <>
          <p className="set-hint">Sign in with your Spotify account to play your own music here. Playing needs Spotify Premium.</p>
          <button type="button" className="btn-solid" onClick={() => { setClientId(''); void connect(); }}>
            Connect Spotify
          </button>
          {authError && <p className="set-error" role="alert">{authError}</p>}
          <details className="set-advanced" open={ownApp}>
            <summary>Use your own Spotify app instead</summary>
            <OwnAppSetup connect={connect} />
          </details>
        </>
      ) : (
        <>
          <OwnAppSetup connect={connect} />
          {authError && <p className="set-error" role="alert">{authError}</p>}
        </>
      )}
    </section>
  );
}

/** Bring-your-own Spotify app: register it, then paste its Client ID. */
function OwnAppSetup({ connect }: { connect: () => Promise<void> }) {
  const [id, setId] = useState(getOwnClientId());
  const [copied, setCopied] = useState(false);
  const uri = redirectUri();
  return (
    <div className="own-app">
      <ol className="steps">
        <li>Open <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">developer.spotify.com/dashboard</a> and create an app. Tick both Web API and Web Playback SDK.</li>
        <li>
          Add this Redirect URI:
          <span className="copy-row">
            <code>{uri}</code>
            <button type="button" className="btn-text" onClick={() => { void navigator.clipboard?.writeText(uri).then(() => setCopied(true)); }}>{copied ? 'Copied' : 'Copy'}</button>
          </span>
        </li>
        <li>Paste the app’s Client ID here and connect. Spotify Premium is required for playback.</li>
      </ol>
      <label className="field">
        <span>Client ID</span>
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="32-character Client ID" spellCheck={false} autoComplete="off" />
      </label>
      <button type="button" className={BUILT_IN_CLIENT_ID ? 'btn-line' : 'btn-solid'} disabled={id.trim().length < 20} onClick={() => { setClientId(id); void connect(); }}>
        {BUILT_IN_CLIENT_ID ? 'Connect with this Client ID' : 'Connect Spotify'}
      </button>
    </div>
  );
}

export function SettingsSheet() {
  const { ui, setUi, settings, update, resetPicks, catalog, source, state, offsetMs, nudgeOffset, applyImage, connect, disconnect, authError } = useStill();
  const file = useRef<HTMLInputElement>(null);
  const close = () => setUi({ settingsOpen: false });
  return (
    <AnimatePresence>
      {ui.settingsOpen && (
        <Sheet title="Settings" onClose={close} className="sheet--settings">
          <section className="set-group">
            <h3>Preview</h3>
            <Segmented<PreviewDevice>
              label="Preview device"
              value={settings.preview}
              onChange={(preview) => update({ preview })}
              options={[['window', 'Window'], ['phone', 'Phone'], ['poster', 'Tablet portrait'], ['cinema', 'Tablet landscape']]}
            />
          </section>

          <SpotifySettings source={source} connect={connect} disconnect={disconnect} authError={authError} />

          <section className="set-group" hidden={source !== 'demo'}>
            <h3>Demo reel</h3>
            <ol className="reel-list">
              {DEMO_TRACKS.map((t) => (
                <li key={t.uri}>
                  <button type="button" className={state.track?.uri === t.uri ? 'is-current' : ''} onClick={() => void catalog.play({ uris: [t.uri] })} aria-current={state.track?.uri === t.uri ? 'true' : undefined}>
                    <span className="reel-name">{t.name}</span>
                    <span className="reel-artist">{t.artist}</span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className="btn-line" onClick={() => file.current?.click()}>
              <ImageIcon size={18} /> Use your own image for this song
            </button>
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void applyImage(f); e.target.value = ''; }} />
            <p className="set-hint">You can also drop an image anywhere on the stage. The palette is read on this device; nothing is uploaded.</p>
          </section>

          <section className="set-group">
            <h3>Scenes</h3>
            <div className="chip-grid" role="group" aria-label="Scenes in rotation">
              {REEL.map((id) => {
                const on = settings.enabled.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={on}
                    className={`chip ${on ? 'is-on' : ''}`}
                    onClick={() => {
                      const next = on ? settings.enabled.filter((x) => x !== id) : [...settings.enabled, id];
                      if (next.length) update({ enabled: next });
                    }}
                  >
                    {SCENES[id].name}
                  </button>
                );
              })}
            </div>
            <button type="button" className="btn-text" onClick={resetPicks}>Reset per-song scene picks</button>
          </section>

          <section className="set-group">
            <h3>Lyrics</h3>
            <Toggle label="Show lyrics" checked={settings.showLyrics} onChange={(showLyrics) => update({ showLyrics })} />
            <Segmented<LyricSize> label="Lyric size" value={settings.lyricSize} onChange={(lyricSize) => update({ lyricSize })} options={[['S', 'S'], ['M', 'M'], ['L', 'L'], ['XL', 'XL']]} />
            <Toggle label="High-contrast lyrics" checked={settings.highContrast} onChange={(highContrast) => update({ highContrast })} />
            <div className="offset">
              <span>
                Sync offset for this song
                <small>{offsetMs === 0 ? 'In sync' : `${offsetMs > 0 ? '+' : ''}${(offsetMs / 1000).toFixed(1)} s`}</small>
              </span>
              <button type="button" className="ctl ctl--small" aria-label="Lyrics earlier by 0.1 seconds" onClick={() => nudgeOffset(-100)}>−</button>
              <button type="button" className="ctl ctl--small" aria-label="Lyrics later by 0.1 seconds" onClick={() => nudgeOffset(100)}>+</button>
            </div>
          </section>

          <section className="set-group">
            <h3>Motion</h3>
            <Segmented<MotionSetting> label="Motion" value={settings.motion} onChange={(motion) => update({ motion })} options={[['system', 'System'], ['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']]} />
            <Segmented<'60' | '30'> label="Frame-rate cap" value={String(settings.fpsCap) as '60' | '30'} onChange={(v) => update({ fpsCap: v === '30' ? 30 : 60 })} options={[['60', '60 fps'], ['30', '30 fps']]} />
          </section>

          <section className="set-group">
            <h3>Beat</h3>
            <Segmented<BeatIntensity> label="Beat intensity" value={settings.beat} onChange={(beat) => update({ beat })} options={[['off', 'Off'], ['subtle', 'Subtle'], ['full', 'Full']]} />
            <TapSync />
            <Toggle
              label="Listen mode"
              hint="Locks the beat to kicks the microphone hears. Processed on this device, never recorded. Works when music plays from the speaker."
              checked={settings.listen}
              onChange={(listen) => update({ listen })}
            />
          </section>

          <section className="set-group">
            <h3>Display</h3>
            <Toggle label="Keep screen awake while playing" checked={settings.keepAwake} onChange={(keepAwake) => update({ keepAwake })} />
            <Toggle label="Clock in Stage mode" checked={settings.stageClock} onChange={(stageClock) => update({ stageClock })} />
            <Toggle label="Scene debug overlay" hint="Signals, scores and the winner" checked={settings.debug} onChange={(debug) => update({ debug })} />
            <Toggle label="Keyboard shortcuts" hint="Single keys: L lyrics, P scenes, S stage, D debug, 0–3 preview" checked={settings.shortcuts} onChange={(shortcuts) => update({ shortcuts })} />
          </section>

          {__STILL_DESKTOP__ && (
            <section className="set-group">
              <h3>Windows</h3>
              <Toggle
                label="Keep playing in the tray when the window closes"
                hint="Quit from the tray icon. Off: closing the window quits still."
                checked={settings.closeToTray}
                onChange={(closeToTray) => update({ closeToTray })}
              />
              <div className="set-row">
                <span>Mini player</span>
                <button type="button" className="pill pill--small" onClick={() => { close(); void setMini(true); }}>
                  Open mini player
                </button>
              </div>
              <dl className="set-hotkeys">
                {HOTKEYS.map(([keys, what]) => (
                  <div key={keys}>
                    <dt>{keys}</dt>
                    <dd>{what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <section className="set-group set-about">
            <h3>About</h3>
            <p>still 0.1 — web prototype of the Now Playing stage. Spotify supplies the music; still plays it and draws the stage.</p>
            <p>Lyrics in the full app come from LRCLIB (lrclib.net), for personal listening only. This demo uses original lyrics and generated covers.</p>
            <p>Type: Instrument Serif, Instrument Sans, JetBrains Mono, Archivo, Courier Prime, Cormorant Garamond — all SIL Open Font License.</p>
            <p className="set-keys">Keys: Space play/pause · ←/→ seek · Shift+←/→ skip · L lyrics · P scenes · S stage · D debug · 0–3 preview</p>
          </section>
        </Sheet>
      )}
    </AnimatePresence>
  );
}

/* ───────────── Stage mode ───────────── */

export function StageText() {
  const lines = useSyncedLines();
  const { index, interlude } = useActiveLine(lines);
  const { state, settings } = useStill();
  const drift = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const lastMove = useRef(0);
  // Burn-in protection: the text block wanders a few px every 60 s (FR-ST-03).
  useTick((now) => {
    if (clockRef.current) {
      const d = new Date();
      const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      if (clockRef.current.textContent !== t) clockRef.current.textContent = t;
    }
    if (now - lastMove.current < 60_000) return;
    lastMove.current = now;
    if (drift.current) drift.current.style.transform = `translate3d(${(Math.random() - 0.5) * 14}px, ${(Math.random() - 0.5) * 10}px, 0)`;
  });
  const line = lines && !interlude ? lines[index]?.text : '';
  return (
    <div ref={drift} className="stage-text">
      {settings.stageClock && <span ref={clockRef} className="stage-clock" />}
      <h1 className="stage-title">{state.track?.name}</h1>
      <p className="stage-artist">{state.track?.artist}</p>
      <div className="stage-line" aria-live="off">
        <AnimatePresence mode="wait" initial={false}>
          {line && (
            <motion.p key={index} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.5, ease: EASE_SETTLE }}>
              {line}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ───────────── Debug overlay (FR-SE-05) ───────────── */

export function DebugOverlay() {
  const { frame, settings } = useStill();
  const fps = useRef<HTMLSpanElement>(null);
  const acc = useRef({ n: 0, t: 0 });
  useTick((now, dt) => {
    acc.current.n++;
    acc.current.t += dt;
    if (acc.current.t > 0.5 && fps.current) {
      fps.current.textContent = `${Math.round(acc.current.n / acc.current.t)} fps`;
      acc.current = { n: 0, t: 0 };
    }
    void now;
  });
  if (!settings.debug || !frame) return null;
  const ranked = [...REEL].sort((a, b) => frame.choice.scores[b].score - frame.choice.scores[a].score).slice(0, 5);
  return (
    <aside className="debug" aria-label="Scene debug">
      <div className="debug-row"><b>{SCENES[frame.sceneId].name}</b> <span>{frame.choice.source}</span> <span ref={fps} /></div>
      <div className="debug-sw">
        {Object.entries(frame.palette).map(([k, c]) => (
          <span key={k} title={k} style={{ background: toHex(c) }} />
        ))}
      </div>
      <div className="debug-row">palette {frame.paletteMs.toFixed(1)} ms · {frame.code}</div>
      {ranked.map((id) => (
        <div key={id} className="debug-row">
          {SCENES[id].name.padEnd(6, ' ')} {frame.choice.scores[id].score.toFixed(3)}{' '}
          {Object.entries(frame.choice.scores[id].groups).map(([g, v]) => `${g[0]}${(v as number).toFixed(1)}`).join(' ')}
        </div>
      ))}
    </aside>
  );
}

/* ───────────── Heart burst in scene colours ───────────── */

export function heartBurst(from: HTMLElement | { x: number; y: number }, colors: string[], reduced: boolean) {
  const host = document.querySelector('.still');
  if (!host) return;
  const hr = host.getBoundingClientRect();
  const p = 'x' in from ? from : (() => { const r = from.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })();
  const n = reduced ? 1 : 12;
  for (let i = 0; i < n; i++) {
    const el = document.createElement('span');
    el.className = reduced ? 'burst burst--heart' : i === 0 ? 'burst burst--heart' : 'burst';
    el.style.left = `${p.x - hr.left}px`;
    el.style.top = `${p.y - hr.top}px`;
    el.style.background = i === 0 ? '' : colors[i % colors.length]!;
    el.style.color = colors[0]!;
    host.appendChild(el);
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const d = 40 + Math.random() * 46;
    const anim = i === 0 || reduced
      ? el.animate([{ transform: 'translate(-50%,-50%) scale(0.4)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.25)', opacity: 1, offset: 0.35 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }], { duration: reduced ? 500 : 700, easing: 'cubic-bezier(.16,1,.3,1)' })
      : el.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(0.2)`, opacity: 0 }], { duration: 620 + Math.random() * 200, easing: 'cubic-bezier(.16,1,.3,1)' });
    anim.onfinish = () => el.remove();
  }
}
