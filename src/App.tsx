import { LayoutGroup, MotionConfig } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cssVars } from './app/frame';
import { LYRIC_SCALE, type PreviewDevice } from './app/settings';
import { StillProvider, useStill } from './app/StillProvider';
import { CinemaLayout, PhoneLayout, PosterLayout, StageLayout, type LayoutKind } from './layouts/layouts';
import { useElementSize, useWakeLock } from './platform/hooks';
import { grainTile } from './render/covers';
import { StageCanvas } from './render/StageCanvas';
import { DebugOverlay, LyricsView, ScenePicker, SettingsSheet } from './ui/overlays';
import { BrowseApp, DevicesSheet } from './browse/BrowseApp';
import { useRoute } from './browse/router';
import { DesktopBridge } from './desktop/DesktopBridge';
import { MiniPlayer } from './desktop/MiniPlayer';

/** Reference sizes from the PRD, in dp (= CSS px here). */
const DEVICES: Record<Exclude<PreviewDevice, 'window'>, { w: number; h: number; label: string }> = {
  phone: { w: 412, h: 915, label: 'Phone · 412 × 915 · compact' },
  poster: { w: 800, h: 1280, label: 'Tablet portrait · 800 × 1280 · medium' },
  cinema: { w: 1280, h: 800, label: 'Tablet landscape · 1280 × 800 · expanded' },
};

/**
 * Window size class by width (compact / medium / expanded), with very tall
 * windows kept as posters. A phone on its side (short and wide) gets the
 * side-by-side cinema layout in its compact form, never the tall poster.
 */
export function layoutFor(w: number, h: number): LayoutKind {
  if (h < 540 && w > h * 1.2) return 'cinema';
  if (w < 600) return 'phone';
  if (w < 840 || h > w * 1.1) return 'poster';
  return 'cinema';
}

function Still() {
  const api = useStill();
  const { frame, settings, ui, setUi, player, motion, state, applyImage, toast, clock } = api;
  const [root, size] = useElementSize<HTMLDivElement>();
  const layout = layoutFor(size.width || 1, size.height || 1);
  const route = useRoute();
  const mini = __STILL_DESKTOP__ && ui.mini;
  const browsing = route.name !== 'now' && !mini;
  const miniRef = useRef(mini);
  miniRef.current = mini;
  const [dropping, setDropping] = useState(false);
  useWakeLock(settings.keepAwake && !state.isPaused);

  const grain = useMemo(() => grainTile(7), []);

  // Wayfinding when the tab is in the background.
  useEffect(() => {
    document.title = state.track ? `${state.track.name} · ${state.track.artist} — still.` : 'still.';
  }, [state.track]);

  // Keyboard: every gesture has a key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      // The mini player only takes the transport keys.
      if (mini && e.key !== ' ' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [role="dialog"]') && e.key !== 'Escape') return;
      const onControl = !!t.closest('button, [role="slider"]');
      // Letter and number shortcuts can be switched off in Settings (WCAG 2.1.4).
      if (!settings.shortcuts && /^[a-z0-9]$/i.test(e.key)) return;
      switch (e.key) {
        case ' ':
          if (onControl) return;
          player.togglePlay();
          break;
        case 'ArrowRight':
          if (onControl) return;
          if (e.shiftKey) player.next();
          else player.seek(clock.position() + 5000);
          break;
        case 'ArrowLeft':
          if (onControl) return;
          if (e.shiftKey) player.previous();
          else player.seek(clock.position() - 5000);
          break;
        case 'l': case 'L': if (!browsing) setUi({ lyricsOpen: !ui.lyricsOpen }); break;
        case 'p': case 'P': if (!browsing) setUi({ pickerOpen: true }); break;
        case 's': case 'S': setUi({ stage: !ui.stage }); break;
        case 'd': case 'D': api.update({ debug: !settings.debug }); break;
        case '0': api.update({ preview: 'window' }); break;
        case '1': api.update({ preview: 'phone' }); break;
        case '2': api.update({ preview: 'poster' }); break;
        case '3': api.update({ preview: 'cinema' }); break;
        case 'Escape': if (ui.stage) setUi({ stage: false }); break;
        default: return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [api, player, clock, setUi, ui.lyricsOpen, ui.stage, settings.debug, settings.shortcuts, browsing, mini]);

  // Pinch out → Stage mode, pinch in → exit (trackpad pinch arrives as ctrl+wheel).
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (miniRef.current) return;
      if (e.deltaY < -4) setUi({ stage: true });
      else if (e.deltaY > 4) setUi({ stage: false });
    };
    const pts = new Map<number, { x: number; y: number }>();
    let startDist = 0;
    const dist = () => {
      const [a, b] = [...pts.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || miniRef.current) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) startDist = dist();
    };
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && startDist) {
        const d = dist() - startDist;
        if (d > 80) { setUi({ stage: true }); startDist = 0; }
        if (d < -80) { setUi({ stage: false }); startDist = 0; }
      }
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); if (pts.size < 2) startDist = 0; };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, [root, setUi]);

  // Long-press on the bare canvas opens the scene picker.
  const press = useRef<{ t: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement;
    if (browsing || mini || t.closest('button, [role="slider"], .slot-art, .lyric-list, .sheet, .lyrics-view')) return;
    press.current = { t: setTimeout(() => setUi({ pickerOpen: true }), 550), x: e.clientX, y: e.clientY };
  };
  const cancelPress = (e?: React.PointerEvent) => {
    if (!press.current) return;
    if (e && e.type === 'pointermove' && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) < 10) return;
    clearTimeout(press.current.t);
    press.current = null;
  };

  const vars = frame ? (cssVars(frame.chrome) as React.CSSProperties) : undefined;
  const style = { ...vars, '--grain': `url(${grain})`, '--lyric-scale': LYRIC_SCALE[settings.lyricSize] } as React.CSSProperties;

  return (
    <MotionConfig reducedMotion={motion === 'full' ? 'never' : 'always'}>
      <div
        ref={root}
        className="still"
        data-scene={frame?.sceneId ?? 'still'}
        data-view={browsing ? 'browse' : 'stage'}
        data-layout={mini ? 'mini' : layout}
        data-motion={motion}
        data-playing={!state.isPaused}
        data-dark={frame?.chrome.dark ?? true}
        data-contrast={settings.highContrast ? 'high' : undefined}
        style={style}
        onPointerDown={onPointerDown}
        onPointerUp={() => cancelPress()}
        onPointerMove={cancelPress}
        onPointerCancel={() => cancelPress()}
        onDragOver={(e) => {
          if ([...e.dataTransfer.items].some((i) => i.kind === 'file')) {
            e.preventDefault();
            setDropping(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDropping(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDropping(false);
          const f = e.dataTransfer.files[0];
          if (f) void applyImage(f);
        }}
      >
        <StageCanvas root={root} active={!browsing} />
        {!browsing && <div className="scene-grain" aria-hidden="true" />}
        {__STILL_DESKTOP__ && <DesktopBridge />}
        {mini ? (
          <div className="layout-host" role="main" aria-label="Mini player">
            <MiniPlayer />
          </div>
        ) : (
        <LayoutGroup>
          {browsing ? (
            <div className="layout-host" inert={ui.settingsOpen || ui.devicesOpen}>
              <BrowseApp wide={size.width >= 840} />
            </div>
          ) : (
          <div className="layout-host" role="main" aria-label="Now playing" inert={ui.lyricsOpen || ui.pickerOpen || ui.settingsOpen || ui.devicesOpen}>
          {ui.stage ? (
            <StageLayout portrait={layout !== 'cinema'} />
          ) : layout === 'phone' ? (
            <PhoneLayout />
          ) : layout === 'poster' ? (
            <PosterLayout />
          ) : (
            <CinemaLayout />
          )}
          </div>
          )}
        </LayoutGroup>
        )}
        {!browsing && !mini && <LyricsView tablet={layout !== 'phone'} />}
        {!browsing && !mini && <ScenePicker />}
        {!mini && <SettingsSheet />}
        {!mini && <DevicesSheet />}
        {!browsing && !mini && <DebugOverlay />}
        <div className="toast" role="status" aria-live="polite">
          {toast && <span key={toast}>{toast}</span>}
        </div>
        {dropping && <div className="dropzone">Drop to use this image for the song</div>}
      </div>
    </MotionConfig>
  );
}

function Shell() {
  const { settings, update } = useStill();
  const [vw, setVw] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setVw({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  if (settings.preview === 'window') return <Still />;
  const d = DEVICES[settings.preview];
  const scale = Math.min(1, (vw.w - 48) / d.w, (vw.h - 120) / d.h);
  return (
    <div className="preview">
      <div className="preview-device" style={{ width: d.w * scale, height: d.h * scale }}>
        <div className={`device device--${settings.preview}`} style={{ width: d.w, height: d.h, transform: `scale(${scale})` }}>
          <Still />
        </div>
      </div>
      <div className="preview-bar">
        <span>{d.label}</span>
        {(['phone', 'poster', 'cinema', 'window'] as const).map((p) => (
          <button key={p} type="button" className={settings.preview === p ? 'is-on' : ''} aria-pressed={settings.preview === p} onClick={() => update({ preview: p })}>
            {p === 'window' ? 'Fill window' : p === 'phone' ? 'Phone' : p === 'poster' ? 'Poster' : 'Cinema'}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <StillProvider>
      <Shell />
    </StillProvider>
  );
}
