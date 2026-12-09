import { useEffect, useRef, useState } from 'react';
import { toHex } from '../core/color';
import { useStill } from '../app/StillProvider';
import { damp, onTick } from '../platform/ticker';
import { nightAmount, pulseShapes, scenePalette, type ArtRect } from './sceneGl';
import { StageRenderer, type LiveParams } from './StageRenderer';
import { BeatListener } from '../platform/beatListener';
import { BEAT_GAIN } from '../app/settings';

/**
 * Live values shared with DOM layers that move with the music (Pulse kick,
 * Vinyl spin, Tide caption). Written once per tick by the stage, read by
 * anyone. Never routed through React state.
 */
export const stageLive = {
  beat: 0,
  play: 0,
  time: 0,
  rate: 0,
  /** 0 off, 0.5 subtle, 1 full — the Beat intensity setting. */
  beatGain: 1,
  art: { x: 0.2, y: 0.4, w: 0.6, h: 0.4 } as ArtRect,
  horizon: 0.35,
  width: 1,
  height: 1,
};

const PLAY_LAMBDA = 7.5; // ≈ 95 % of the way in 400 ms (FR-SC-07)
/** Where words and controls live; Pulse keeps its shapes out of these. */
const TEXT_ZONES = '.topbar, .meta, .scrubber, .lyric-zone, .lyric-list, .transport, .lyrics-handle, .stage-text';

export function StageCanvas({ root, active = true }: { root: React.RefObject<HTMLElement | null>; active?: boolean }) {
  const activeRef = useRef(active);
  activeRef.current = active;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<StageRenderer | null>(null);
  const [failed, setFailed] = useState(false);
  const { frame, clock, motion, settings, beatSync, say, update } = useStill();

  // Keep the latest values in refs for the tick loop.
  const tempo = beatSync?.bpm ?? frame?.signals.tempo ?? 0;
  const latest = useRef({ frame, motion, fpsCap: settings.fpsCap, tempo, beatOffset: beatSync?.offsetMs ?? 0, gain: BEAT_GAIN[settings.beat] });
  latest.current = { frame, motion, fpsCap: settings.fpsCap, tempo, beatOffset: beatSync?.offsetMs ?? 0, gain: BEAT_GAIN[settings.beat] };
  const listener = useRef<BeatListener | null>(null);

  // Listen mode: microphone beat lock (local only, never recorded).
  useEffect(() => {
    if (!settings.listen) return;
    const l = new BeatListener();
    let alive = true;
    l.start()
      .then(() => {
        if (alive) listener.current = l;
        else l.stop();
      })
      .catch(() => {
        say('Microphone not available — using the tempo grid instead');
        update({ listen: false });
      });
    return () => {
      alive = false;
      l.stop();
      listener.current = null;
    };
  }, [settings.listen, say, update]);
  // A new song starts a new lock.
  useEffect(() => {
    if (listener.current) listener.current.lock.offsetMs = 0;
  }, [frame?.track.uri]);
  const measureUntil = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const r = new StageRenderer(canvas);
    if (!r.ok) {
      setFailed(true);
      return;
    }
    rendererRef.current = r;
    return () => {
      r.dispose();
      rendererRef.current = null;
    };
  }, []);

  // New frame → morph (or instant swap when motion is reduced). A new scene
  // takes longer to arrive than a new song in the same scene.
  const lastScene = useRef<string | null>(null);
  useEffect(() => {
    const r = rendererRef.current;
    if (!r || !frame) return;
    const sceneChanged = lastScene.current !== null && lastScene.current !== frame.sceneId;
    lastScene.current = frame.sceneId;
    r.setFrame(frame.gl, motion !== 'full', sceneChanged ? 1400 : 1000);
    measureUntil.current = performance.now() + 1800;
  }, [frame, motion]);

  useEffect(() => {
    if (active) {
      measureUntil.current = performance.now() + 1500;
      rendererRef.current?.markDirty();
    }
  }, [active]);

  // Resize with the stage.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      const { width, height } = e.contentRect;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const scale = Math.min(1, Math.max(0.5, Math.sqrt(1.6e6 / Math.max(1, width * height * dpr * dpr))));
      rendererRef.current?.resize(width, height, dpr, scale);
      stageLive.width = width;
      stageLive.height = height;
      measureUntil.current = performance.now() + 1200;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [root]);

  // The master loop.
  useEffect(() => {
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    let acc = 0;
    let lastMeasure = 0;
    let clockRead = 0;
    let day = 0, night = 0;
    let lastArtKey = '';
    const live: LiveParams = { art: stageLive.art, horizon: 0.35, textTop: 0, beat: 0, night: 0, day: 0, play: 0, pointer: [0, 0], gain: 1 };

    const off = onTick((now, dt) => {
      const r = rendererRef.current;
      const { frame: f, motion: m, fpsCap, tempo, beatOffset, gain } = latest.current;
      const el = root.current;
      if (!r || !f || !el || r.isLost || !activeRef.current) return;

      // Ease play state toward the transport (held frame on pause).
      const target = clock.paused ? 0 : 1;
      stageLive.play = m === 'full' ? damp(stageLive.play, target, PLAY_LAMBDA, dt) : target;
      const rate = m === 'full' ? stageLive.play : 0;
      stageLive.rate = rate;

      // Measure the artwork rect while things are moving, otherwise twice a second.
      let liveChanged = false;
      if (now < measureUntil.current || now - lastMeasure > 500) {
        lastMeasure = now;
        const anchors = el.querySelectorAll<HTMLElement>('[data-art-anchor]');
        const a = anchors[anchors.length - 1];
        if (a) {
          const rr = el.getBoundingClientRect();
          const ar = a.getBoundingClientRect();
          if (rr.width > 0 && rr.height > 0 && ar.width > 0) {
            const art = { x: (ar.left - rr.left) / rr.width, y: 1 - (ar.bottom - rr.top) / rr.height, w: ar.width / rr.width, h: ar.height / rr.height };
            const key = [art.x, art.y, art.w, art.h].map((v) => v.toFixed(3)).join();
            if (key !== lastArtKey) {
              lastArtKey = key;
              stageLive.art = art;
              live.art = art;
              stageLive.horizon = live.horizon = Math.max(0.12, art.y - 0.004);
              const zones = [...el.querySelectorAll<HTMLElement>(TEXT_ZONES)].map((z) => {
                const r = z.getBoundingClientRect();
                return { x: (r.left - rr.left) / rr.width, y: 1 - (r.bottom - rr.top) / rr.height, w: r.width / rr.width, h: r.height / rr.height };
              }).filter((z) => z.w > 0 && z.h > 0);
              f.gl.shapes.set(pulseShapes(f.seed, art, rr.width / rr.height, zones));
              // The highest words or controls directly under the artwork: drips and the like stop above them.
              live.textTop = zones
                .filter((z) => z.y + z.h <= art.y + 0.002 && z.x < art.x + art.w && z.x + z.w > art.x)
                .reduce((top, z) => Math.max(top, z.y + z.h), 0);
              liveChanged = true;
            }
          }
        }
      }

      // Clock-derived values.
      if (now - clockRead > 5000 || clockRead === 0) {
        clockRead = now;
        const d = new Date();
        const hour = d.getHours() + d.getMinutes() / 60;
        day = hour / 24;
        night = nightAmount(hour);
      }
      const pos = clock.position(now);
      const l = listener.current;
      if (l && !clock.paused) l.update(now, pos, tempo || null);
      const bpm = tempo || l?.lock.bpm || 0;
      const shifted = pos + beatOffset + (l ? l.lock.offsetMs : 0);
      // Without any tempo, a slow fixed loop (FR-SC-08 fallback).
      live.beat = bpm > 0 ? (shifted / 1000) * (bpm / 60) : (pos / 1000) * 0.5;
      live.gain = m === 'full' ? (bpm > 0 ? gain : gain * 0.4) : 0;
      stageLive.beatGain = live.gain;
      stageLive.beat = live.beat;
      live.night = night;
      live.day = day;
      live.play = stageLive.play;
      if (m === 'full') {
        pointer.x = damp(pointer.x, pointer.tx, 2.5, dt);
        pointer.y = damp(pointer.y, pointer.ty, 2.5, dt);
      }
      live.pointer = m === 'full' ? [pointer.x, pointer.y] : [0, 0];

      // Frame cap (60/30 setting).
      acc += dt;
      const minStep = fpsCap === 30 ? 1 / 31 : 0;
      if (acc < minStep) return;
      const step = acc;
      acc = 0;
      r.render(step, rate, live, liveChanged || rate > 0.001);
      stageLive.time = r.time;
    });
    return () => {
      off();
      window.removeEventListener('pointermove', onMove);
    };
  }, [clock, root]);

  // HTML fallback when WebGL2 is missing: a still gradient from the frame's own palette.
  const p = failed && frame ? scenePalette(frame.sceneId, frame.palette) : null;
  return (
    <>
      <canvas ref={canvasRef} className="stage-canvas" aria-hidden="true" hidden={failed || !active} />
      {p && (
        <div
          className="stage-fallback"
          aria-hidden="true"
          style={{ background: `radial-gradient(120% 80% at 30% 20%, ${toHex(p[0]!)}, transparent 60%), radial-gradient(100% 90% at 80% 90%, ${toHex(p[1]!)}, transparent 55%), ${toHex(p[4]!)}` }}
        />
      )}
    </>
  );
}
