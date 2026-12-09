/**
 * The stage canvas: one WebGL2 context, one full-screen triangle, one program
 * per scene (compiled up front so a transition never hitches).
 *
 * Frame changes are a morph, not a swap (FR-SC-05, owner feedback Nov 2026):
 * during a transition both frames render to off-screen textures and a
 * transition shader reveals the new frame outward from the artwork.
 */
import type { SceneId } from '../core/types';
import common from './shaders/common.glsl?raw';
import bloom from './shaders/bloom.frag?raw';
import cipher from './shaders/cipher.frag?raw';
import grain from './shaders/grain.frag?raw';
import monsoon from './shaders/monsoon.frag?raw';
import neon from './shaders/neon.frag?raw';
import paper from './shaders/paper.frag?raw';
import pulse from './shaders/pulse.frag?raw';
import still from './shaders/still.frag?raw';
import studio from './shaders/studio.frag?raw';
import tide from './shaders/tide.frag?raw';
import transition from './shaders/transition.frag?raw';
import vinyl from './shaders/vinyl.frag?raw';
import type { ArtRect } from './sceneGl';

const SOURCES: Record<SceneId, string> = { still, bloom, grain, pulse, neon, paper, vinyl, tide, cipher, monsoon, studio };

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const UNIFORMS = ['uRes', 'uTime', 'uSeed', 'uPal', 'uArt', 'uBeat', 'uEnergy', 'uNight', 'uDay', 'uPlay', 'uAlpha', 'uShapes', 'uHorizon', 'uTextTop', 'uWave', 'uPointer', 'uFrom', 'uTo', 'uP', 'uEdge', 'uGain'] as const;
type UniformName = (typeof UNIFORMS)[number];

interface Program {
  prog: WebGLProgram;
  loc: Record<UniformName, WebGLUniformLocation | null>;
}

/** Everything that defines one frame (scene × seed × palette). */
export interface FrameParams {
  key: string;
  scene: SceneId;
  pal: Float32Array;
  seed: [number, number, number, number];
  energy: number;
  shapes: Float32Array;
  wave: [number, number, number, number];
  /** The frame's light, used on the transition front. */
  edge: [number, number, number];
}

/** Values shared by every layer, updated each tick. */
export interface LiveParams {
  art: ArtRect;
  horizon: number;
  /** Top (uv y from the bottom) of the first words or controls under the artwork; 0 if none. */
  textTop: number;
  beat: number;
  night: number;
  day: number;
  play: number;
  pointer: [number, number];
  /** Beat intensity, 0..1. */
  gain: number;
}

interface Layer {
  frame: FrameParams;
  time: number;
}

interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class StageRenderer {
  private readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private programs = new Map<SceneId | 'transition', Program>();
  private vao: WebGLVertexArrayObject | null = null;
  private targets: [Target, Target] | null = null;
  private targetSize = '';
  private layers: Layer[] = [];
  private fade = 1;
  private fadeMs = 1400;
  private lost = false;
  private dirty = true;
  readonly ok: boolean;

  constructor(canvas: HTMLCanvasElement, preserve = false) {
    this.canvas = canvas;
    this.ok = this.init(preserve);
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
  }

  private init(preserve: boolean): boolean {
    const gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: preserve, powerPreference: 'high-performance' });
    if (!gl) return false;
    this.gl = gl;
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // Warm up: compile every scene now, not mid-transition.
    for (const id of Object.keys(SOURCES) as SceneId[]) this.compile(id, SOURCES[id]);
    this.compile('transition', transition);
    this.targets = null;
    this.targetSize = '';
    return this.programs.size > 0;
  }

  private compile(id: SceneId | 'transition', src: string): void {
    const gl = this.gl!;
    const make = (type: number, s: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, s);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error(`[still] ${id} shader:`, gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    };
    const vs = make(gl.VERTEX_SHADER, VERT);
    const fs = make(gl.FRAGMENT_SHADER, `${common}\n${src}`);
    if (!vs || !fs) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error(`[still] ${id} link:`, gl.getProgramInfoLog(prog));
      return;
    }
    const loc = {} as Program['loc'];
    for (const u of UNIFORMS) loc[u] = gl.getUniformLocation(prog, u === 'uPal' || u === 'uShapes' ? `${u}[0]` : u);
    this.programs.set(id, { prog, loc });
  }

  /** Two colour targets the size of the canvas, for transitions. */
  private ensureTargets(): [Target, Target] | null {
    const gl = this.gl!;
    const size = `${this.canvas.width}x${this.canvas.height}`;
    if (this.targets && this.targetSize === size) return this.targets;
    if (this.targets) for (const t of this.targets) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); }
    const make = (): Target | null => {
      const tex = gl.createTexture();
      const fb = gl.createFramebuffer();
      if (!tex || !fb) return null;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.canvas.width, this.canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return ok ? { fb, tex } : null;
    };
    const a = make(), b = make();
    this.targets = a && b ? [a, b] : null;
    this.targetSize = size;
    return this.targets;
  }

  private onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
  };

  private onRestored = () => {
    this.programs.clear();
    this.lost = false;
    this.init(false);
    this.dirty = true;
  };

  get isLost(): boolean {
    return this.lost || !this.gl;
  }

  get transitioning(): boolean {
    return this.fade < 1;
  }

  resize(cssW: number, cssH: number, dpr: number, scale: number): void {
    const w = Math.max(1, Math.round(cssW * dpr * scale));
    const h = Math.max(1, Math.round(cssH * dpr * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.dirty = true;
    }
  }

  /** Show a new frame. A different key starts a morph; same key updates in place. */
  setFrame(frame: FrameParams, instant: boolean, fadeMs = 1400): void {
    const cur = this.layers[this.layers.length - 1];
    if (cur && cur.frame.key === frame.key) {
      cur.frame = frame;
      this.dirty = true;
      return;
    }
    const startTime = frame.seed[0] * 120; // seeded starting phase
    if (!cur || instant) {
      this.layers = [{ frame, time: startTime }];
      this.fade = 1;
    } else {
      // Interrupting a morph: keep whatever was arriving as the new "from".
      this.layers = [cur, { frame, time: startTime }];
      this.fade = 0;
      this.fadeMs = fadeMs;
    }
    this.dirty = true;
  }

  /** Advance clocks and draw. `rate` is 0 when motion is frozen (pause, reduced motion). */
  render(dt: number, rate: number, live: LiveParams, force = false): void {
    const gl = this.gl;
    if (!gl || this.lost || this.layers.length === 0) return;
    for (const l of this.layers) l.time = (l.time + dt * rate) % 3600;
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + (dt * 1000) / this.fadeMs);
      if (this.fade >= 1) this.layers = this.layers.slice(-1);
      this.dirty = true;
    }
    if (!force && !this.dirty && rate === 0) return;
    this.dirty = false;
    gl.bindVertexArray(this.vao);

    const targets = this.layers.length > 1 ? this.ensureTargets() : null;
    if (this.layers.length > 1 && targets) {
      // Both frames off-screen, then the transition shader composites them.
      this.layers.forEach((layer, i) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets[i]!.fb);
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        this.draw(layer, live);
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this.composite(targets, live);
      return;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.draw(this.layers[this.layers.length - 1]!, live);
  }

  markDirty(): void {
    this.dirty = true;
  }

  private setCommon(L: Program['loc'], f: FrameParams, time: number, live: LiveParams): void {
    const gl = this.gl!;
    gl.uniform2f(L.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(L.uTime, time);
    gl.uniform4fv(L.uSeed, f.seed);
    gl.uniform4f(L.uArt, live.art.x, live.art.y, live.art.w, live.art.h);
    gl.uniform1f(L.uAlpha, 1);
    gl.uniform1f(L.uPlay, live.play);
  }

  private draw(layer: Layer, live: LiveParams): void {
    const gl = this.gl!;
    const p = this.programs.get(layer.frame.scene) ?? this.programs.get('still');
    if (!p) return;
    const f = layer.frame;
    gl.useProgram(p.prog);
    const L = p.loc;
    this.setCommon(L, f, layer.time, live);
    gl.uniform3fv(L.uPal, f.pal);
    gl.uniform1f(L.uBeat, live.beat);
    gl.uniform1f(L.uEnergy, f.energy);
    gl.uniform1f(L.uNight, live.night);
    gl.uniform1f(L.uDay, live.day);
    gl.uniform4fv(L.uShapes, f.shapes);
    gl.uniform1f(L.uHorizon, live.horizon);
    gl.uniform1f(L.uTextTop, live.textTop);
    gl.uniform4fv(L.uWave, f.wave);
    gl.uniform2f(L.uPointer, live.pointer[0], live.pointer[1]);
    gl.uniform1f(L.uGain, live.gain);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private composite(targets: [Target, Target], live: LiveParams): void {
    const gl = this.gl!;
    const p = this.programs.get('transition');
    const incoming = this.layers[1]!;
    if (!p) {
      this.draw(incoming, live);
      return;
    }
    gl.useProgram(p.prog);
    const L = p.loc;
    this.setCommon(L, incoming.frame, incoming.time, live);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, targets[0].tex);
    gl.uniform1i(L.uFrom, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, targets[1].tex);
    gl.uniform1i(L.uTo, 1);
    gl.uniform1f(L.uP, easeInOutCubic(this.fade));
    gl.uniform3fv(L.uEdge, incoming.frame.edge);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Current layer time (for JS mirrors such as the Tide lyric). */
  get time(): number {
    return this.layers[this.layers.length - 1]?.time ?? 0;
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    const gl = this.gl;
    if (gl) {
      for (const p of this.programs.values()) gl.deleteProgram(p.prog);
      if (this.targets) for (const t of this.targets) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); }
    }
    this.programs.clear();
    this.targets = null;
  }
}

/** Shared offscreen renderer for scene-picker thumbnails and home-screen frames. */
let thumbRenderer: StageRenderer | null = null;
let thumbCanvas: HTMLCanvasElement | null = null;

export function snapshot(frame: FrameParams, live: LiveParams, w: number, h: number): string | null {
  if (!thumbCanvas) {
    thumbCanvas = document.createElement('canvas');
    thumbRenderer = new StageRenderer(thumbCanvas, true);
  }
  if (!thumbRenderer?.ok) return null;
  thumbRenderer.resize(w, h, 1, 1);
  thumbRenderer.setFrame(frame, true);
  thumbRenderer.render(0, 0, live, true);
  return thumbCanvas.toDataURL('image/jpeg', 0.82);
}
