/**
 * Scene selection engine (PRD §06). Auto scores every scene against the
 * song's mood signals; Pinned, Sequence and Shuffle are deterministic modes;
 * manual picks and exclusions per track always win.
 */
import rulesJson from './config/scene-rules.json';
import { REEL, SCENES } from './scenes';
import { createRng, subSeed } from './seed';
import type { MoodSignals, SceneId, SceneMode } from './types';

export type SignalGroup = 'palette' | 'audio' | 'tags' | 'year' | 'density' | 'time';
export type SceneRules = typeof rulesJson;

export interface SceneScore {
  score: number;
  groups: Partial<Record<SignalGroup, number>>;
}

export type SequenceKind = 'rotate' | 'album' | 'custom';

export interface ChooseInput {
  seed: number;
  signals: MoodSignals;
  mode: SceneMode;
  pinned?: SceneId;
  sequence?: SequenceKind;
  customOrder?: SceneId[];
  albumKey?: string;
  /** Most recent last. */
  history: SceneId[];
  manualPick?: SceneId;
  excluded?: SceneId[];
  enabled?: SceneId[];
  varietyBoost?: boolean;
  rules?: SceneRules;
}

export interface Choice {
  sceneId: SceneId;
  source: 'episode' | 'manual' | 'pinned' | 'sequence' | 'shuffle' | 'auto' | 'variety';
  scores: Record<SceneId, SceneScore>;
  ranked: SceneId[];
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
/** Soft "x ≥ t" in 0..1, 0.5 at the threshold. */
const gte = (x: number, t: number, band: number) => smooth(t - band, t + band, x);
/** Soft "x ≤ t". */
const lte = (x: number, t: number, band: number) => 1 - gte(x, t, band);

function tagScore(tags: string[] | undefined, wanted: string[], exclude: string[] = []): number | undefined {
  if (!tags || tags.length === 0) return undefined;
  const lower = tags.map((t) => t.toLowerCase());
  // A more specific scene owns these tags (e.g. desi hip-hop belongs to Cipher, not Neon).
  if (exclude.length && lower.some((t) => exclude.some((x) => t.includes(x)))) return 0;
  const hits = wanted.filter((w) => lower.some((t) => t === w || t.includes(w))).length;
  return hits === 0 ? 0 : hits === 1 ? 0.8 : 1;
}

const hasAudio = (s: MoodSignals) =>
  s.energy !== undefined || s.tempo !== undefined || s.valence !== undefined || s.acousticness !== undefined || s.instrumentalness !== undefined;

/** Per-group sub-scores for one scene. Missing signals produce no entry. */
function groupScores(id: SceneId, s: MoodSignals, r: SceneRules): Partial<Record<SignalGroup, number>> {
  const g: Partial<Record<SignalGroup, number>> = {};
  const p = s.palette;
  const audio = hasAudio(s);
  const set = (k: SignalGroup, v: number | undefined) => { if (v !== undefined && !Number.isNaN(v)) g[k] = v; };
  switch (id) {
    case 'pulse': {
      const c = r.scenes.pulse;
      if (audio) set('audio', gte(s.energy ?? 0.5, c.energyMin, 0.08) * gte(s.tempo ?? 100, c.tempoMin, 8));
      set('tags', tagScore(s.tags, c.tags));
      if (p) set('palette', 0.35 * p.saturation + 0.35 * p.contrast);
      break;
    }
    case 'neon': {
      const c = r.scenes.neon;
      set('tags', tagScore(s.tags, c.tags, c.excludeTags));
      if (p) set('palette', lte(p.brightness, c.paletteBrightnessMax, 0.08) * gte(p.saturation, c.paletteSaturationMin, 0.12));
      if (s.hour !== undefined) set('time', s.hour >= c.nightHour || s.hour < 4 ? 1 : 0);
      break;
    }
    case 'bloom': {
      const c = r.scenes.bloom;
      if (audio) set('audio', gte(s.valence ?? 0.5, c.valenceMin, 0.08) * lte(s.energy ?? 0.5, c.energyMax, 0.08));
      set('tags', tagScore(s.tags, c.tags, c.excludeTags));
      if (p) set('palette', gte(p.brightness, c.paletteBrightnessMin, 0.1) * lte(p.saturation, 0.75, 0.1));
      break;
    }
    case 'grain': {
      const c = r.scenes.grain;
      if (audio) set('audio', gte(s.acousticness ?? 0.3, c.acousticnessMin, 0.08));
      set('tags', tagScore(s.tags, c.tags, c.excludeTags));
      if (p) set('palette', lte(p.saturation, c.paletteSaturationMax, 0.08));
      break;
    }
    case 'paper': {
      const c = r.scenes.paper;
      if (s.lyricDensity !== undefined) set('density', gte(s.lyricDensity, c.densityMin, 2));
      const t = tagScore(s.tags, c.tags, c.excludeTags);
      set('tags', t !== undefined && p ? t * gte(p.brightness, c.paletteBrightnessMin, 0.1) : t);
      if (p) set('palette', 0.6 * gte(p.brightness, c.paletteBrightnessMin, 0.1));
      break;
    }
    case 'vinyl': {
      const c = r.scenes.vinyl;
      if (s.releaseYear !== undefined) set('year', lte(s.releaseYear, c.yearMax, 2));
      set('tags', tagScore(s.tags, c.tags));
      break;
    }
    case 'tide': {
      const c = r.scenes.tide;
      if (audio) {
        const instr = gte(s.instrumentalness ?? 0, c.instrumentalnessMin, 0.1);
        const low = lte(s.valence ?? 0.5, c.valenceMax, 0.06) * lte(s.energy ?? 0.5, c.energyMax, 0.08);
        set('audio', Math.max(instr, low));
      }
      set('tags', tagScore(s.tags, c.tags));
      break;
    }
    case 'cipher': {
      const c = r.scenes.cipher;
      const t = tagScore(s.tags, c.tags);
      set('tags', t);
      // Dense bars support Cipher only when the tags already say desi hip-hop.
      if (s.lyricDensity !== undefined && t) set('density', gte(s.lyricDensity, c.densityMin, 3));
      if (p && t) set('palette', 0.6 + 0.4 * p.contrast);
      break;
    }
    case 'monsoon': {
      const c = r.scenes.monsoon;
      const t = tagScore(s.tags, c.tags, c.excludeTags);
      set('tags', t);
      if (audio && t) set('audio', lte(s.valence ?? 0.5, c.valenceMax, 0.1) * lte(s.energy ?? 0.5, c.energyMax, 0.1));
      if (t && s.hour !== undefined) set('time', s.hour >= 20 || s.hour < 5 ? 1 : 0.6);
      break;
    }
    default:
      break;
  }
  return g;
}

export function scoreScenes(signals: MoodSignals, rules: SceneRules = rulesJson): Record<SceneId, SceneScore> {
  const out = {} as Record<SceneId, SceneScore>;
  const w = rules.weights as Record<SignalGroup, number>;
  const available = (Object.keys(w) as SignalGroup[]).filter((k) => {
    switch (k) {
      case 'palette': return !!signals.palette;
      case 'audio': return hasAudio(signals);
      case 'tags': return !!signals.tags?.length;
      case 'year': return signals.releaseYear !== undefined;
      case 'density': return signals.lyricDensity !== undefined;
      case 'time': return signals.hour !== undefined;
    }
    return false;
  });
  const availW = available.reduce((a, k) => a + w[k], 0) || 1;

  for (const id of [...REEL, 'studio'] as SceneId[]) {
    if (id === 'still') { out.still = { score: rules.stillBaseline, groups: {} }; continue; }
    if (id === 'studio') { out.studio = { score: signals.isEpisode ? 1 : 0, groups: {} }; continue; }
    const groups = groupScores(id, signals, rules);
    const keys = Object.keys(groups) as SignalGroup[];
    const ruleW = keys.reduce((a, k) => a + w[k], 0);
    if (ruleW === 0) { out[id] = { score: 0, groups }; continue; }
    const raw = keys.reduce((a, k) => a + w[k] * groups[k]!, 0) / ruleW;
    // Scenes judged on more of the available evidence are more trustworthy.
    const coverage = ruleW / availW;
    out[id] = { score: raw * (0.75 + 0.25 * Math.min(1, coverage)), groups };
  }
  return out;
}

export function chooseScene(input: ChooseInput): Choice {
  const rules = input.rules ?? rulesJson;
  const scores = scoreScenes(input.signals, rules);
  const excluded = new Set(input.excluded ?? []);
  const enabled = (input.enabled?.length ? input.enabled : REEL).filter((id) => !excluded.has(id) && !SCENES[id].utility);
  const pool: SceneId[] = enabled.length ? enabled : ['still'];
  const ranked = [...pool].sort((a, b) => {
    const d = scores[b].score - scores[a].score;
    if (Math.abs(d) > 0.02) return d;
    // Seed breaks ties so the result is repeatable.
    return (subSeed(input.seed, a) % 1000) - (subSeed(input.seed, b) % 1000);
  });
  const base = { scores, ranked };

  if (input.signals.isEpisode) return { ...base, sceneId: 'studio', source: 'episode' };
  if (input.manualPick && !excluded.has(input.manualPick)) return { ...base, sceneId: input.manualPick, source: 'manual' };

  switch (input.mode) {
    case 'pinned':
      if (input.pinned && !excluded.has(input.pinned)) return { ...base, sceneId: input.pinned, source: 'pinned' };
      break;
    case 'sequence': {
      const order = (input.sequence === 'custom' && input.customOrder?.length ? input.customOrder : pool).filter((id) => !excluded.has(id));
      if (order.length) {
        if (input.sequence === 'album' && input.albumKey) {
          return { ...base, sceneId: order[subSeed(0, input.albumKey) % order.length]!, source: 'sequence' };
        }
        const last = input.history[input.history.length - 1];
        const i = last ? order.indexOf(last) : -1;
        return { ...base, sceneId: order[(i + 1) % order.length]!, source: 'sequence' };
      }
      break;
    }
    case 'shuffle': {
      const recent = new Set(input.history.slice(-2));
      const options = pool.filter((id) => !recent.has(id));
      const rng = createRng(subSeed(input.seed, `shuffle:${input.history.length}`));
      return { ...base, sceneId: rng.pick(options.length ? options : pool), source: 'shuffle' };
    }
    default:
      break;
  }

  // Auto.
  const winner = ranked[0]!;
  const run = rules.varietyRun;
  if ((input.varietyBoost ?? true) && ranked.length > 1) {
    const tail = input.history.slice(-run);
    if (tail.length === run && tail.every((id) => id === winner)) {
      return { ...base, sceneId: ranked[1]!, source: 'variety' };
    }
  }
  return { ...base, sceneId: winner, source: 'auto' };
}
