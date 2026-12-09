# Repeatable Light — the generative philosophy behind still's frames

A frame in still is not decorated; it is *developed*, the way a negative is developed:
one exposure, fixed forever. The track URI is the latent image. Hashing it yields a seed,
and the seed is the only source of chance the system is allowed. Every angle, every drift
direction, every ring spacing, every place a shape may land is drawn from that one
deterministic stream, so a song that returns to the screen returns to *its* frame — never a
cousin of it. Randomness here is not variety for its own sake; it is identity, carefully
fixed. The algorithm must feel meticulously tuned, as though each distribution was
adjusted through countless listening sessions until chance stopped looking like chance.

Colour is never invented. It is read out of the artwork — dominant, vibrant, muted, light,
dark — and then *placed* by the seed: which swatch becomes the sky, which becomes the
shadow under the cover, which one the rings are allowed to burn in. When there is no
artwork, the system paints a cover from the seed alone: a horizon, a field of soft
apertures, a stack of Bauhaus plates, a single exposed orb. These covers obey the same law
as everything else — the same URI always develops the same picture — and they are drawn
with the restraint of an expert printmaker, never as grey placeholders.

Motion is a function of time multiplied by permission. Each scene owns a clock whose rate
is eased toward zero on pause, so the whole stage decelerates into a held still rather than
stopping dead. Calm scenes breathe at the edge of perception (one cycle per eight seconds);
only Pulse is permitted the beat, and even there the beat grid is derived from tempo, with
the seed deciding the phase offset and which corners the shapes favour. Noise fields are
layered with capped octaves — a master-level economy where every octave must earn its
per-pixel cost on a mid-range tablet GPU.

Composition is held by quiet constraints: shapes avoid the artwork's rectangle, glows
originate from it, bands bend around the horizon line, and text is always granted its
contrast. The seed proposes; the layout disposes. The result should read as the patient
work of someone at the top of computational image-making — process visible only as
inevitability.

**Implementation notes.** `src/core/seed.ts` (cyrb53 hash → mulberry32 stream),
`src/render/covers.ts` (seeded cover families), `src/render/shaders/*.glsl` (per-scene
canvases fed by `uSeed` and `uPal[5]`). Same seed ⇒ identical output on every device
(FR-SC-02); verified by unit tests on the seed stream and cover determinism.
