/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** still's own Spotify app (Client ID), baked in at build time. Optional. */
  readonly VITE_SPOTIFY_CLIENT_ID?: string;
}

/** True in the Windows desktop build (`vite --mode desktop`), false on the web. */
declare const __STILL_DESKTOP__: boolean;
