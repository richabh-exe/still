import type { LyricStyle, SceneId } from './types';

export interface SceneMeta {
  id: SceneId;
  name: string;
  /** M1 or M3 in the PRD roadmap (FR-SC-06). */
  wave: 1 | 3;
  mood: string;
  lyricStyle: LyricStyle;
  /** Utility scenes never enter the auto rotation for music. */
  utility?: boolean;
  /** Short description for the scene picker. */
  blurb: string;
}

export const SCENES: Record<SceneId, SceneMeta> = {
  still: { id: 'still', name: 'Still', wave: 1, mood: 'Any song', lyricStyle: 'caption', blurb: 'A film still between letterbox bars.' },
  bloom: { id: 'bloom', name: 'Bloom', wave: 1, mood: 'Calm, acoustic pop', lyricStyle: 'ribbon', blurb: 'A breathing mesh of the cover’s colours.' },
  paper: { id: 'paper', name: 'Paper', wave: 1, mood: 'Lyric-heavy, rap', lyricStyle: 'quote', blurb: 'The current line becomes the headline.' },
  grain: { id: 'grain', name: 'Grain', wave: 3, mood: 'Indie, folk', lyricStyle: 'italic', blurb: 'Monochrome print with living grain.' },
  pulse: { id: 'pulse', name: 'Pulse', wave: 3, mood: 'Dance, high energy', lyricStyle: 'snap', blurb: 'Rings and shapes on the beat.' },
  // id "neon" kept so saved picks carry over; the scene is now Velvet.
  neon: { id: 'neon', name: 'Velvet', wave: 3, mood: 'Hip-hop, R&B, night', lyricStyle: 'glow', blurb: 'A late-night lounge: soft stage light and a glossy floor.' },
  vinyl: { id: 'vinyl', name: 'Vinyl', wave: 3, mood: 'Jazz, soul, pre-1990', lyricStyle: 'typewriter', blurb: 'A record at 33⅓ with the art as label.' },
  // id "tide" kept so saved picks carry over; the scene is now Dusk.
  tide: { id: 'tide', name: 'Dusk', wave: 3, mood: 'Ambient, instrumental, calm', lyricStyle: 'wave', blurb: 'Misty ridges under a low sun; stars after dark.' },
  cipher: { id: 'cipher', name: 'Cipher', wave: 3, mood: 'Desi hip-hop', lyricStyle: 'stamp', blurb: 'A gully wall: posters, spray and bars.' },
  monsoon: { id: 'monsoon', name: 'Monsoon', wave: 3, mood: 'Heartbreak, Hindi ballads', lyricStyle: 'tears', blurb: 'Rain on a window at night.' },
  studio: { id: 'studio', name: 'Studio', wave: 3, mood: 'Podcasts', lyricStyle: 'none', utility: true, blurb: 'Episode controls with ±15 s skips.' },
};

/** Order used by the picker and by "rotate every song". */
export const REEL: SceneId[] = ['still', 'bloom', 'grain', 'pulse', 'neon', 'paper', 'vinyl', 'tide', 'cipher', 'monsoon'];
