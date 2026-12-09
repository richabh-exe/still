/**
 * Keeps the Rust shell and the app in step (Windows app only):
 * now playing → Windows media flyout and tray; media keys, tray and global
 * hotkeys → the player; Stage mode ↔ true fullscreen; F11 and Ctrl+M.
 */
import { useEffect, useRef } from 'react';
import { useStill } from '../app/StillProvider';
import { go, useRoute } from '../browse/router';
import { onControl, reportNowPlaying, setCloseToTray, setFullscreen, setMini } from './bridge';

export function DesktopBridge() {
  const { state, player, clock, ui, setUi, settings } = useStill();
  const route = useRoute();
  const live = useRef({ player, clock, state, ui, route });
  live.current = { player, clock, state, ui, route };

  // Now playing → Windows media controls and the tray.
  useEffect(() => {
    const t = state.track;
    void reportNowPlaying(
      t
        ? {
            uri: t.uri,
            title: t.name,
            artist: t.artist,
            album: t.album,
            cover: t.imageUrl ?? null,
            durationMs: Math.round(t.durationMs),
            positionMs: Math.max(0, Math.round(state.positionMs)),
            playing: !state.isPaused,
          }
        : null,
    );
  }, [state]);

  // Media keys, the Windows media flyout, the tray and global hotkeys.
  useEffect(() => {
    const off = onControl(({ action, ms }) => {
      const { player: p, clock: c, state: s } = live.current;
      switch (action) {
        case 'play':
          if (s.isPaused) p.play();
          break;
        case 'pause':
          if (!s.isPaused) p.pause();
          break;
        case 'toggle':
          p.togglePlay();
          break;
        case 'next':
          p.next();
          break;
        case 'previous':
          p.previous();
          break;
        case 'seek':
          p.seek(Math.max(0, c.position() + (ms ?? 0)));
          break;
        case 'position':
          p.seek(Math.max(0, ms ?? 0));
          break;
      }
    });
    return () => void off.then((f) => f());
  }, []);

  // Stage mode is true fullscreen on Windows. From the mini player it waits
  // until the shell has restored the full window.
  useEffect(() => {
    if (!ui.mini) void setFullscreen(ui.stage);
  }, [ui.stage, ui.mini]);

  // Stage shows the song, so asking for it from Home or Search opens the song.
  useEffect(() => {
    if (ui.stage && live.current.route.name !== 'now') go({ name: 'now' });
  }, [ui.stage]);
  useEffect(() => {
    if (route.name !== 'now' && live.current.ui.stage) setUi({ stage: false });
  }, [route.name, setUi]);

  useEffect(() => {
    void setCloseToTray(settings.closeToTray);
  }, [settings.closeToTray]);

  // F11: fullscreen Stage. Ctrl+M: mini player.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const u = live.current.ui;
      if (e.key === 'F11' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        if (u.mini) void setMini(false);
        setUi({ stage: !u.stage });
      } else if (e.ctrlKey && !e.altKey && !e.shiftKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        void setMini(!u.mini);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setUi]);

  return null;
}
