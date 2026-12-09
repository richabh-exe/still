import { describe, expect, it } from 'vitest';

const sheets = Object.entries(import.meta.glob<string>('./*.css', { query: '?raw', import: 'default', eager: true }));

describe('stylesheets', () => {
  // The production minifier adds vendor prefixes itself. A hand-written
  // -webkit-backdrop-filter makes it keep only the prefixed copy, which Chrome
  // ignores: every frosted surface (lyrics view, chips, nav) lost its blur on Android.
  it.each(sheets)('%s leaves backdrop-filter prefixing to the build', (_file, css) => {
    expect(css).not.toMatch(/-webkit-backdrop-filter/);
  });
});
