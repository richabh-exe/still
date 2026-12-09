import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useTick } from '../app/lyricHooks';
import { useStill } from '../app/StillProvider';
import { SCENES } from '../core/scenes';
import type { ApiDevice } from '../spotify/api';
import { BUILT_IN_CLIENT_ID, usesOwnApp } from '../spotify/auth';
import { More, PlayPause, Next, Close, Emblem } from '../ui/icons';
import { href, sectionOf, useRoute, go, type Route } from './router';
import { NarrowCtx } from './parts';
import { FolderView, Home, ItemView, Library, Search } from './screens';

const NAV: Array<{ id: 'home' | 'search' | 'library'; label: string; icon: React.ReactNode }> = [
  {
    id: 'home',
    label: 'Home',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1Z" /></svg>,
  },
  {
    id: 'search',
    label: 'Search',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>,
  },
  {
    id: 'library',
    label: 'Library',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" /><path d="M3.5 11h17" /></svg>,
  },
];

function IslandNav({ route }: { route: Route }) {
  const { setUi } = useStill();
  const active = sectionOf(route);
  return (
    <nav className="island-nav" aria-label="Main">
      <a href={href({ name: 'home' })} className="nav-brand" aria-label="still. home">
        <Emblem size={30} />
      </a>
      {NAV.map((n) => (
        <a key={n.id} href={href({ name: n.id })} className={`nav-item ${active === n.id ? 'is-active' : ''}`} aria-current={active === n.id ? 'page' : undefined}>
          {active === n.id && <motion.span layoutId="nav-active" className="nav-active" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
          <span className="nav-icon">{n.icon}</span>
          <span className="nav-label">{n.label}</span>
        </a>
      ))}
      <button type="button" className="nav-item nav-item--settings" aria-label="Settings" onClick={() => setUi({ settingsOpen: true })}>
        <span className="nav-icon"><More size={20} /></span>
      </button>
    </nav>
  );
}

function MiniPlayer() {
  const { state, frame, player } = useStill();
  const bar = useRef<HTMLSpanElement>(null);
  const { clock } = useStill();
  useTick(() => {
    const d = state.track?.durationMs;
    if (bar.current && d) bar.current.style.transform = `scaleX(${Math.min(1, clock.position() / d)})`;
  });
  if (!state.track) return null;
  return (
    <motion.div className="mini" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5, ease: [0.32, 0.72, 0, 1] }}>
      <button type="button" className="mini-open" onClick={() => go({ name: 'now' })} aria-label={`Open the stage: ${state.track.name} by ${state.track.artist}`}>
        <motion.span layoutId="art" className="mini-art" transition={{ layout: { duration: 0.6, ease: [0.32, 0.72, 0, 1] } }}>
          {frame && <img src={frame.artwork.url} alt="" draggable={false} />}
        </motion.span>
        <span className="mini-text">
          <span className="mini-name">{state.track.name}</span>
          <span className="mini-sub">
            {state.track.artist}
            {frame && <> · <span className="mini-scene">{SCENES[frame.sceneId].name}</span></>}
          </span>
        </span>
      </button>
      <button type="button" className="ctl" aria-label={state.isPaused ? 'Play' : 'Pause'} onClick={() => player.togglePlay()}>
        <PlayPause playing={!state.isPaused} size={22} />
      </button>
      <button type="button" className="ctl" aria-label="Next" onClick={() => player.next()}>
        <Next size={20} />
      </button>
      <span className="mini-progress" aria-hidden="true"><span ref={bar} /></span>
    </motion.div>
  );
}

function ConnectBanner() {
  const { source, setUi, needsReconnect, connect, authError } = useStill();
  const [hidden, setHidden] = useState(false);
  // With still's own Spotify app built in, connecting is one tap straight to Spotify.
  const oneTap = !!BUILT_IN_CLIENT_ID && !usesOwnApp();
  if (needsReconnect) {
    return (
      <div className="connect-banner connect-banner--action" role="note">
        <span>Reconnect Spotify once so still can play music by itself, without opening the Spotify app.</span>
        <button type="button" className="pill pill--small" onClick={() => void connect()}>Reconnect</button>
      </div>
    );
  }
  if (source !== 'demo') return null;
  if (authError) {
    return (
      <div className="connect-banner connect-banner--action" role="alert">
        <span>{authError}</span>
        <button type="button" className="pill pill--small" onClick={() => (oneTap ? void connect() : setUi({ settingsOpen: true }))}>Try again</button>
      </div>
    );
  }
  if (hidden) return null;
  return (
    <div className="connect-banner" role="note">
      <span>You’re seeing the demo reel. Connect Spotify to play your own music.</span>
      <button type="button" className="pill pill--small" onClick={() => (oneTap ? void connect() : setUi({ settingsOpen: true }))}>Connect</button>
      <button type="button" className="ctl ctl--icon" aria-label="Hide" onClick={() => setHidden(true)}><Close size={16} /></button>
    </div>
  );
}

export function BrowseApp({ wide }: { wide: boolean }) {
  const route = useRoute();
  const { motion: m } = useStill();
  const scroller = useRef<HTMLDivElement>(null);
  const key = href(route);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [key]);
  let screen: React.ReactNode = <Home />;
  if (route.name === 'search') screen = <Search />;
  else if (route.name === 'library') screen = <Library />;
  else if (route.name === 'folder') screen = <FolderView folder={route.folder} />;
  else if (route.name === 'item') screen = <ItemView kind={route.kind} id={route.id} />;
  return (
    <NarrowCtx.Provider value={!wide}>
    <div className={`browse ${wide ? 'browse--wide' : 'browse--narrow'}`}>
      <div className="browse-ambient" aria-hidden="true" />
      <div ref={scroller} className="browse-scroll">
        <ConnectBanner />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: m === 'full' ? 0.22 : 0 }}>
            {screen}
          </motion.div>
        </AnimatePresence>
      </div>
      <IslandNav route={route} />
      <MiniPlayer />
    </div>
    </NarrowCtx.Provider>
  );
}

/* ───────────── Devices (Spotify Connect) ───────────── */

const LOCAL_NOTE: Record<string, string> = {
  ready: 'Plays right here in still',
  loading: 'Getting ready…',
  offline: 'Reconnecting…',
  unsupported: 'This browser can’t play Spotify audio',
  'needs-reconnect': 'Reconnect Spotify in Settings to play here',
  premium: 'Needs Spotify Premium',
};

export function DevicesSheet() {
  const { ui, setUi, spotify, say, localStatus } = useStill();
  const [devices, setDevices] = useState<ApiDevice[] | null>(null);
  useEffect(() => {
    if (!ui.devicesOpen || !spotify) return;
    setDevices(null);
    void spotify.devices().then(setDevices).catch(() => setDevices([]));
  }, [ui.devicesOpen, spotify]);
  const close = () => setUi({ devicesOpen: false });
  return (
    <AnimatePresence>
      {ui.devicesOpen && (
        <motion.div className="sheet-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="sheet-scrim" onClick={close} />
          <motion.div role="dialog" aria-modal="true" aria-label="Choose where to play" className="sheet sheet--devices" initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 16, opacity: 0 }}>
            <header className="sheet-head">
              <h2>Play on</h2>
              <button type="button" className="ctl ctl--icon" aria-label="Close" onClick={close} autoFocus><Close size={20} /></button>
            </header>
            <div className="sheet-body">
              <p className="set-hint">still plays music on this device by itself. You can also send it to any other Spotify device.</p>
              <div className="reel-list">
                {spotify && (
                  <button
                    type="button"
                    className={spotify.playingHere ? 'is-current' : ''}
                    disabled={localStatus !== 'ready'}
                    onClick={() => {
                      const id = spotify.local.deviceId;
                      if (!id) return;
                      void spotify.transfer(id).then(() => say('Playing here')).catch(() => say('Could not move playback here'));
                      close();
                    }}
                  >
                    <span className="reel-name">This device</span>
                    <span className="reel-artist">{LOCAL_NOTE[localStatus ?? 'loading']}</span>
                  </button>
                )}
                {devices === null && <p className="set-hint">Looking for other devices…</p>}
                {devices?.filter((d) => d.id !== spotify?.local.deviceId).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={d.is_active ? 'is-current' : ''}
                    disabled={d.is_restricted}
                    onClick={() => {
                      void spotify?.transfer(d.id).then(() => say(`Playing on ${d.name}`)).catch(() => say('That device did not respond'));
                      close();
                    }}
                  >
                    <span className="reel-name">{d.name}</span>
                    <span className="reel-artist">{d.type}</span>
                  </button>
                ))}
              </div>
              <button type="button" className="btn-line" onClick={() => { setDevices(null); void spotify?.devices().then(setDevices); }}>Look again</button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
