/** A small, consistent line-icon set: 24 px grid, 1.6 px strokes, round joins. */
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };

const Svg = ({ size = 24, children, ...rest }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
    {children}
  </svg>
);

/** Play ↔ pause morph: two halves whose paths transition (Chromium/Firefox); others swap. */
export const PlayPause = ({ playing, ...p }: P & { playing: boolean }) => (
  <Svg {...p} stroke="none" fill="currentColor" className={`pp ${playing ? 'is-playing' : ''}`}>
    <path className="pp-a" d={playing ? 'M6.5 4.5 L10 4.5 L10 19.5 L6.5 19.5 Z' : 'M7 4 L12.5 7.4 L12.5 16.6 L7 20 Z'} />
    <path className="pp-b" d={playing ? 'M14 4.5 L17.5 4.5 L17.5 19.5 L14 19.5 Z' : 'M12.5 7.4 L19.5 12 L19.5 12 L12.5 16.6 Z'} />
  </Svg>
);

export const Prev = (p: P) => (
  <Svg {...p}>
    <path d="M18 5.5 9.5 12 18 18.5Z" fill="currentColor" />
    <path d="M6.5 5.5v13" strokeWidth={2} />
  </Svg>
);
export const Next = (p: P) => (
  <Svg {...p}>
    <path d="M6 5.5 14.5 12 6 18.5Z" fill="currentColor" />
    <path d="M17.5 5.5v13" strokeWidth={2} />
  </Svg>
);
export const Shuffle = (p: P) => (
  <Svg {...p}>
    <path d="M3.5 7h3.2c2 0 3.2 1 4.3 2.7l2 3.3c1.1 1.8 2.3 2.8 4.3 2.8h3.2" />
    <path d="M3.5 17h3.2c1.4 0 2.4-.5 3.2-1.4M14 8.4c.8-.9 1.8-1.4 3.2-1.4h3.3" />
    <path d="m18 4.5 2.5 2.5-2.5 2.5M18 14.5l2.5 2.5-2.5 2.5" />
  </Svg>
);
export const Repeat = ({ one, ...p }: P & { one?: boolean }) => (
  <Svg {...p}>
    <path d="M4.5 11V9.5a3 3 0 0 1 3-3h11M15.5 3.5l3 3-3 3M19.5 13v1.5a3 3 0 0 1-3 3h-11M8.5 20.5l-3-3 3-3" />
    {one && <path d="M11.2 10.6 12.4 9.8v4.6" strokeWidth={1.4} />}
  </Svg>
);
export const Heart = ({ filled, ...p }: P & { filled?: boolean }) => (
  <Svg {...p}>
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z" fill={filled ? 'currentColor' : 'none'} />
  </Svg>
);
export const Chevron = (p: P) => (
  <Svg {...p}>
    <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
  </Svg>
);
export const More = (p: P) => (
  <Svg {...p} fill="currentColor" stroke="none">
    <circle cx="5.5" cy="12" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="18.5" cy="12" r="1.6" />
  </Svg>
);
export const LyricsIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4.5 6.5h15M4.5 11h10M4.5 15.5h12.5M4.5 20h7" />
  </Svg>
);
export const Expand = (p: P) => (
  <Svg {...p}>
    <path d="M14 4.5h5.5V10M10 19.5H4.5V14M19.5 4.5 13.5 10.5M4.5 19.5l6-6" />
  </Svg>
);
export const Close = (p: P) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);
export const Back15 = (p: P) => (
  <Svg {...p}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" />
    <path d="M4.5 4.5V9H9" />
    <text x="12" y="15.4" fontSize="7" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="var(--font-sans)" fontWeight="600">15</text>
  </Svg>
);
export const Fwd15 = (p: P) => (
  <Svg {...p}>
    <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9" />
    <path d="M19.5 4.5V9H15" />
    <text x="12" y="15.4" fontSize="7" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="var(--font-sans)" fontWeight="600">15</text>
  </Svg>
);
/** A window with a small frame in its corner: the mini player. */
export const MiniIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="5" width="17" height="14" rx="1.5" />
    <rect x="12" y="12" width="6" height="4.5" rx="0.8" fill="currentColor" stroke="none" />
  </Svg>
);
export const StageIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="5" width="17" height="12" rx="1.5" />
    <path d="M8.5 20h7M12 17v3" />
  </Svg>
);
export const ImageIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <circle cx="9" cy="9.5" r="1.8" />
    <path d="m20.5 15.5-5-5-9 9" />
  </Svg>
);
/** The still. emblem from public/brand/still-logo-v1.png: a widescreen frame holding a pause. */
export const Emblem = ({ size = 28, ...p }: P) => (
  <svg width={size} height={(size * 408) / 663} viewBox="0 0 663 408" aria-hidden="true" focusable="false" {...p}>
    <path fill="currentColor" fillRule="evenodd" d="M0 0h663v408H0z M68 59v292h527V59z" />
    <rect x="232" y="114" width="73" height="182" fill="currentColor" />
    <rect x="358" y="114" width="72" height="182" fill="currentColor" />
  </svg>
);

export const Speaker = (p: P) => (
  <Svg {...p}>
    <rect x="6.5" y="3.5" width="11" height="17" rx="2" />
    <circle cx="12" cy="14" r="3" />
    <circle cx="12" cy="7.5" r="0.8" fill="currentColor" />
  </Svg>
);
