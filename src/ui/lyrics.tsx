/**
 * Lyrics, four ways (PRD §07): Ribbon (phone), Pane / Column (tablet),
 * full-screen Lyrics view, and each scene's own caption style.
 */
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useActiveLine, useSyncedLines, useTick } from '../app/lyricHooks';
import { useStill } from '../app/StillProvider';
import { anchorLine, interludeAt, lineProgress } from '../core/lyrics';
import type { LyricLine, SceneId } from '../core/types';
import { stageLive } from '../render/StageCanvas';

/* ───────────── States ───────────── */

export function LyricsLoading() {
  return (
    <div className="ly-loading" role="status" aria-label="Loading lyrics">
      <span />
      <span />
      <span />
    </div>
  );
}

export function LyricNote({ children }: { children: ReactNode }) {
  return <p className="ly-note">{children}</p>;
}

/** Three breathing dots and a ring that completes when the next line arrives. */
export function Interlude({ lines }: { lines: readonly LyricLine[] }) {
  const { clock, offsetMs } = useStill();
  const ring = useRef<SVGCircleElement>(null);
  useTick(() => {
    const il = interludeAt(lines, clock.lyricPosition(offsetMs));
    if (ring.current) ring.current.style.strokeDashoffset = String(100 - (il?.progress ?? 0) * 100);
  });
  return (
    <span className="interlude" role="img" aria-label="Instrumental break">
      <svg viewBox="0 0 36 36" className="interlude-ring" aria-hidden="true">
        <circle cx="18" cy="18" r="15.9" pathLength={100} className="ring-track" />
        <circle ref={ring} cx="18" cy="18" r="15.9" pathLength={100} className="ring-fill" />
      </svg>
      <span className="dot" />
      <span className="dot" />
      <span className="dot" />
    </span>
  );
}

/* ───────────── Ribbon: current + next, two lines max ───────────── */

export function Ribbon({ onOpen }: { onOpen: () => void }) {
  const lines = useSyncedLines();
  const { index, interlude } = useActiveLine(lines);
  if (!lines) return null;
  if (interlude) {
    const upcoming = lines.slice(index + 1).find((l) => l.text)?.text ?? '';
    return (
      <button type="button" className="ribbon ribbon--interlude" onClick={onOpen} aria-label="Open lyrics">
        {!interlude.handToScene && <Interlude lines={lines} />}
        {upcoming && <span className="ribbon-next">{upcoming}</span>}
      </button>
    );
  }
  const cur = lines[index]?.text ?? '';
  const next = lines.slice(index + 1).find((l) => l.text)?.text ?? '';
  return (
    <button type="button" className="ribbon" onClick={onOpen} aria-label="Open lyrics">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={`c${index}`} className="ribbon-cur" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
          {cur}
        </motion.span>
        <motion.span key={`n${index}`} className="ribbon-next" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
          {next}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

/* ───────────── Scene captions (phone): replace the Ribbon ───────────── */

function TypeOn({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const start = useRef(performance.now());
  const { motion: m } = useStill();
  useEffect(() => {
    start.current = performance.now();
  }, [text]);
  useTick((now) => {
    if (!ref.current) return;
    const n = m === 'full' ? Math.min(text.length, Math.floor(((now - start.current) / 1000) * 32)) : text.length;
    if (ref.current.dataset.n !== String(n)) {
      ref.current.dataset.n = String(n);
      ref.current.textContent = text.slice(0, n);
    }
  });
  return (
    <>
      <span className="sr-only">{text}</span>
      <span ref={ref} aria-hidden="true" />
      <span className="caret" aria-hidden="true" />
    </>
  );
}

/** Pulse: the new line waits for the next beat, then snaps in. */
function useBeatQuantised<T>(value: T, enabled: boolean): T {
  const [shown, setShown] = useState(value);
  const pending = useRef<{ v: T; beat: number } | null>(null);
  useEffect(() => {
    if (!enabled) setShown(value);
    else pending.current = { v: value, beat: Math.floor(stageLive.beat) + 1 };
  }, [value, enabled]);
  useTick(() => {
    const p = pending.current;
    if (p && stageLive.beat >= p.beat - 0.02) {
      pending.current = null;
      setShown(p.v);
    }
  });
  return shown;
}

/** Cipher: the bar lands word by word across the line, like a stamp. */
function StampLine({ lines, index }: { lines: readonly LyricLine[]; index: number }) {
  const { clock, offsetMs, motion: m } = useStill();
  const line = lines[index]!;
  const words = line.text.split(/\s+/).filter(Boolean);
  const next = lines.slice(index + 1).find((l) => l.text);
  const span = Math.min((next ? next.timeMs : line.timeMs + 3000) - line.timeMs, 4200) * 0.72;
  const [shown, setShown] = useState(m === 'full' ? 1 : words.length);
  const cur = useRef(shown);
  useTick(() => {
    if (m !== 'full') return;
    const elapsed = clock.lyricPosition(offsetMs) - line.timeMs;
    const k = Math.min(words.length, Math.max(1, Math.floor(elapsed / Math.max(1, span / words.length)) + 1));
    if (k !== cur.current) {
      cur.current = k;
      setShown(k);
    }
  });
  return (
    <span className="stamp-line">
      <span className="sr-only">{line.text}</span>
      {words.map((w, i) => (
        <span key={i} aria-hidden="true" className={`stamp-word ${i < shown ? 'is-in' : ''}`} style={{ '--r': `${((i * 37) % 7) - 3}deg` } as React.CSSProperties}>
          {w}
        </span>
      ))}
    </span>
  );
}

export function SceneCaption({ scene, onOpen }: { scene: SceneId; onOpen: () => void }) {
  const lines = useSyncedLines();
  const { index, interlude } = useActiveLine(lines);
  const { motion: m } = useStill();
  const cur = lines && !interlude ? lines[index]?.text ?? '' : '';
  const snapped = useBeatQuantised(cur, scene === 'pulse' && m === 'full');
  if (!lines) return null;
  if (interlude && !interlude.handToScene) {
    return (
      <div className={`caption caption--${scene} caption--interlude`}>
        <Interlude lines={lines} />
      </div>
    );
  }
  if (scene === 'cipher') {
    return (
      <button type="button" className="caption caption--cipher" onClick={onOpen} aria-label="Open lyrics">
        {cur && <StampLine key={index} lines={lines} index={index} />}
      </button>
    );
  }
  if (scene === 'monsoon') {
    return (
      <button type="button" className="caption caption--monsoon" onClick={onOpen} aria-label="Open lyrics">
        <AnimatePresence mode="popLayout" initial={false}>
          {cur && (
            <motion.span
              key={index}
              className="caption-line"
              initial={{ opacity: 0, filter: 'blur(9px)', y: -4 }}
              animate={{ opacity: 1, filter: 'blur(0px)', y: 0, transition: { duration: 1.2, ease: [0.32, 0.72, 0, 1] } }}
              exit={{ opacity: 0, filter: 'blur(6px)', y: 16, transition: { duration: 1.1, ease: [0.5, 0, 0.75, 0] } }}
            >
              {cur}
            </motion.span>
          )}
        </AnimatePresence>
      </button>
    );
  }
  if (scene === 'paper') {
    // The headline is in the artwork slot; the caption becomes the dek: what comes next.
    const next = lines.slice(index + 1).find((l) => l.text)?.text;
    return (
      <button type="button" className="caption caption--paper" onClick={onOpen} aria-label="Open lyrics">
        {next && <span className="dek">{next}</span>}
      </button>
    );
  }
  const text = scene === 'pulse' ? snapped : cur;
  return (
    <button type="button" className={`caption caption--${scene}`} onClick={onOpen} aria-label="Open lyrics">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={text + index}
          className="caption-line"
          initial={scene === 'pulse' ? { scale: 1.14, opacity: 0 } : scene === 'tide' || scene === 'neon' ? { opacity: 0, y: 6, filter: 'blur(4px)' } : { opacity: 0 }}
          animate={{ scale: 1, opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={scene === 'tide' || scene === 'neon' ? { opacity: 0, y: -4, filter: 'blur(4px)' } : { opacity: 0 }}
          transition={scene === 'pulse' ? { duration: 0.14, ease: [0.16, 1, 0.3, 1] } : { duration: scene === 'tide' ? 0.7 : scene === 'neon' ? 0.45 : 0.32, ease: [0.32, 0.72, 0, 1] }}
        >
          {scene === 'vinyl' ? <TypeOn text={text} /> : text}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

/* ───────────── Pane / Column / Lyrics view list ───────────── */

const RESUME_MS = 5000;

export function LyricList({ variant, onSeek }: { variant: 'pane' | 'column' | 'view'; onSeek?: (ms: number) => void }) {
  const { lyrics, player, clock, offsetMs, motion: m } = useStill();
  const lines = lyrics.kind === 'synced' ? lyrics.lines : null;
  const { index, interlude } = useActiveLine(lines);
  const box = useRef<HTMLDivElement>(null);
  const activeEl = useRef<HTMLButtonElement | null>(null);
  const [follow, setFollow] = useState(true);
  const fingerDown = useRef(false);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleResume = useCallback(() => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => {
      if (!fingerDown.current) setFollow(true);
    }, RESUME_MS);
  }, []);
  useEffect(() => () => { if (resumeTimer.current) clearTimeout(resumeTimer.current); }, []);

  const userScrolled = useCallback(() => {
    setFollow(false);
    scheduleResume();
  }, [scheduleResume]);

  // Auto-follow: keep the line being sung at the 40 % mark. In an instrumental
  // gap (or on an empty timed line) there is no active line: hold on the next
  // line to be sung, so it can be read ahead. Never fall back to the top.
  const anchor = lines ? anchorLine(lines, index, !!interlude) : -1;
  useEffect(() => {
    const el = box.current;
    if (!el || !follow || anchor < 0) return;
    const a = el.querySelector<HTMLElement>(`[data-line="${anchor}"]`);
    if (!a) return;
    const target = a.offsetTop + a.offsetHeight / 2 - el.clientHeight * 0.4;
    el.scrollTo({ top: Math.max(0, target), behavior: m === 'full' ? 'smooth' : 'auto' });
  }, [anchor, follow, m, lyrics]);

  // Left-to-right progress fill on the active line (Lyrics view).
  useTick(() => {
    if (variant !== 'view' || !lines || !activeEl.current) return;
    const p = lineProgress(lines, index, clock.lyricPosition(offsetMs));
    activeEl.current.style.setProperty('--p', `${(p * 100).toFixed(1)}%`);
  });

  if (lyrics.kind === 'loading') return <div className={`lyric-list lyric-list--${variant}`}><LyricsLoading /></div>;
  if (lyrics.kind === 'instrumental') return <div className={`lyric-list lyric-list--${variant} is-empty`}><LyricNote>♪ Instrumental</LyricNote></div>;
  if (lyrics.kind === 'not-found') return <div className={`lyric-list lyric-list--${variant} is-empty`}><LyricNote>No lyrics found for this song.</LyricNote></div>;
  if (lyrics.kind === 'podcast') return null;

  if (lyrics.kind === 'plain') {
    return (
      <div className={`lyric-list lyric-list--${variant} is-plain`} tabIndex={0} aria-label="Lyrics, not time-synced">
        <p className="ly-badge">Not time-synced</p>
        {lyrics.text.map((t, i) => (t ? <p key={i} className="ly-line">{t}</p> : <p key={i} className="ly-gap" aria-hidden="true" />))}
      </div>
    );
  }

  const seek = (ms: number) => {
    player.seek(Math.max(0, ms - offsetMs));
    onSeek?.(ms);
    setFollow(true);
  };

  return (
    <div className={`lyric-list lyric-list--${variant}`}>
      <div
        ref={box}
        className="lyric-scroll"
        role="list"
        aria-label="Lyrics"
        onWheel={userScrolled}
        onTouchMove={userScrolled}
        onPointerDown={() => { fingerDown.current = true; }}
        onPointerUp={() => { fingerDown.current = false; if (!follow) scheduleResume(); }}
        onKeyDown={(e) => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) userScrolled(); }}
      >
        {lines!.map((l, i) => {
          if (!l.text) {
            return i === index && interlude && !interlude.handToScene ? (
              <div key={i} className="ly-interlude" role="listitem"><Interlude lines={lines!} /></div>
            ) : null;
          }
          const state = i < index ? 'past' : i === index && !interlude ? 'active' : i === anchor ? 'upcoming' : 'next';
          return (
            <div key={i} role="listitem" className="ly-row" data-line={i}>
              <button
                ref={state === 'active' ? activeEl : undefined}
                type="button"
                className="ly-line"
                data-state={state}
                aria-current={state === 'active' ? 'true' : undefined}
                onClick={() => seek(l.timeMs)}
              >
                {variant === 'view' && state === 'active' ? <span className="ly-fill" data-text={l.text}>{l.text}</span> : l.text}
              </button>
              {i === index && interlude && !interlude.handToScene && lines![i + 1]?.text !== '' && (
                <div className="ly-interlude"><Interlude lines={lines!} /></div>
              )}
            </div>
          );
        })}
      </div>
      <AnimatePresence>
        {!follow && (
          <motion.button
            type="button"
            className="back-to-now"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.22 }}
            onClick={() => setFollow(true)}
          >
            <span className="dots" aria-hidden="true"><i /><i /><i /></span> Back to now
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
