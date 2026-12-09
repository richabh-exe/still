# still.

**Every song gets its own frame.** A personal Spotify app for tablet and phone: Home, Search
and Library around a per-song playback stage, built from a private product requirements doc (the
"PRD" referenced in code comments; not included in this repo).

still plays the music itself: it registers as its own Spotify Connect device ("still · Tablet")
through Spotify's Web Playback SDK, so the Spotify app never has to be opened first. It can also
send playback to any other Spotify device (Play on), and falls back to controlling the Spotify app
where a browser cannot play protected audio. Without a Spotify connection it runs a demo reel of
twelve original songs.

## Use it on your tablet (v1)

Live at **https://still-jet.vercel.app**.
Redeploy after changes: `npx vercel build --prod` then `npx vercel deploy --prebuilt --prod`.

1. Host the `dist/` build on any HTTPS address (Spotify requires HTTPS redirect URIs), e.g. Vercel.
2. At [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) create an app,
   tick **Web API** and **Web Playback SDK**, and add your HTTPS address as a Redirect URI (shown
   in still → Settings → Spotify → Use your own Spotify app).
3. Put the app's Client ID in a `.env` file at the project root, then build and deploy:
   `VITE_SPOTIFY_CLIENT_ID=<your Client ID>`. Client IDs are public (sign-in uses PKCE, no
   secret). With Vercel's Git deploys, add the same variable in the project's settings.
4. In the app's dashboard → **User Management**, add each person by name and Spotify email.
   Development Mode allows 5 people in total, you included. Anyone not on that list gets a
   clear "ask to be added" message after signing in.
5. Open the address in Chrome → menu → **Install app**. Tap **Connect**, sign in to Spotify, and
   tap any song: it plays in still.

Without `VITE_SPOTIFY_CLIENT_ID`, still asks each person to paste a Client ID of their own, as
before. Anyone can still do that under Settings → Spotify → Use your own Spotify app.

Signed in before in-app playback existed? still shows a **Reconnect** banner once; reconnecting
grants the `streaming` permission the player needs.

Requires Spotify Premium. Local testing: `http://127.0.0.1:5178` (add it as a Redirect URI too).

Why it can't go public: Spotify only grants more than 5 users (Extended Quota) to organizations
with at least 250k monthly users, and its compliance rules disallow syncing recordings with
lyrics. See [quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes)
and [compliance tips](https://developer.spotify.com/compliance-tips).

## Use it on Windows (desktop app)

`src-tauri/` is a Rust ([Tauri 2](https://v2.tauri.app)) shell around the same UI, built into one
`still.exe` with an installer. It plays in-app like the tablet: Windows' WebView2 ships the
Widevine module the Web Playback SDK needs, so the PC shows up as **still · Desktop**.

```bash
npm run desktop          # dev: Vite + the Rust shell, hot reload
npm run desktop:build    # release: src-tauri/target/release/bundle/nsis/still_<version>_x64-setup.exe
```

Needs Rust (`winget install Rustlang.Rustup`) and Visual Studio Build Tools with the C++ workload.
The web build is unchanged: every desktop branch sits behind `__STILL_DESKTOP__`
(`vite --mode desktop`) and compiles away for Vercel.

What the desktop app adds:

- **Sign-in without a new redirect URI.** Connect opens Spotify in a small window. Rust catches
  the redirect to `https://still-jet.vercel.app/` before it loads and hands the code to the app,
  which finishes the PKCE exchange. Spotify's social buttons (Google, Apple) may refuse embedded
  windows; sign in with email or a one-time code instead.
- **Mini player.** A small always-on-top frame of the song (Ctrl+M, the top-bar button or the
  tray). Drag it anywhere; double-click or the corner button brings back the full window.
- **Tray and media keys.** Play/pause, next and previous from the tray, keyboard media keys and
  the Windows volume flyout (with artwork). Global hotkeys: Ctrl+Alt+P play/pause,
  Ctrl+Alt+→/← next/previous. Closing the window keeps still playing in the tray (Settings →
  Windows to turn that off); quit from the tray icon.
- **Fullscreen Stage.** Stage mode fills the monitor; F11 toggles it, Esc leaves.
- Remembers its size and position, and runs as a single instance.

## Run it

```bash
npm install
npm run dev        # http://localhost:5178
npm test           # 57 unit tests for the portable core
npm run build      # type-check + production build
```

## What's here

| PRD area | Status in this prototype |
| --- | --- |
| §05 Scenes — Still, Bloom, Paper, Grain, Pulse, Velvet, Vinyl, Dusk + Studio | Built (WebGL2 canvas + DOM artwork treatment + scene typography + lyric style). Velvet and Dusk replaced Neon and Tide (Nov 2026) and keep their ids `neon` / `tide` so saved picks carry over |
| Frame = scene × seed × palette (FR-SC-02/03) | Built — seed from the track URI; palette extracted on device |
| Generated covers when art is missing (FR-SC-09) | Built — 9 seeded cover families; drop any image on the stage to test real art |
| Frame transition (FR-SC-05) | Built — shader morph outward from the artwork (1.4 s scene, 1.0 s same scene) + artwork morph |
| Pause → held still (FR-SC-07) | Built — scene clocks ease to a stop over 400 ms; Vinyl spins down, tonearm lifts |
| Beat-reactive Pulse (FR-SC-08) | Built — beat grid from tempo × playback position |
| §06 Scene engine: Auto / Pinned / Sequence / Shuffle, overrides, exclusions, variety boost | Built; rules in `src/core/config/scene-rules.json` (FR-SE-04); "Why this scene?" + debug overlay (FR-SE-05) |
| §07 Lyrics: LRC parser, sync model, Ribbon, Pane, Lyrics view, scene captions, interludes, Back to now, offset | Built |
| §08 Layouts: phone (compact), poster (medium), cinema (expanded) | Built — chosen by available width; preview each from Settings or keys 1–3 |
| §09 Gestures & Stage mode | Built — swipe art to skip, double-tap to save, swipe up for lyrics, long-press for scenes, pinch for Stage |
| §10 Settings | Built (scenes, lyrics, motion, display, shortcuts) |
| Home / Search / Library with coloured folders (Liked, Albums, Made by you, Saved, Artists) | Built (`src/browse/`) |
| Spotify sign-in (PKCE), library, search, in-app playback (Web Playback SDK), devices | Built (`src/spotify/`, `src/library/`) — needs your Client ID and Premium |
| Real lyrics (LRCLIB), genres (Spotify), tempo/mood (ReccoBeats), 30-day cache | Built (`src/library/enrich.ts`) |
| Cipher (desi hip-hop) and Monsoon (Hindi heartbreak) scenes, Devanagari type | Built |
| Morph transitions between frames (shader reveal + soft DOM dissolve) | Built |
| Beat sync: tempo grid, tap-to-sync, Listen mode (mic), intensity setting | Built |
| Installable PWA (manifest, icons from the official emblem, offline shell) | Built |
| Android App Remote bridge (React Native/Kotlin) | Not built — `PlayerSource` is the seam |

## Structure

```
src/browse/    Home, Search, Library, folders, mini player, island navigation
src/spotify/   PKCE auth, Web API client, LocalDevice (Web Playback SDK), SpotifyPlayer (PlayerSource)
src/library/   Catalog (Spotify or demo), track enrichment and caches
src/core/      Platform-free TypeScript (moves to the React Native app unchanged):
               seed, palette, scene engine, LRC parser, playback clock, lyric timing, LRCLIB client
src/render/    WebGL2 stage renderer, GLSL scene shaders, seeded covers, edge tracing
src/scenes/    Artwork treatments (layer 2) per scene
src/ui/        Controls, lyrics presentations, sheets, Stage mode
src/layouts/   Phone / Poster / Cinema / Stage
src/app/       State: player → clock → frame (artwork, palette, signals, choice, chrome colours)
docs/creative/ Art direction, motion language, generative philosophy, project record
```

The GLSL scenes use plain uniforms (`uPal[5]`, `uSeed`, `uArt`, `uBeat`…) so they port to
Skia `RuntimeEffect` (React Native) or AGSL (Compose) with minimal changes.

## Keyboard

Space play/pause · ←/→ seek 5 s · Shift+←/→ previous/next · L lyrics · P scenes · S stage ·
D debug · 0–3 preview device. Single-key shortcuts can be turned off in Settings.

## Credits

Fonts: Instrument Serif, Instrument Sans, JetBrains Mono, Archivo, Tilt Neon, Courier Prime,
Cormorant Garamond (SIL OFL, self-hosted via Fontsource). Simplex noise: Ashima Arts / Stefan
Gustavson (MIT). Triangle SDF: Inigo Quilez (MIT). Demo lyrics and covers are original to this
prototype.
