/**
 * Listen mode: hear the room, find the kicks, lock the beat grid to them.
 *
 * Audio never leaves the device and is never recorded: the microphone feeds an
 * AnalyserNode, we read low-frequency energy each frame, detect onsets with an
 * adaptive threshold (spectral flux), and nudge the beat phase toward them
 * like a phase-locked loop. With no tempo known, the tempo is estimated from
 * the intervals between onsets.
 */

export interface BeatLock {
  /** Milliseconds to add to the playback position before computing beats. */
  offsetMs: number;
  /** Tempo heard in the room, when confident. */
  bpm: number | null;
  /** 0..1 — how consistently onsets agree with the grid. */
  confidence: number;
}

export class BeatListener {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private bins: Uint8Array<ArrayBuffer> | null = null;
  private prev = 0;
  private flux: number[] = [];
  private lastOnset = 0;
  private onsets: number[] = [];
  readonly lock: BeatLock = { offsetMs: 0, bpm: null, confidence: 0 };

  get active(): boolean {
    return !!this.analyser;
  }

  async start(): Promise<void> {
    if (this.analyser) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0;
    src.connect(this.analyser);
    this.bins = new Uint8Array(this.analyser.frequencyBinCount);
  }

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.ctx = null;
    this.stream = null;
    this.analyser = null;
    this.bins = null;
    this.flux = [];
    this.onsets = [];
    this.lock.confidence = 0;
  }

  /**
   * Call once per frame. `positionMs` is the playback position now; `bpm`
   * the known tempo (or null). Returns true when an onset was heard.
   */
  update(now: number, positionMs: number, bpm: number | null): boolean {
    const a = this.analyser, bins = this.bins, ctx = this.ctx;
    if (!a || !bins || !ctx) return false;
    a.getByteFrequencyData(bins);
    // Kick band ≈ 40–160 Hz.
    const hz = ctx.sampleRate / a.fftSize;
    const lo = Math.max(1, Math.floor(40 / hz)), hi = Math.ceil(160 / hz);
    let e = 0;
    for (let i = lo; i <= hi; i++) e += bins[i]!;
    e /= hi - lo + 1;
    const f = Math.max(0, e - this.prev);
    this.prev = e;
    this.flux.push(f);
    if (this.flux.length > 60) this.flux.shift();
    const mean = this.flux.reduce((s, v) => s + v, 0) / this.flux.length;
    const sd = Math.sqrt(this.flux.reduce((s, v) => s + (v - mean) ** 2, 0) / this.flux.length);
    const onset = f > mean + 1.6 * sd && f > 6 && now - this.lastOnset > 220;
    if (!onset) return false;
    this.lastOnset = now;
    this.onsets.push(positionMs);
    if (this.onsets.length > 24) this.onsets.shift();

    // Tempo from inter-onset intervals when none is known.
    if (!bpm && this.onsets.length >= 8) {
      const iois = this.onsets.slice(1).map((t, i) => t - this.onsets[i]!).filter((d) => d > 300 && d < 1000).sort((x, y) => x - y);
      if (iois.length >= 5) this.lock.bpm = Math.round(60000 / iois[Math.floor(iois.length / 2)]!);
    }
    const tempo = bpm ?? this.lock.bpm;
    if (!tempo) return true;

    // Phase-locked loop: pull the grid a fraction of the way toward the onset.
    const beatMs = 60000 / tempo;
    const shifted = positionMs + this.lock.offsetMs;
    let err = Math.round(shifted / beatMs) * beatMs - shifted; // ms to the nearest beat
    if (Math.abs(err) > beatMs / 2) err = 0;
    this.lock.offsetMs += err * 0.25;
    this.lock.confidence = Math.min(1, Math.max(0, this.lock.confidence * 0.9 + (Math.abs(err) < beatMs * 0.12 ? 0.1 : -0.05)));
    return true;
  }
}

/** Tap tempo: four or more taps give a tempo and a phase. */
export function tapToSync(tapPositionsMs: number[]): { bpm: number; offsetMs: number } | null {
  if (tapPositionsMs.length < 4) return null;
  const iv = tapPositionsMs.slice(1).map((t, i) => t - tapPositionsMs[i]!);
  const med = [...iv].sort((a, b) => a - b)[Math.floor(iv.length / 2)]!;
  if (med < 250 || med > 1500) return null;
  const bpm = Math.round((60000 / med) * 10) / 10;
  const beatMs = 60000 / bpm;
  // Choose the offset that puts the average tap exactly on a beat.
  const phases = tapPositionsMs.map((t) => ((t % beatMs) + beatMs) % beatMs);
  const ang = phases.reduce((acc, p) => [acc[0]! + Math.cos((p / beatMs) * Math.PI * 2), acc[1]! + Math.sin((p / beatMs) * Math.PI * 2)], [0, 0]);
  const meanPhase = ((Math.atan2(ang[1]!, ang[0]!) / (Math.PI * 2)) * beatMs + beatMs) % beatMs;
  return { bpm, offsetMs: -meanPhase };
}
