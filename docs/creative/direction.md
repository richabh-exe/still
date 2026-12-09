# still — art direction & motion language

Status: **Proposed → Prototyped** in `src/` (web prototype of the Now Playing stage).
Source brief: `still-PRD.pdf` (v0.1, Nov 2026). Where the PRD pins a choice, the PRD wins.

## Thesis

**The screen is a projection, not a panel.** Every song is projected as its own frame;
the player chrome is the thin booth light around it. Film grammar is used only where it
carries data: the timecode *is* the playback position, the frame code *is* the seed,
and "still" *is* pause — the whole stage eases to a held frame.

Interchangeability test: swap the music for anything else and the timecode, the frame code
and the per-song repeatability stop making sense. That is the point.

## Chrome tokens (outside the scenes)

| Token | Value | Role |
| --- | --- | --- |
| `--gate` | `#0d0c0f` | Projection black, letterbox bars, booth |
| `--film` | `#f3efe6` | Cream text on dark frames (PRD) |
| `--ash` | `#8d8a95` | Secondary text, idle chrome |
| `--rec` | `#ff4d2e` | Only for live/recording semantics: playhead, active scene dot, REC |
| `--smoke` | `#1a191d` | Sheets (picker, settings) |

Chrome never boxes the scene in cards. Text sits directly on the frame; contrast is
guaranteed per frame (FR-SC-04) by picking ink/film from the frame's palette and adding a
scrim only when 4.5:1 fails.

Type: **Instrument Serif** (display, titles), **Instrument Sans** (UI, subtitles, lyrics in
neutral scenes), **JetBrains Mono** (timecode, frame code — numbers only, never prose).
Scenes may bring one face of their own (Archivo Expanded for Pulse, Tilt Neon for Neon,
Courier Prime for Vinyl liner notes, Cormorant Garamond Italic for Grain).

## Motion grammar

| Quality | How it shows | Example |
| --- | --- | --- |
| **Projected** | Atmosphere is light that breathes, slower than the eye notices | Bloom's mesh gradient: one breath per 8 s |
| **Cut, then settle** | Track changes dissolve; the artwork is the one thing that travels | 600 ms dissolve + artwork morph between treatments |
| **Held** | Pause is a freeze, not a stop sign | Time-scale decays to 0 over 400 ms; vinyl spins down, tonearm lifts |
| **Metered** | Words land on time | Active lyric within ±250 ms; Pulse quantises to the beat grid |
| **Thrown** | Gestures keep the finger's velocity | Swipe-to-skip follows the drag and springs out |

One lead motion per moment. During a frame change nothing else is allowed to move
except the lead (artwork) and the dissolve.

### Tokens

| Name | Value | Use |
| --- | --- | --- |
| `--dur-tap` | 120 ms | Press feedback |
| `--dur-ui` | 220 ms | Sheets, chips, pills |
| `--dur-layout` | 250 ms | Rotation/size-class morph (FR-LO-02) |
| `--dur-hold` | 400 ms | Pause → still frame (FR-SC-07) |
| `--dur-frame` | 600 ms | Track change dissolve (FR-SC-05) |
| `--ease-settle` | `cubic-bezier(.16,1,.3,1)` | Entering to rest |
| `--ease-dissolve` | `cubic-bezier(.45,0,.25,1)` | Crossfades, morphs between two states |
| `--ease-lift` | `cubic-bezier(.5,0,.75,0)` | Leaving |

### Property ownership

| Element | Owner | Properties |
| --- | --- | --- |
| Stage canvas | `StageRenderer` (single rAF loop) | All shader uniforms, crossfade alpha |
| Artwork slot | Motion (`layoutId="art"`) | transform, border-radius during morph |
| Vinyl record / tonearm | rAF loop via refs | rotate (record), rotate (arm) |
| Lyric lines | CSS transitions on `data-state` | opacity, transform |
| Paper headline | Motion `AnimatePresence` | line-mask translateY |
| Grain overlay | CSS keyframes (`steps`) | background-position |
| Layout morph | Motion `layout` | position/size of slots |

## Scenes (the reel)

| Scene | Canvas (GLSL) | Artwork treatment | Type | Motion | Lyric style |
| --- | --- | --- | --- | --- | --- |
| Still | Projector spill, palette vignette, faint flicker | Film still between letterbox bars, timecode + frame code | Serif title, mono codes | Near-silent; light flicker < 1 % | Subtitle caption in lower bar |
| Bloom | Mesh gradient of 5 palette points, 8 s breath | Floating cover, deep tinted shadow | Sans, soft weight | Breath + float | Centred soft ribbon |
| Grain | Mono darkroom wash | Monochrome print, living grain, gate weave | Cormorant italic | 24 fps weave, grain at 12 fps | Italic subtitle rhythm |
| Pulse | Expanding rings + seeded shapes on the beat grid | Hard square, kicks on beat | Archivo Expanded caps | The only fast scene | Uppercase, snaps on beat |
| Neon | Black haze, scanline sheen, night weight after 21:00 | Glowing outline traced from artwork edges, RGB split | Tilt Neon | Flicker-on, hum | Glowing line flickers on |
| Paper | Paper fibre + print registration | Corner plate; the lyric line becomes the headline | Instrument Serif, huge | Line-mask headline reveals | The line *is* the pull quote |
| Vinyl | Warm felt + spotlight | Record at 33⅓ rpm, art as label, tonearm tracks progress | Courier Prime notes | Spin-down on pause, arm lifts | Liner-note typewriter |
| Tide | Drifting palette bands, time-of-day sky | Small cover on the horizon + reflection | Light sans | Slow lateral drift | Low-contrast line rides the wave |
| Studio | Quiet booth | Show art + episode title, ±15 s | Sans | Level meter | Hidden |

## Concept → execution map

| Effect | Traces to |
| --- | --- |
| Timecode HH:MM:SS:FF | Playback position (24 fps film timebase) |
| Frame code `FR·XXXX` | The track seed — same song, same code, forever |
| Freeze on pause | The product name; FR-SC-07 |
| Artwork morph between scenes | "Every song gets its own frame" — the art is the continuity |
| Lyric ticks on the cinema timeline | An edit timeline; tap to cut to a line |
| Burn-in drift in Stage mode | Projection booth hygiene; FR-ST-03 |

## Budgets (web prototype)

- 60 fps on a mid-range laptop iGPU at 1440p, **30 fps cap** available; GL canvas DPR capped at 1.5, smooth scenes render at 0.5 scale.
- Scene switch < 300 ms (decision) and 600 ms (visual). Palette < 120 ms from a 300 px image.
- Shaders compile once at boot (warm-up); no compile during a transition.
- Reduced motion: shaders render a single static frame; transitions become instant swaps.
