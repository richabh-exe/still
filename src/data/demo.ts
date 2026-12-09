/**
 * The demo reel. Fictional songs with original lyrics written for this
 * prototype (no third-party lyrics or artwork are bundled). Each track's
 * signals mirror what ReccoBeats / Last.fm / the Web API would return, so the
 * scene engine makes a real decision for it. Covers are seed-generated
 * (FR-SC-09), steered by a recipe so the extracted palette fits the song.
 */
import type { MoodSignals, Track } from '../core/types';

export type CoverFamily = 'orb' | 'bauhaus' | 'horizon' | 'print' | 'neon' | 'type' | 'label' | 'shore' | 'mic' | 'gully';

export interface CoverRecipe {
  family: CoverFamily;
  colors: string[];
  /** Optional word for typographic covers. */
  word?: string;
}

export interface DemoTrack extends Track {
  signals: Omit<MoodSignals, 'palette' | 'hour' | 'lyricDensity'>;
  cover: CoverRecipe;
  /** LRC text, plain text, or a marker for the other lyric states. */
  lyrics: { kind: 'lrc'; text: string } | { kind: 'plain'; text: string } | { kind: 'instrumental' } | { kind: 'none' };
  trackNumber: number;
}

/** Build LRC from [seconds, text] pairs. */
function lrc(rows: Array<[number, string]>): string {
  return rows
    .map(([t, text]) => {
      const m = Math.floor(t / 60);
      const s = t - m * 60;
      return `[${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}]${text}`;
    })
    .join('\n');
}

/** Beat-aligned seconds for a tempo. */
const beat = (bpm: number) => (n: number) => Math.round(((n * 60) / bpm) * 100) / 100;
const b126 = beat(126);

export const DEMO_TRACKS: DemoTrack[] = [
  {
    uri: 'spotify:track:3rEeLx0PjEcTm7aH1oNvQ4',
    name: 'Projector Light',
    artist: 'Halden Rue',
    album: 'Reel One',
    durationMs: 132_000,
    trackNumber: 1,
    signals: { tempo: 96, energy: 0.52, valence: 0.44, acousticness: 0.38, instrumentalness: 0.02, tags: ['alternative'], releaseYear: 2019 },
    cover: { family: 'orb', colors: ['#14101a', '#e2502c', '#5a2a86', '#f3b26b'] },
    lyrics: {
      kind: 'lrc',
      text: lrc([
        [0, ''],
        [9.0, 'we were running out of reasons'],
        [13.2, 'and the city kept its lights on'],
        [17.6, 'for the ones who stayed awake'],
        [22.0, 'I could hear you through the static'],
        [26.5, 'calling out a name'],
        [30.0, 'like it was mine'],
        [36.0, 'hold the frame a little longer'],
        [40.5, 'let the reel run out of film'],
        [45.0, 'every light that ever found us'],
        [49.5, 'is burning somewhere still'],
        [55.0, ''],
        [66.0, 'and the evening went on'],
        [70.5, 'without asking where we’d been'],
        [75.0, 'two shadows on the wall'],
        [79.0, 'and the hum of the machine'],
        [84.0, 'we were running out of reasons'],
        [88.5, 'and the city kept its lights on'],
        [93.0, 'for the ones who stayed awake'],
        [98.0, 'for the ones who stayed'],
        [104.0, ''],
      ]),
    },
  },
  {
    uri: 'spotify:track:6pLmV0gN2sXeYq8RcB1dTz',
    name: 'Soft Machinery',
    artist: 'Ivy Lune',
    album: 'Pastel Hours',
    durationMs: 104_000,
    trackNumber: 3,
    signals: { tempo: 92, energy: 0.36, valence: 0.74, acousticness: 0.58, instrumentalness: 0.01, tags: ['dream pop', 'chill', 'bedroom pop'], releaseYear: 2023 },
    cover: { family: 'horizon', colors: ['#f6c9d6', '#c3b1f2', '#ffd9b0', '#e78fb3', '#fff4ea'] },
    lyrics: {
      kind: 'lrc',
      text: lrc([
        [6.0, 'slow light on the window'],
        [10.5, 'you hum the morning into shape'],
        [15.0, 'the kettle and the radio'],
        [19.0, 'agreeing on a key'],
        [24.0, 'nothing here is in a hurry'],
        [28.5, 'nothing here is keeping time'],
        [33.0, 'we’re the soft machinery'],
        [37.5, 'turning over, turning over'],
        [44.0, 'pink noise in the curtains'],
        [48.5, 'a cloud that couldn’t choose a shape'],
        [53.0, 'I fold the day in half again'],
        [57.5, 'and keep the warmer side'],
        [64.0, 'nothing here is in a hurry'],
        [68.5, 'nothing here is keeping time'],
        [73.0, 'we’re the soft machinery'],
        [77.5, 'turning over'],
        [82.0, 'turning over'],
        [88.0, ''],
      ]),
    },
  },
  {
    uri: 'spotify:track:1kQwZr7cHx3VbN5mPa0sLe',
    name: 'Margins',
    artist: 'Sable Okoro',
    album: 'Issue 04',
    durationMs: 82_000,
    trackNumber: 7,
    signals: { tempo: 92, energy: 0.58, valence: 0.5, acousticness: 0.22, instrumentalness: 0, tags: ['rap', 'spoken word'], releaseYear: 2022 },
    cover: { family: 'type', colors: ['#f1ece1', '#1c1a17', '#d23a20', '#9b958a'], word: 'M' },
    lyrics: {
      kind: 'lrc',
      text: lrc([
        [4.0, 'you were the summer I kept'],
        [6.6, 'folded in the back of a notebook'],
        [9.2, 'under a list of the things I regret'],
        [11.8, 'and a number nobody took'],
        [14.4, 'I write in the margins'],
        [17.0, 'cause the middle’s for the rent'],
        [19.6, 'the middle’s for the bills'],
        [22.2, 'the edges are where I went'],
        [24.8, 'ink on my knuckles'],
        [27.4, 'coffee on the draft'],
        [30.0, 'every second verse'],
        [32.6, 'is a letter I don’t send back'],
        [35.2, 'so read me in the margins'],
        [37.8, 'read me in the gaps'],
        [40.4, 'I was never in the headline'],
        [43.0, 'I was always in the maps'],
        [45.6, 'the little roads'],
        [48.2, 'the ones that bend'],
        [50.8, 'the footnote with your name in it'],
        [53.4, 'that I wrote in again'],
        [56.0, 'you were the summer I kept'],
        [58.6, 'you were the summer'],
        [61.2, 'I kept'],
        [66.0, ''],
      ]),
    },
  },
  {
    uri: 'spotify:track:4vGx9TqJ2hRmW1nZs6YcPd',
    name: 'Velocity Garden',
    artist: 'KOVA',
    album: 'Night Shift Ritual',
    durationMs: 98_000,
    trackNumber: 2,
    signals: { tempo: 126, energy: 0.93, valence: 0.62, acousticness: 0.03, instrumentalness: 0.3, tags: ['house', 'electronic', 'dance'], releaseYear: 2025 },
    cover: { family: 'bauhaus', colors: ['#2130ff', '#d9ff3c', '#0b0b2a', '#ffffff'] },
    lyrics: {
      kind: 'lrc',
      text: lrc([
        [b126(16), 'lights up'],
        [b126(24), 'hands up'],
        [b126(32), 'feel the floor come alive'],
        [b126(48), 'velocity'],
        [b126(56), 'velocity garden'],
        [b126(64), 'bloom in the dark'],
        [b126(72), ''],
        [b126(112), 'lights up'],
        [b126(120), 'hands up'],
        [b126(128), 'we don’t stop at the edge of the night'],
        [b126(144), 'velocity'],
        [b126(152), 'velocity garden'],
        [b126(160), 'bloom in the dark'],
        [b126(168), 'bloom in the dark'],
        [b126(180), ''],
      ]),
    },
  },
  {
    uri: 'spotify:track:2gLyK8tWq0NdRv7cZxHm4B',
    name: 'Gali Se Mic Tak',
    artist: 'Kaafila',
    album: 'Nukkad Tapes',
    durationMs: 64_000,
    trackNumber: 3,
    signals: { tempo: 92, energy: 0.78, valence: 0.55, acousticness: 0.1, instrumentalness: 0, tags: ['desi hip hop', 'hindi hip hop'], releaseYear: 2025 },
    cover: { family: 'gully', colors: ['#24211f', '#f5c518', '#121110', '#e8e0cf', '#e0452b'], word: 'गली' },
    lyrics: {
      kind: 'lrc',
      text: lrc([
        [6.0, 'mic pe aaya, gali ka naam leke'],
        [8.6, 'maa ki dua aur sapne kaam leke'],
        [11.2, 'raat bhar likha, subah tak jaage'],
        [13.8, 'jo hanste the kal, aaj woh peeche bhaage'],
        [16.4, 'beat pe dhadkan, rhyme mein jaan'],
        [19.0, 'chhota sa kamra, bada armaan'],
        [21.6, 'local train mein likhe the bars'],
        [24.2, 'aaj wahi bars ban gaye stars'],
        [27.0, ''],
        [33.0, 'yeh cipher hai, ghera hai apna'],
        [35.6, 'har ek awaaz mein sach hai, sapna'],
        [38.2, 'naam nahi chahiye, kaam bolega'],
        [40.8, 'waqt aayega, waqt sab tolega'],
        [43.4, 'गली से माइक तक'],
        [45.6, 'गली से माइक तक'],
        [47.8, 'har ek pal yahan, har ek din tak'],
        [53.0, ''],
      ]),
    },
  },
  {
    uri: 'spotify:track:5mQwR3tYp8LkVb2nXcJ7dE',
    name: 'Baarish Ke Baad',
    artist: 'Meher Saaz',
    album: 'Khidki',
    durationMs: 72_000,
    trackNumber: 1,
    signals: { tempo: 74, energy: 0.3, valence: 0.18, acousticness: 0.62, instrumentalness: 0.01, tags: ['hindi indie', 'sad'], releaseYear: 2024 },
    cover: { family: 'orb', colors: ['#0b1020', '#f2a65a', '#3f6fd8', '#c9d6f0'] },
    lyrics: {
      kind: 'lrc',
      text: lrc([
        [10.0, 'तुम चले गए, बारिश रह गई'],
        [15.0, 'खिड़की पे बूंदें बातें कह गईं'],
        [20.0, 'चाय ठंडी है, शाम भी ख़ाली'],
        [25.0, 'तेरी हँसी की आदत जो डाली'],
        [31.0, ''],
        [40.0, 'हर गली में तेरा नाम लिखा है'],
        [45.0, 'भीगे काग़ज़ पे धुँधला सा दिखा है'],
        [50.0, 'मैं रुका हूँ वहीं, जहाँ तुम थे'],
        [55.0, 'बारिश के बाद भी हम गुम थे'],
        [61.0, ''],
      ]),
    },
  },
  {
    uri: 'spotify:track:7hYb3KcN0pWq5sDf2LxRtM',
    name: 'Sodium Lights',
    artist: 'Marlo Vance',
    album: 'Late Night',
    durationMs: 96_000,
    trackNumber: 5,
    signals: { tempo: 88, energy: 0.62, valence: 0.36, acousticness: 0.08, instrumentalness: 0.02, tags: ['hip-hop', 'synthwave'], releaseYear: 2024 },
    cover: { family: 'neon', colors: ['#07060d', '#ff2bd6', '#2be8ff', '#3a0d5e'] },
    lyrics: {
      kind: 'lrc',
      text: lrc([
        [8.0, 'late night, sodium lights'],
        [12.0, 'city humming in a minor key'],
        [16.0, 'I got the window down'],
        [19.5, 'and the whole town talking back to me'],
        [24.0, 'pink on the puddles'],
        [27.0, 'blue on the bridge'],
        [30.0, 'every sign’s a promise'],
        [33.5, 'that it never really gives'],
        [38.0, 'late night, late night'],
        [42.0, 'keep the motor running warm'],
        [46.0, 'late night, late night'],
        [50.0, 'we were made for after hours'],
        [56.0, ''],
        [62.0, 'I don’t need the morning'],
        [65.5, 'I got everything that glows'],
        [69.0, 'you can keep the sunrise'],
        [72.5, 'I’ll be driving with the radio'],
        [77.0, 'late night, sodium lights'],
        [82.0, ''],
      ]),
    },
  },
  {
    uri: 'spotify:track:2bNw8LmQ4tZv1xCp7HrKeA',
    name: 'Blue Hour Standard',
    artist: 'The Ellery Moss Quartet',
    album: 'Live at the Corner Room',
    durationMs: 116_000,
    trackNumber: 4,
    signals: { tempo: 72, energy: 0.34, valence: 0.46, acousticness: 0.91, instrumentalness: 0.12, tags: ['jazz', 'soul'], releaseYear: 1962 },
    cover: { family: 'label', colors: ['#1d2a4d', '#e8b33a', '#f1e6cf', '#7d2c22'] },
    lyrics: {
      kind: 'lrc',
      text: lrc([
        [14.0, 'the band was packing up their blue'],
        [19.0, 'the bartender counting change'],
        [24.0, 'and I was saving one more song'],
        [29.0, 'for a love that never came'],
        [36.0, 'so play it slow, piano man'],
        [41.0, 'the hour’s turning blue'],
        [46.0, 'there’s a standard in my pocket'],
        [51.0, 'that was written just for two'],
        [57.0, ''],
        [80.0, 'the city’s in its overcoat'],
        [85.0, 'the river’s in its bed'],
        [90.0, 'and every word I meant to say'],
        [95.0, 'the trumpet said instead'],
        [101.0, ''],
      ]),
    },
  },
  {
    uri: 'spotify:track:5cTr1VhB9mXo3qLe0WnZgS',
    name: 'The Long Field',
    artist: 'Wren Ashby',
    album: 'Kitchen Recordings',
    durationMs: 100_000,
    trackNumber: 6,
    signals: { tempo: 84, energy: 0.3, valence: 0.4, acousticness: 0.88, instrumentalness: 0.03, tags: ['folk', 'singer-songwriter', 'indie'], releaseYear: 2011 },
    cover: { family: 'print', colors: ['#2a2724', '#b9ae9c', '#6f665a', '#e9e1d2'] },
    lyrics: {
      kind: 'lrc',
      text: lrc([
        [11.0, 'my father kept a radio'],
        [15.5, 'on the sill above the sink'],
        [20.0, 'it only played the weather'],
        [24.5, 'and the hymns he didn’t sing'],
        [31.0, 'and the evening went on'],
        [35.5, 'like a field you can’t see over'],
        [40.0, 'I walked it every summer'],
        [44.5, 'till the summer walked me home'],
        [50.0, ''],
        [60.0, 'there’s a photograph of us'],
        [64.5, 'where the light came in too strong'],
        [69.0, 'half of you is just a halo'],
        [73.5, 'and I’ve loved that half so long'],
        [80.0, 'and the evening went on'],
        [84.5, 'and the evening went on'],
        [90.0, ''],
      ]),
    },
  },
  {
    uri: 'spotify:track:0mWs6KdP3yQn8vRt1JbLhC',
    name: 'Low Tide Hymn',
    artist: 'Saltmarsh Ensemble',
    album: 'Coastal Studies',
    durationMs: 92_000,
    trackNumber: 1,
    signals: { tempo: 66, energy: 0.16, valence: 0.22, acousticness: 0.82, instrumentalness: 0.94, tags: ['ambient', 'piano', 'neoclassical'], releaseYear: 2020 },
    cover: { family: 'shore', colors: ['#0f3a4a', '#4f9bae', '#e7d3a8', '#a7d4d2', '#13202b'] },
    lyrics: { kind: 'instrumental' },
  },
  {
    uri: 'spotify:track:3fJq7NcW2xVz9kLp4TrBmE',
    name: 'Glass Orchard',
    artist: 'Pallas & the Quiet',
    album: 'Orchard Songs',
    durationMs: 88_000,
    trackNumber: 2,
    signals: { tempo: 104, energy: 0.48, valence: 0.55, acousticness: 0.4, instrumentalness: 0.02, tags: ['indie pop'], releaseYear: 2018 },
    cover: { family: 'orb', colors: ['#0e2a24', '#5ad1a0', '#f2e86d', '#123c55'] },
    lyrics: {
      kind: 'plain',
      text: [
        'there’s an orchard made of glass',
        'where the apples ring like bells',
        'you can’t pick a single one',
        'without breaking something else',
        '',
        'so we stand between the rows',
        'and we listen to it grow',
        'every branch a little louder',
        'every root a little slow',
      ].join('\n'),
    },
  },
  {
    uri: 'spotify:episode:6tLc0QmZ8rVb2yNx5HdWkP',
    name: 'Ep. 12 — The single frame',
    artist: 'Frame Rate',
    album: 'Frame Rate',
    durationMs: 24 * 60_000 + 18_000,
    trackNumber: 12,
    isEpisode: true,
    signals: { isEpisode: true },
    cover: { family: 'mic', colors: ['#17161b', '#ff4d2e', '#f3efe6'] },
    lyrics: { kind: 'none' },
  },
];
