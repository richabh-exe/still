import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSyncedLines, useTick } from '../app/lyricHooks';
import { useStill } from '../app/StillProvider';
import { SCENES } from '../core/scenes';
import { formatClock, spokenTime } from '../core/time';
import { damp } from '../platform/ticker';
import { back } from '../browse/router';
import { setMini } from '../desktop/bridge';
import { Back15, Chevron, Expand, Fwd15, Heart, LyricsIcon, MiniIcon, More, Next, PlayPause, Prev, Repeat, Shuffle, StageIcon } from './icons';

/* ───────────── Scrubber & timeline ───────────── */

/** Wave geometry in px: one wavelength, and the peak height at full swing. */
const WAVE_LEN = 24;
const WAVE_AMP = 3.2;
const WAVE_H = 18;

/** A sine path from one wavelength before 0 to one after `w`, sampled every 1.5 px. */
function wavePath(w: number): string {
  if (w <= 0) return '';
  const mid = WAVE_H / 2;
  const pts: string[] = [];
  for (let x = -WAVE_LEN; x <= w + WAVE_LEN; x += 1.5) {
    pts.push(`${x.toFixed(1)},${(mid - Math.sin((x / WAVE_LEN) * Math.PI * 2) * WAVE_AMP).toFixed(2)}`);
  }
  return `M${pts.join('L')}`;
}

export function Scrubber({ variant = 'line' }: { variant?: 'line' | 'timeline' }) {
  const { clock, player, state, offsetMs, motion: m } = useStill();
  const [width, setWidth] = useState(0);
  const wave = useRef<SVGPathElement>(null);
  const clip = useRef<SVGRectElement>(null);
  const rest = useRef<SVGLineElement>(null);
  const swing = useRef(0);
  const travel = useRef(0);
  const path = useMemo(() => wavePath(width), [width]);
  const clipId = `wave-clip-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const lines = useSyncedLines();
  const root = useRef<HTMLDivElement>(null);
  const elapsed = useRef<HTMLSpanElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const dragRef = useRef<number | null>(null);
  dragRef.current = drag;
  const duration = state.track?.durationMs ?? 0;
  const lastText = useRef('');
  const lastAria = useRef(0);

  useEffect(() => {
    const track = root.current?.querySelector('.scrub-track');
    if (!track) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e!.contentRect.width)));
    ro.observe(track);
    return () => ro.disconnect();
  }, []);

  useTick((now, dt) => {
    const el = root.current;
    if (!el || !duration) return;
    const pos = dragRef.current ?? clock.position(now);
    const p = Math.min(1, Math.max(0, pos / duration));
    el.style.setProperty('--progress', String(p));
    // The played part is a travelling wave that settles flat on pause.
    const target = m === 'off' ? 0 : clock.paused && dragRef.current === null ? 0 : dragRef.current !== null ? 1.25 : 1;
    swing.current = damp(swing.current, target, 6, dt);
    if (m === 'full' && !clock.paused) travel.current = (travel.current + dt * 34) % WAVE_LEN;
    const x = p * width;
    clip.current?.setAttribute('width', String(Math.max(0, x - 1)));
    wave.current?.setAttribute('transform', `translate(${(travel.current - WAVE_LEN).toFixed(2)} ${WAVE_H / 2}) scale(1 ${swing.current.toFixed(3)}) translate(0 ${-WAVE_H / 2})`);
    rest.current?.setAttribute('x1', String(Math.min(width, x + 5)));
    const t = formatClock(pos);
    if (t !== lastText.current && elapsed.current) {
      lastText.current = t;
      elapsed.current.textContent = t;
    }
    if (now - lastAria.current > 1000) {
      lastAria.current = now;
      const slider = el.querySelector('[role="slider"]');
      slider?.setAttribute('aria-valuenow', String(Math.round(pos / 1000)));
      slider?.setAttribute('aria-valuetext', `${spokenTime(pos)} of ${spokenTime(duration)}`);
    }
  });

  const ratioAt = (clientX: number) => {
    const r = root.current!.querySelector('.scrub-track')!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };

  const onKey = (e: React.KeyboardEvent) => {
    const pos = clock.position();
    const map: Record<string, number> = { ArrowLeft: -5000, ArrowRight: 5000, PageDown: -30000, PageUp: 30000 };
    if (e.key in map) player.seek(pos + map[e.key]!);
    else if (e.key === 'Home') player.seek(0);
    else if (e.key === 'End') player.seek(duration - 1000);
    else return;
    e.preventDefault();
  };

  return (
    <div ref={root} className={`scrubber scrubber--${variant} ${drag !== null ? 'is-dragging' : ''}`}>
      <div
        className="scrub-hit"
        role="slider"
        tabIndex={0}
        aria-label="Playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration / 1000)}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          setDrag(ratioAt(e.clientX) * duration);
        }}
        onPointerMove={(e) => {
          if (dragRef.current !== null) setDrag(ratioAt(e.clientX) * duration);
        }}
        onPointerUp={(e) => {
          if (dragRef.current !== null) player.seek(ratioAt(e.clientX) * duration);
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
      >
        <div className="scrub-track">
          <svg className="scrub-wave" width={width} height={WAVE_H} viewBox={`0 0 ${Math.max(1, width)} ${WAVE_H}`} aria-hidden="true">
            <defs>
              <clipPath id={clipId}>
                <rect ref={clip} x="0" y="-4" width="0" height={WAVE_H + 8} />
              </clipPath>
            </defs>
            <line ref={rest} className="scrub-rest" x1="0" x2={width} y1={WAVE_H / 2} y2={WAVE_H / 2} />
            <g clipPath={`url(#${clipId})`}>
              <path ref={wave} className="scrub-played" d={path} />
            </g>
          </svg>
          <div className="scrub-head" />
          {variant === 'timeline' &&
            lines?.map((l, i) =>
              l.text ? (
                <span
                  key={i}
                  className="tick"
                  style={{ left: `${(Math.max(0, l.timeMs - offsetMs) / Math.max(1, duration)) * 100}%` }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    player.seek(Math.max(0, l.timeMs - offsetMs));
                  }}
                  aria-hidden="true"
                />
              ) : null,
            )}
        </div>
      </div>
      <div className="scrub-times">
        <span ref={elapsed}>{formatClock(clock.position())}</span>
        <span>{formatClock(duration)}</span>
      </div>
    </div>
  );
}

/* ───────────── Transport ───────────── */

function Btn({ label, onClick, children, className = '', pressed }: { label: string; onClick: () => void; children: React.ReactNode; className?: string; pressed?: boolean }) {
  return (
    <button type="button" className={`ctl ${className}`} aria-label={label} aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}

export function Transport({ orientation = 'row' }: { orientation?: 'row' | 'rail' }) {
  const { player, state, track, clock } = useStill();
  const episode = !!track?.isEpisode;
  const playing = !state.isPaused;
  const play = (
    <Btn label={playing ? 'Pause' : 'Play'} onClick={() => player.togglePlay()} className="ctl--play">
      <PlayPause playing={playing} size={28} />
    </Btn>
  );
  if (episode) {
    return (
      <div className={`transport transport--${orientation} transport--episode`}>
        <Btn label="Previous episode" onClick={() => player.previous()} className="ctl--minor"><Prev size={20} /></Btn>
        <Btn label="Back 15 seconds" onClick={() => player.seek(clock.position() - 15000)} className="ctl--skip"><Back15 size={30} /></Btn>
        {play}
        <Btn label="Forward 15 seconds" onClick={() => player.seek(clock.position() + 15000)} className="ctl--skip"><Fwd15 size={30} /></Btn>
        <Btn label="Next episode" onClick={() => player.next()} className="ctl--minor"><Next size={20} /></Btn>
      </div>
    );
  }
  return (
    <div className={`transport transport--${orientation}`}>
      <Btn label="Shuffle" pressed={state.shuffle} onClick={() => player.setShuffle(!state.shuffle)} className="ctl--toggle">
        <Shuffle size={21} />
      </Btn>
      <Btn label="Previous" onClick={() => player.previous()}><Prev size={24} /></Btn>
      {play}
      <Btn label="Next" onClick={() => player.next()}><Next size={24} /></Btn>
      <Btn
        label={state.repeat === 'off' ? 'Repeat off' : state.repeat === 'context' ? 'Repeat all' : 'Repeat one'}
        pressed={state.repeat !== 'off'}
        onClick={() => player.cycleRepeat()}
        className="ctl--toggle"
      >
        <Repeat size={21} one={state.repeat === 'track'} />
      </Btn>
    </div>
  );
}

/* ───────────── Title, artist, heart ───────────── */

export function Meta({ onHeart }: { onHeart?: (el: HTMLElement) => void }) {
  const { state, player } = useStill();
  const title = useRef<HTMLHeadingElement>(null);
  const [marquee, setMarquee] = useState(false);
  const t = state.track;

  useLayoutEffect(() => setMarquee(false), [t?.uri]);
  useEffect(() => {
    const el = title.current;
    if (!el) return;
    // Marquee only when the title truly needs more than two lines.
    const timer = setTimeout(() => {
      const probe = el.cloneNode(true) as HTMLElement;
      Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', display: 'block', webkitLineClamp: 'unset', width: `${el.clientWidth}px` });
      el.parentElement?.appendChild(probe);
      const lineH = parseFloat(getComputedStyle(el).lineHeight) || el.clientHeight / 2;
      const lines = probe.getBoundingClientRect().height / lineH;
      probe.remove();
      if (lines > 2.4) setMarquee(true);
    }, 2000);
    return () => clearTimeout(timer);
  }, [t?.uri]);

  if (!t) return null;
  return (
    <div className="meta">
      <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        key={t.uri}
        className="meta-text"
        initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.8, ease: [0.32, 0.72, 0, 1], delay: 0.25 } }}
        exit={{ opacity: 0, y: -6, filter: 'blur(6px)', transition: { duration: 0.45, ease: [0.45, 0, 0.25, 1] } }}
      >
        <h1 ref={title} className={`meta-title ${marquee ? 'is-marquee' : ''}`}>
          {marquee ? (
            <span className="marquee">
              <span>{t.name}</span>
              <span aria-hidden="true">{t.name}</span>
            </span>
          ) : (
            t.name
          )}
        </h1>
        <p className="meta-artist">{t.artist}</p>
      </motion.div>
      </AnimatePresence>
      {!t.isEpisode && (
        <button
          type="button"
          className={`ctl ctl--heart ${state.saved ? 'is-saved' : ''}`}
          aria-label={state.saved ? 'Remove from your library' : 'Save to your library'}
          aria-pressed={state.saved}
          onClick={(e) => {
            if (!state.saved) onHeart?.(e.currentTarget);
            player.toggleSaved();
          }}
        >
          <Heart size={24} filled={state.saved} />
        </button>
      )}
    </div>
  );
}

/* ───────────── Top bar ───────────── */

export function TopBar({ expandLyrics }: { expandLyrics?: boolean }) {
  const { frame, settings, setUi, prefs, state } = useStill();
  const scene = frame ? SCENES[frame.sceneId] : null;
  const manual = state.track ? !!prefs.picks[state.track.uri] : false;
  const mode = manual ? 'Picked' : settings.mode === 'auto' ? 'Auto' : settings.mode === 'pinned' ? 'Pinned' : settings.mode === 'sequence' ? 'Sequence' : 'Shuffle';
  return (
    <header className="topbar">
      <button type="button" className="ctl ctl--icon topbar-back" aria-label="Back to library" onClick={() => back({ name: 'home' })}>
        <Chevron size={22} />
      </button>
      <button type="button" className="scene-chip" onClick={() => setUi({ pickerOpen: true })} aria-haspopup="dialog" aria-label={`Scene: ${scene?.name ?? 'loading'}, ${mode}. Change scene`}>
        <span className="chip-dot" aria-hidden="true" />
        <span className="chip-name">{scene?.name ?? '…'}</span>
        <span className="chip-mode">{mode}</span>
        <Chevron size={16} />
      </button>
      <div className="topbar-actions">
        {expandLyrics && (
          <button type="button" className="ctl ctl--icon" aria-label="Expand lyrics" onClick={() => setUi({ lyricsOpen: true })}>
            <Expand size={20} />
          </button>
        )}
        {__STILL_DESKTOP__ && (
          <button type="button" className="ctl ctl--icon" aria-label="Mini player" title="Mini player (Ctrl+M)" onClick={() => void setMini(true)}>
            <MiniIcon size={20} />
          </button>
        )}
        <button type="button" className="ctl ctl--icon" aria-label="Stage mode" title={__STILL_DESKTOP__ ? 'Stage mode, fullscreen (F11)' : undefined} onClick={() => setUi({ stage: true })}>
          <StageIcon size={20} />
        </button>
        <button type="button" className="ctl ctl--icon" aria-label="Settings" aria-haspopup="dialog" onClick={() => setUi({ settingsOpen: true })}>
          <More size={20} />
        </button>
      </div>
    </header>
  );
}

export function LyricsHandle() {
  const { setUi, lyrics } = useStill();
  if (lyrics.kind === 'podcast') return <div className="lyrics-handle" />;
  return (
    <button type="button" className="lyrics-handle" onClick={() => setUi({ lyricsOpen: true })}>
      <LyricsIcon size={16} />
      <span>Lyrics</span>
    </button>
  );
}
