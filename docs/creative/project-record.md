# Project record: still

**Last updated:** 2026-11-13 (v1 for tablet) · **Updated by:** Claude (Opus 5.5)

## Phase and scope
- **Current phase:** Design & preview → Production (vertical slice of the Now Playing stage)
- **Requested scope:** "Start working on the idea… aesthetics, motion graphics, creative looks and animations" (owner, 2026-11-13), from `still-PRD.pdf` v0.1.
- **Mode:** Prototype → Build

## Progress
```
- [x] A. Discovery: PRD v0.1 is the brief (owner-approved direction; no new discovery needed)
- [-] B. Research: PRD §02 competitive landscape used; no fresh reference research this session
- [x] C. Direction: docs/creative/direction.md (thesis, motion grammar, scene table, concept map)
- [ ] ◆ Checkpoint 1: owner reviews direction + prototype
- [x] D. Design and preview: all 9 scenes, 3 layouts, lyrics, picker, Stage mode prototyped in browser
- [ ] ◆ Checkpoint 2: owner approves the look before the Android build (M0 spike)
- [ ] E. Production: Android app (React Native + Skia, or Compose) — not started
- [x] F. Critique and QA: first pass (below)
```

## Approved decisions
- D-01 Visual identity follows the PRD: near-black gate, cream Instrument Serif, JetBrains Mono for codes only, `#ff4d2e` for live/REC semantics (source: PRD cover and spreads).
- D-02 Web prototype first, scene logic in portable TypeScript (PRD §13 "Later: web version… shared TypeScript"). *Proposed by Claude; awaiting owner confirmation.*

## Assumptions and dependencies
| Item | Type | Owner | Status |
| --- | --- | --- | --- |
| Spotify developer app (client ID, redirect URI) for App Remote / Web API | Dependency | Owner | Open |
| Reference tablet model for performance budgets | Dependency | Owner | Open (PRD open question) |
| RN + Skia vs Kotlin + Compose | Decision | Owner | Open — GLSL written to port to SkSL/AGSL either way |
| Demo lyrics and covers are original, not real songs | Assumption | Claude | In place |

## Evidence (labels per creative-web-direction)
- **Built:** `npm run build` passes (tsc strict + Vite), 157.8 kB gzip JS.
- **Tested:** 50 unit tests (seed determinism, 20 LRC edge formats, lyric timing/interludes, sync clock, palette speed < 120 ms, contrast, engine rules and modes, LRCLIB matching) — vitest, Node.
- **Tested:** visual check of every scene in the built-in browser (Chromium, Intel Iris Xe, 423×626 phone window; 800×1280 and 1280×800 device previews).
- **Measured:** 60 fps steady in the built-in browser with the window focused (rAF count, 1 s windows); ~1 fps when the desktop window is unfocused — host throttling, also seen on a blank page.
- **Tested (computed):** text contrast per frame across the reel — ink 6.3–16.9:1, secondary ≥ 5.3:1, accent ≥ 3:1 against the scene's text background.
- **Tested:** automated a11y pass — all controls named, no target < 24 px, logical tab order, `main` landmark, dialogs trap focus, background inert under overlays, shortcuts can be disabled.
- **Not tested:** real Android devices, Safari/Firefox, screen readers (NVDA/TalkBack), 200 % zoom, WebGL context-loss recovery under real GPU resets, long-session memory.

## v1 additions (owner request, 13 Nov 2026)
- Home / Search / Library (no Create), coloured folders, island nav, mini player → stage art morph. **Built, Tested** in the built-in browser (demo catalog).
- Spotify Web API integration (PKCE, library, search ≤ 10/type, player, devices, /me/library). **Built, Not tested** against a live account — needs the owner's Client ID.
- Cipher + Monsoon scenes and engine rules (desi hip-hop → Cipher, Hindi heartbreak → Monsoon). **Built, Tested** (unit tests + browser).
- Frame morph: off-screen render + transition shader, 1.4 s scene / 1.0 s same-scene. **Built, Tested** visually.
- Beat sync (ReccoBeats tempo, tap-to-sync, mic Listen mode). **Built**; tap maths unit-tested; mic mode **Not tested** (needs a device with audio).
- PWA: manifest, icons from `public/brand/still-logo-v1.png` emblem, service worker. **Built**; install **Not tested** on the tablet.

## Windows desktop app (owner request, 28 Nov 2026)
Rust (Tauri 2.12) shell in `src-tauri/`, same UI bundled into `still.exe` (`vite --mode desktop`; the web build compiles every desktop branch away, checked in the bundle).
- In-app playback: WebView2 158 ships Widevine and a VMP-signed `msedgewebview2.exe`. In the app: secure context at `http://tauri.localhost`, Widevine MediaKeys created, Web Playback SDK loads. **Tested**, and the owner signed in on the installed app and heard a song play (28 Nov 2026): real sign-in and DRM playback work.
- Sign-in without a new redirect URI: Connect opens Spotify in a child window; Rust cancels the navigation to `https://still-jet.vercel.app/?code=…` and sends code + state to the app, which does the PKCE exchange (token endpoint answers CORS from the app origin). **Tested** with a local server issuing the same 302 (caught, window closed, state checked, exchange reached Spotify), the real login page loading with the real Client ID, and the window-closed cancel path. Real sign-in **Tested** by the owner. Social buttons (Google) may refuse embedded windows.
- Windows media controls (SMTC, via souvlaki): **Tested** through Windows' session API (the path media keys and the volume flyout use): session shows title/artist/length/state; pause and next pressed from Windows reach the player, also while the window is hidden in the tray. A physical media key and flyout artwork (needs Spotify art; the demo has none): **Not tested**.
- Global hotkeys Ctrl+Alt+P / Ctrl+Alt+→ / ← (real keystrokes): **Tested**, also while hidden. Ctrl+Alt+Space was taken by another app on the owner's PC, hence P.
- Mini player (320 px, always on top, bottom-right, hover transport, Ctrl+M back): **Tested** (window state + screenshots). Drag and double-click to restore: **Tested** with real mouse input (the first version read `detail` on pointer events, which is always 0; it now drags after 4 px of movement and restores on `dblclick`).
- Fullscreen Stage (F11 / Stage button, Esc leaves): **Tested**. Close-to-tray, single instance, quit-saves-normal-size, first run maximizes on a 1280 × 800 screen: **Tested**. Tray icon present with the now-playing tooltip (Windows 11 puts it under "Show hidden icons"): **Tested**. Tray menu clicks: **Not tested** (they call the same functions as the tested paths).

## Policy notes (from Spotify's Developer Policy and Design Guidelines, read 13 Nov 2026)
- III.11: no products that "mimic, or replicate or attempt to replace a core user experience of Spotify" without written permission; must add independent value. Home/Search/Library are a risk for a published app; acceptable risk for a personal Development Mode app (owner's decision).
- Design Guidelines: don't crop, distort, blur or overlay artwork. The browse screens comply (whole art, 8 px corners). Several stage scenes stylise artwork (Still crop, Vinyl label, Grain mono, Neon trace, Cipher torn poster) — a guideline gap for Spotify art. Follow-up: an "Original artwork" setting.
- Attribution: "Open in Spotify" links on item pages; text attribution in Library.

## Known issues / follow-ups
- Pulse rings can still pass behind text (now at 45 % strength). Option: mask rings out of text zones in the shader.
- Lint: 15 warnings (intentional "latest value in a ref" pattern; fast-refresh export warnings).
- Picker thumbnails render once per open; very low-end GPUs may want cached thumbnails.

## Deployment
- 2026-11-13: production on Vercel, https://still-jet.vercel.app (project `still`, prebuilt static, CLI). **Tested:** HTTPS, manifest, service worker active, Home renders, no console errors.

## Next action
Owner reviews the prototype (Checkpoint 1/2). Then M0 spike: Spotify dashboard app + PKCE, Kotlin App Remote bridge implementing `PlayerSource`.
