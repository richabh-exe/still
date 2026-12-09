/** Film timebase for the Still scene's timecode. */
export const FILM_FPS = 24;

/** 01:42 or 1:02:03 for long episodes. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}

/** HH:MM:SS:FF at 24 fps — the playback position as a film timecode. */
export function timecode(ms: number): string {
  const totalFrames = Math.max(0, Math.floor((ms / 1000) * FILM_FPS));
  const ff = totalFrames % FILM_FPS;
  const totalS = Math.floor(totalFrames / FILM_FPS);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(totalS / 3600))}:${p(Math.floor((totalS % 3600) / 60))}:${p(totalS % 60)}:${p(ff)}`;
}

/** Spoken form for screen readers: "1 minute 42 seconds". */
export function spokenTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60), s = total % 60;
  const parts = [];
  if (m) parts.push(`${m} minute${m === 1 ? '' : 's'}`);
  parts.push(`${s} second${s === 1 ? '' : 's'}`);
  return parts.join(' ');
}
