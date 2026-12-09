/**
 * One master clock for the whole stage (GL uniforms and DOM readouts read the
 * same frame). Per-frame values never go through React state.
 */
export type TickFn = (now: number, dt: number) => void;

const subs = new Set<TickFn>();
let raf = 0;
let last = 0;

function loop(now: number) {
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
  last = now;
  for (const fn of subs) fn(now, dt);
  raf = subs.size ? requestAnimationFrame(loop) : 0;
  if (!raf) last = 0;
}

export function onTick(fn: TickFn): () => void {
  subs.add(fn);
  if (!raf) raf = requestAnimationFrame(loop);
  return () => {
    subs.delete(fn);
  };
}

/** Frame-rate independent exponential approach. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}
