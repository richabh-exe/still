/**
 * Three designed layouts (PRD §08) chosen by available width, plus Stage mode.
 * The whole canvas behind them is the scene; nothing here is boxed in cards.
 */
import { AnimatePresence, motion } from 'motion/react';
import { useRef, useState } from 'react';
import { toHex } from '../core/color';
import { useStill } from '../app/StillProvider';
import { TREATMENTS } from '../scenes/treatments';
import { LyricsHandle, Meta, Scrubber, TopBar, Transport } from '../ui/controls';
import { Close } from '../ui/icons';
import { LyricList, LyricNote, LyricsLoading, Ribbon, SceneCaption } from '../ui/lyrics';
import { heartBurst, StageText } from '../ui/overlays';

export type LayoutKind = 'phone' | 'poster' | 'cinema';

const LAYOUT_T = { duration: 0.25, ease: [0.45, 0, 0.25, 1] as const };

/* ───────────── The artwork slot: scene treatment + gestures ───────────── */

export function ArtSlot() {
  const { frame, motion: m, player, state } = useStill();
  const lastTap = useRef(0);
  const T = frame ? TREATMENTS[frame.sceneId] : null;
  const colors = frame ? [toHex(frame.chrome.accent), toHex(frame.chrome.ink), toHex(frame.palette.vibrant), toHex(frame.palette.light)] : ['#ff4d2e'];
  return (
    <motion.div
      className="slot-art"
      drag={m === 'full' ? 'x' : false}
      dragSnapToOrigin
      dragElastic={0.35}
      dragConstraints={{ left: 0, right: 0 }}
      onDragEnd={(_, info) => {
        if (info.offset.x < -70 || info.velocity.x < -500) player.next();
        else if (info.offset.x > 70 || info.velocity.x > 500) player.previous();
      }}
      onClick={(e) => {
        const now = performance.now();
        if (now - lastTap.current < 320) {
          lastTap.current = 0;
          if (!state.saved) heartBurst({ x: e.clientX, y: e.clientY }, colors, m !== 'full');
          player.toggleSaved();
        } else lastTap.current = now;
      }}
      aria-label={frame ? `Artwork for ${frame.track.name}. Double-tap to save, swipe to skip.` : undefined}
      role="img"
    >
      <AnimatePresence initial={false}>
        {frame && T && (
          <motion.div
            key={frame.gl.key}
            className="treatment"
            data-scene={frame.sceneId}
            initial={m === 'full' ? { opacity: 0, scale: 0.97, filter: 'blur(10px)' } : { opacity: 0 }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)', transition: { duration: m === 'full' ? 1.1 : 0, ease: [0.32, 0.72, 0, 1], delay: m === 'full' ? 0.15 : 0 } }}
            exit={m === 'full' ? { opacity: 0, scale: 1.03, filter: 'blur(12px)', transition: { duration: 0.9, ease: [0.45, 0, 0.25, 1] } } : { opacity: 0, transition: { duration: 0 } }}
          >
            <T frame={frame} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/* ───────────── Lyric zone on phone ───────────── */

function PhoneLyrics() {
  const { frame, lyrics, settings, setUi } = useStill();
  const open = () => setUi({ lyricsOpen: true });
  if (!settings.showLyrics || !frame) return <div className="lyric-zone" />;
  let body: React.ReactNode = null;
  switch (lyrics.kind) {
    case 'loading':
      body = <LyricsLoading />;
      break;
    case 'synced':
      body = frame.sceneId === 'bloom' ? <Ribbon onOpen={open} /> : <SceneCaption scene={frame.sceneId} onOpen={open} />;
      break;
    case 'plain':
      body = (
        <button type="button" className="ly-plain-open" onClick={open}>
          Lyrics available, not time-synced
        </button>
      );
      break;
    case 'instrumental':
      body = <LyricNote>♪ Instrumental</LyricNote>;
      break;
    default:
      body = null;
  }
  return <div className={`lyric-zone lyric-zone--${lyrics.kind}`}>{body}</div>;
}

/** Collapsed lyric areas let the artwork grow (instrumental, not found, podcast). */
function useCollapsed(): boolean {
  const { lyrics, settings } = useStill();
  return !settings.showLyrics || lyrics.kind === 'instrumental' || lyrics.kind === 'not-found' || lyrics.kind === 'podcast';
}

/* ───────────── Phone: one thumb ───────────── */

export function PhoneLayout() {
  const { setUi } = useStill();
  const collapsed = useCollapsed();
  const swipe = useRef<{ y: number; x: number } | null>(null);
  return (
    <div className={`layout layout--phone ${collapsed ? 'is-collapsed' : ''}`}>
      <TopBar />
      <div className="art-cell">
        <ArtSlot />
      </div>
      <div
        className="phone-lower"
        onPointerDown={(e) => { swipe.current = { y: e.clientY, x: e.clientX }; }}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (s && s.y - e.clientY > 70 && Math.abs(e.clientX - s.x) < 60 && !(e.target as HTMLElement).closest('.scrubber')) setUi({ lyricsOpen: true });
        }}
      >
        <motion.div layout="position" transition={LAYOUT_T}>
          <Meta onHeart={(el) => heartBurst(el, ['#ff4d2e'], false)} />
        </motion.div>
        <Scrubber />
        <PhoneLyrics />
        <Transport />
        <LyricsHandle />
      </div>
    </div>
  );
}

/* ───────────── Tablet portrait: poster ───────────── */

export function PosterLayout() {
  const collapsed = useCollapsed();
  const { lyrics } = useStill();
  return (
    <div className={`layout layout--poster ${collapsed ? 'is-collapsed' : ''}`}>
      <TopBar expandLyrics={lyrics.kind !== 'podcast'} />
      <div className="art-cell">
        <ArtSlot />
      </div>
      <motion.div layout="position" transition={LAYOUT_T} className="poster-meta">
        <Meta />
      </motion.div>
      {!collapsed ? <LyricList variant="pane" /> : <div className="pane-collapsed">{lyrics.kind === 'instrumental' && <LyricNote>♪ Instrumental</LyricNote>}</div>}
      <Scrubber />
      <Transport />
    </div>
  );
}

/* ───────────── Tablet landscape: cinema ───────────── */

export function CinemaLayout() {
  const collapsed = useCollapsed();
  const { lyrics } = useStill();
  return (
    <div className={`layout layout--cinema ${collapsed ? 'is-collapsed' : ''}`}>
      <TopBar expandLyrics={lyrics.kind !== 'podcast'} />
      <div className="cinema-stage">
        <ArtSlot />
        <motion.div layout="position" transition={LAYOUT_T} className="cinema-card">
          <Meta />
        </motion.div>
      </div>
      <div className="cinema-column">
        {!collapsed ? <LyricList variant="column" /> : lyrics.kind === 'instrumental' ? <LyricNote>♪ Instrumental</LyricNote> : null}
      </div>
      <div className="cinema-rail">
        <Transport orientation="rail" />
      </div>
      <div className="cinema-timeline">
        <Scrubber variant="timeline" />
      </div>
    </div>
  );
}

/* ───────────── Stage mode: a living album-art display ───────────── */

export function StageLayout({ portrait }: { portrait: boolean }) {
  const { setUi } = useStill();
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reveal = () => {
    setShown(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setShown(false), 4000);
  };
  return (
    <div className={`layout layout--stage ${portrait ? 'is-portrait' : ''}`} onClick={reveal}>
      <ArtSlot />
      <StageText />
      <AnimatePresence>
        {shown && (
          <motion.div className="stage-controls" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: 0.22 }} onClick={(e) => e.stopPropagation()}>
            <Transport />
            <button type="button" className="ctl ctl--icon" aria-label="Exit Stage mode" onClick={() => setUi({ stage: false })}>
              <Close size={20} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <button type="button" className="sr-only" onClick={() => setUi({ stage: false })}>
        Exit Stage mode
      </button>
    </div>
  );
}
