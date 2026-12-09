/**
 * The Windows mini player: a small always-on-top frame of the current song.
 * At rest it is just the scene, the artwork and the title; pointing at it
 * brings up the transport. Drag anywhere to move it; double-click to go back
 * to the full window.
 */
import { useRef } from 'react';
import { useTick } from '../app/lyricHooks';
import { useStill } from '../app/StillProvider';
import { TREATMENTS } from '../scenes/treatments';
import { Expand, Next, PlayPause, Prev } from '../ui/icons';
import { setMini, startDragging } from './bridge';

export function MiniPlayer() {
  const { frame, state, player, clock, track } = useStill();
  const T = frame ? TREATMENTS[frame.sceneId] : null;
  const playing = !state.isPaused;
  const bar = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const duration = track?.durationMs ?? 0;

  useTick((now) => {
    const el = bar.current;
    if (!el) return;
    const p = duration ? Math.min(1, Math.max(0, clock.position(now) / duration)) : 0;
    el.style.transform = `scaleX(${p.toFixed(4)})`;
  });

  return (
    <div
      className="layout layout--mini"
      // Drag only once the pointer really moves, so plain clicks (and double-clicks) stay clicks.
      onPointerDown={(e) => {
        press.current = e.button === 0 && !(e.target as HTMLElement).closest('button') ? { x: e.clientX, y: e.clientY } : null;
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (!p || !(e.buttons & 1) || Math.hypot(e.clientX - p.x, e.clientY - p.y) < 4) return;
        press.current = null;
        void startDragging();
      }}
      onPointerUp={() => (press.current = null)}
      onPointerCancel={() => (press.current = null)}
      onDoubleClick={(e) => {
        if (!(e.target as HTMLElement).closest('button')) void setMini(false);
      }}
    >
      <div className="slot-art pip-art" role="img" aria-label={track ? `Artwork for ${track.name}` : 'still.'}>
        {frame && T && (
          <div className="treatment" data-scene={frame.sceneId}>
            <T frame={frame} />
          </div>
        )}
      </div>

      <div className="pip-meta">
        <p className="pip-title">{track?.name ?? 'still.'}</p>
        {track && <p className="pip-artist">{track.artist}</p>}
      </div>

      <div className="pip-controls">
        <button type="button" className="ctl ctl--icon" aria-label="Previous" onClick={() => player.previous()}>
          <Prev size={20} />
        </button>
        <button type="button" className="ctl ctl--play pip-play" aria-label={playing ? 'Pause' : 'Play'} onClick={() => player.togglePlay()}>
          <PlayPause playing={playing} size={24} />
        </button>
        <button type="button" className="ctl ctl--icon" aria-label="Next" onClick={() => player.next()}>
          <Next size={20} />
        </button>
      </div>

      <button type="button" className="ctl ctl--icon pip-expand" aria-label="Back to the full window" title="Back to the full window (Ctrl+M)" onClick={() => void setMini(false)}>
        <Expand size={18} />
      </button>

      <div className="pip-progress" aria-hidden="true">
        <div ref={bar} />
      </div>
    </div>
  );
}
