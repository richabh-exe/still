/**
 * Layer 2 of every scene — the artwork treatment — plus the scene-owned
 * typography that lives inside the artwork slot (Paper's headline, Still's
 * letterbox codes). Each treatment fills its slot and sizes itself with
 * container units, so the same component renders the full stage and a
 * scene-picker thumbnail (`mini`).
 *
 * The element carrying layoutId="art" is the one thing that travels between
 * frames: it morphs from a film still to a record label to a corner plate.
 */
import { AnimatePresence, motion } from 'motion/react';
import { Fragment, useMemo, useRef } from 'react';
import type { Frame } from '../app/frame';
import { useActiveLine, useSyncedLines, useTick } from '../app/lyricHooks';
import { useStill } from '../app/StillProvider';
import { damp } from '../platform/ticker';
import { createRng, subSeed } from '../core/seed';
import { timecode } from '../core/time';
import { stageLive } from '../render/StageCanvas';

export interface TreatmentProps {
  frame: Frame;
  mini?: boolean;
}

const ART_ID = 'art';

/** The travelling artwork element. */
function Art({ frame, mini, className, imgStyle, children, radius }: TreatmentProps & { className: string; imgStyle?: React.CSSProperties; children?: React.ReactNode; radius?: string }) {
  return (
    <motion.div
      layoutId={mini ? undefined : ART_ID}
      className={`art ${className}`}
      data-art-anchor={mini ? undefined : ''}
      style={radius ? { borderRadius: radius } : undefined}
      transition={{ layout: { duration: 1.05, ease: [0.32, 0.72, 0, 1] } }}
    >
      <img src={frame.artwork.url} alt="" draggable={false} style={imgStyle} />
      {children}
    </motion.div>
  );
}

/* ───────────── Still: a film still between letterbox bars ───────────── */

function Timecode({ mini }: { mini?: boolean }) {
  const { clock } = useStill();
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef('');
  useTick(() => {
    if (mini || !ref.current) return;
    const tc = timecode(clock.position());
    if (tc !== last.current) {
      last.current = tc;
      ref.current.textContent = tc;
    }
  });
  return (
    <span ref={ref} className="tc">
      {timecode(mini ? 0 : clock.position())}
    </span>
  );
}

export function StillTreatment({ frame, mini }: TreatmentProps) {
  const focus = useMemo(() => 30 + createRng(subSeed(frame.seed, 'crop'))() * 40, [frame.seed]);
  return (
    <div className="t-still">
      <div className="still-bar still-bar--top" aria-hidden="true" />
      <Art frame={frame} mini={mini} className="still-image" radius="0px" imgStyle={{ objectPosition: `50% ${focus}%` }} />
      <div className="still-bar still-bar--bottom" aria-hidden="true">
        <Timecode mini={mini} />
        <span className="fc">{frame.code}</span>
      </div>
    </div>
  );
}

/* ───────────── Bloom: a floating cover with a deep tinted shadow ───────────── */

export function BloomTreatment({ frame, mini }: TreatmentProps) {
  const ref = useRef<HTMLDivElement>(null);
  useTick(() => {
    if (mini || !ref.current) return;
    const t = stageLive.time;
    const y = Math.sin((t * Math.PI * 2) / 8) * 0.9;
    const r = Math.sin((t * Math.PI * 2) / 11) * 0.4;
    ref.current.style.transform = `translate3d(0, ${y}cqmin, 0) rotate(${r}deg)`;
  });
  return (
    <div className="t-bloom">
      <div ref={ref} className="bloom-float">
        <Art frame={frame} mini={mini} className="bloom-art" radius="3.2cqmin" />
      </div>
    </div>
  );
}

/* ───────────── Grain: a monochrome print with gate weave ───────────── */

export function GrainTreatment({ frame, mini }: TreatmentProps) {
  const ref = useRef<HTMLDivElement>(null);
  const tilt = useMemo(() => (createRng(subSeed(frame.seed, 'tilt'))() - 0.5) * 2.4, [frame.seed]);
  const lastStep = useRef(-1);
  useTick(() => {
    if (mini || !ref.current) return;
    // 24 fps gate weave, only while the film runs.
    const step = Math.floor(stageLive.time * 24);
    if (step === lastStep.current) return;
    lastStep.current = step;
    const r = createRng(step * 7919);
    const amt = stageLive.rate;
    ref.current.style.transform = `translate3d(${(r() - 0.5) * 0.35 * amt}cqmin, ${(r() - 0.5) * 0.5 * amt}cqmin, 0) rotate(${tilt + (r() - 0.5) * 0.08 * amt}deg)`;
  });
  return (
    <div className="t-grain">
      <div ref={ref} className="grain-print" style={{ transform: `rotate(${tilt}deg)` }}>
        <Art frame={frame} mini={mini} className="grain-image" radius="0px" />
        <span className="grain-mark" aria-hidden="true">
          {frame.code.replace('FR·', 'no. ')}
        </span>
      </div>
    </div>
  );
}

/* ───────────── Pulse: a hard-edged plate that kicks on the beat ───────────── */

export function PulseTreatment({ frame, mini }: TreatmentProps) {
  const ref = useRef<HTMLDivElement>(null);
  useTick(() => {
    if (mini || !ref.current) return;
    const phase = stageLive.beat - Math.floor(stageLive.beat);
    const kick = Math.exp(-phase * 7) * stageLive.rate * stageLive.beatGain;
    ref.current.style.transform = `scale(${1 + 0.028 * kick})`;
  });
  return (
    <div className="t-pulse">
      <div ref={ref} className="pulse-kick">
        <div className="pulse-offset" aria-hidden="true" />
        <Art frame={frame} mini={mini} className="pulse-art" radius="0px" />
      </div>
    </div>
  );
}

/* ───────────── Velvet (id "neon"): the cover under a spotlight, on a glossy floor ───────────── */

export function NeonTreatment({ frame, mini }: TreatmentProps) {
  return (
    <div className="t-velvet">
      <Art frame={frame} mini={mini} className="velvet-art" radius="1.2cqmin">
        <span className="velvet-sheen" aria-hidden="true" />
      </Art>
      <div className="velvet-reflection" aria-hidden="true">
        <img src={frame.artwork.url} alt="" draggable={false} />
      </div>
    </div>
  );
}

/* ───────────── Paper: the current line is the headline ───────────── */

function splitHeadline(text: string, salt: number): Array<{ w: string; em: boolean }> {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 3) return words.map((w) => ({ w, em: false }));
  // An editorial accent: a short run of words set in italic, placed by the seed.
  const len = words.length > 5 ? 2 : 1;
  const start = 1 + (salt % Math.max(1, words.length - len - 1));
  return words.map((w, i) => ({ w, em: i >= start && i < start + len }));
}

export function PaperTreatment({ frame, mini }: TreatmentProps) {
  const lines = useSyncedLines();
  const { index, interlude } = useActiveLine(mini ? null : lines);
  const current = lines?.[index]?.text;
  const text = !mini && current && !interlude ? current : frame.track.name;
  const key = !mini && current && !interlude ? `l${index}` : 'title';
  const words = splitHeadline(text, (frame.seed >>> 3) + Math.max(0, index));
  const size = text.length > 30 ? 'is-long' : text.length > 18 ? 'is-mid' : 'is-short';
  return (
    <div className="t-paper">
      <p className="paper-folio">
        <span>{frame.track.album}</span>
        <span>{frame.track.trackNumber ? `track ${frame.track.trackNumber}` : frame.track.releaseYear ?? ''}</span>
      </p>
      <div className="paper-head">
        <AnimatePresence mode="wait" initial={false}>
          <motion.h2 key={key} className={`paper-headline ${size}`} aria-hidden="true" initial="in" animate="shown" exit="out">
            {words.map((w, i) => (
              <Fragment key={i}>
                <span className="word-mask">
                  <motion.span
                    className={w.em ? 'word em' : 'word'}
                    variants={{
                      in: { y: '108%' },
                      shown: { y: '0%', transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1], delay: i * 0.035 } },
                      out: { y: '-108%', transition: { duration: 0.22, ease: [0.5, 0, 0.75, 0], delay: i * 0.012 } },
                    }}
                  >
                    {w.w}
                  </motion.span>
                </span>{' '}
              </Fragment>
            ))}
          </motion.h2>
        </AnimatePresence>
      </div>
      <Art frame={frame} mini={mini} className="paper-plate" radius="0px" />
    </div>
  );
}

/* ───────────── Vinyl: 33⅓ rpm, tonearm tracks the side ───────────── */

const RPM = 100 / 3;

export function VinylTreatment({ frame, mini }: TreatmentProps) {
  const { clock, motion: m } = useStill();
  const disc = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const arm = useRef<HTMLDivElement>(null);
  const spin = useRef({ angle: createRng(frame.seed)() * 360, speed: 0, lift: 1 });
  useTick((_, dt) => {
    if (mini) return;
    const s = spin.current;
    const playing = !clock.paused;
    // A real platter takes about a second to stop; the arm lifts first.
    s.speed = m === 'full' ? damp(s.speed, playing ? 1 : 0, 3.3, dt) : 0;
    s.lift = m === 'full' ? damp(s.lift, playing ? 0 : 1, 6, dt) : playing ? 0 : 1;
    s.angle = (s.angle + dt * s.speed * RPM * 6) % 360;
    const rot = `rotate(${s.angle}deg)`;
    if (disc.current) disc.current.style.transform = rot;
    if (label.current) label.current.style.transform = rot;
    const progress = clock.durationMs ? clock.position() / clock.durationMs : 0;
    const angle = 2 + progress * 13 - s.lift * 11;
    if (arm.current) {
      arm.current.style.transform = `rotate(${angle}deg) scale(${1 + s.lift * 0.025})`;
      arm.current.style.setProperty('--lift', s.lift.toFixed(3));
    }
  });
  return (
    <div className="t-vinyl">
      <div className="vinyl-deck">
        <div ref={disc} className="vinyl-disc" aria-hidden="true" />
        <div className="vinyl-sheen" aria-hidden="true" />
        <Art frame={frame} mini={mini} className="vinyl-label" radius="50%">
          <div ref={label} className="vinyl-label-spin" style={{ backgroundImage: `url(${frame.artwork.url})` }} />
        </Art>
        <div className="vinyl-spindle" aria-hidden="true" />
        <div ref={arm} className="vinyl-arm" aria-hidden="true" style={mini ? { transform: 'rotate(8deg)' } : undefined}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <circle cx="92" cy="9" r="6.2" className="arm-base" />
            <circle cx="92" cy="9" r="2.6" className="arm-pivot" />
            <path d="M92 9 L88 64 L80 79" className="arm-rod" />
            <rect x="74" y="76" width="9" height="5.5" rx="1" transform="rotate(28 78 79)" className="arm-head" />
          </svg>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Dusk (id "tide"): the cover in the evening sky above the ridges ───────────── */

export function TideTreatment({ frame, mini }: TreatmentProps) {
  return (
    <div className="t-dusk">
      <Art frame={frame} mini={mini} className="dusk-art" radius="1.6cqmin" />
    </div>
  );
}

/* ───────────── Cipher: a wheatpaste poster on a gully wall ───────────── */

/** A seeded ragged-edge polygon, used as a CSS mask for torn paper. */
function tornMask(seed: number): string {
  const r = createRng(subSeed(seed, 'torn'));
  const n = 22;
  const pts: string[] = [];
  for (let i = 0; i <= n; i++) pts.push(`${((i / n) * 100).toFixed(1)},${r.range(0, 2.4).toFixed(2)}`);
  for (let i = 0; i <= n; i++) pts.push(`${(100 - r.range(0, 2.2)).toFixed(2)},${((i / n) * 100).toFixed(1)}`);
  for (let i = 0; i <= n; i++) pts.push(`${(100 - (i / n) * 100).toFixed(1)},${(100 - r.range(0, 3)).toFixed(2)}`);
  for (let i = 0; i <= n; i++) pts.push(`${r.range(0, 2.2).toFixed(2)},${(100 - (i / n) * 100).toFixed(1)}`);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'><polygon points='${pts.join(' ')}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function CipherTreatment({ frame, mini }: TreatmentProps) {
  const ref = useRef<HTMLDivElement>(null);
  const tilt = useMemo(() => (createRng(subSeed(frame.seed, 'cipher-tilt'))() - 0.5) * 5, [frame.seed]);
  const mask = useMemo(() => tornMask(frame.seed), [frame.seed]);
  useTick(() => {
    if (mini || !ref.current) return;
    // A head-nod on the kick.
    const phase = stageLive.beat - Math.floor(stageLive.beat);
    const kick = Math.exp(-phase * 6) * stageLive.rate * stageLive.beatGain;
    ref.current.style.transform = `rotate(${tilt}deg) translate3d(0, ${(-0.6 * kick).toFixed(3)}cqmin, 0) scale(${(1 + 0.014 * kick).toFixed(4)})`;
  });
  return (
    <div className="t-cipher">
      <div ref={ref} className="cipher-poster" style={{ transform: `rotate(${tilt}deg)` }}>
        <div className="cipher-paper" style={{ WebkitMaskImage: mask, maskImage: mask }}>
          <Art frame={frame} mini={mini} className="cipher-art" radius="0px" />
          <span className="cipher-wrinkle" aria-hidden="true" />
        </div>
        <span className="cipher-tape cipher-tape--a" aria-hidden="true" />
        <span className="cipher-tape cipher-tape--b" aria-hidden="true" />
      </div>
    </div>
  );
}

/* ───────────── Monsoon: the cover by a rain-streaked window ───────────── */

export function MonsoonTreatment({ frame, mini }: TreatmentProps) {
  return (
    <div className="t-monsoon">
      <span className="monsoon-mullion monsoon-mullion--v" aria-hidden="true" />
      <span className="monsoon-mullion monsoon-mullion--h" aria-hidden="true" />
      <Art frame={frame} mini={mini} className="monsoon-art" radius="1.6cqmin" />
    </div>
  );
}

/* ───────────── Studio: show art for spoken word ───────────── */

export function StudioTreatment({ frame, mini }: TreatmentProps) {
  return (
    <div className="t-studio">
      <Art frame={frame} mini={mini} className="studio-art" radius="2.4cqmin" />
    </div>
  );
}

export const TREATMENTS = {
  still: StillTreatment,
  bloom: BloomTreatment,
  grain: GrainTreatment,
  pulse: PulseTreatment,
  neon: NeonTreatment,
  paper: PaperTreatment,
  vinyl: VinylTreatment,
  tide: TideTreatment,
  cipher: CipherTreatment,
  monsoon: MonsoonTreatment,
  studio: StudioTreatment,
} as const;
