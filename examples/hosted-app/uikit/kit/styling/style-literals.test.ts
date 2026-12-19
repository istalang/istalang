/**
 * The kit's components carry no style literal (kit-design.md §2): no hex, rgb or hsl colour, none of
 * Tailwind's own palette (`slate-500`, `bg-white`), no pixel length and no font's name in a
 * component's React, which reads the page's tokens (styles/) through the theme's utilities instead.
 * A rule a machine checks, here over every component file and the platform's page.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stylingFiles } from './styling-files.test-kit.ts';

const LITERALS = [
  { what: 'a hex colour', pattern: /#[\da-f]{3,8}\b/giu },
  { what: 'an rgb or hsl colour', pattern: /\b(?:rgba?|hsla?)\(/giu },
  {
    what: "a colour of Tailwind's palette",
    pattern:
      /\b(?:bg|text|border|ring|outline|fill|stroke|accent|divide|from|to|via|shadow)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/gu,
  },
  { what: 'a pixel length', pattern: /\b\d+(?:\.\d+)?px\b/gu },
  {
    what: "a font's name",
    pattern: /\b(?:Inter|Playfair|Plex|Geist|Vazirmatn|Arial|Helvetica)\b/gu,
  },
];

/** Each style literal in `text`, as what it is and the text matched. */
const literalsIn = (text: string): readonly string[] =>
  LITERALS.flatMap(({ what, pattern }) =>
    [...text.matchAll(pattern)].map(([matched]) => `${what}: ${matched}`),
  );

describe("the kit's components", () => {
  it("finds a hex colour, Tailwind's palette, a pixel length and a font named in a component", () => {
    expect(
      literalsIn(
        '<p className="text-[#B42318] bg-slate-50 w-[12px]" style={{ fontFamily: "Inter" }} />',
      ),
    ).toEqual([
      'a hex colour: #B42318',
      "a colour of Tailwind's palette: bg-slate-50",
      'a pixel length: 12px',
      "a font's name: Inter",
    ]);
  });

  it.each(stylingFiles)('%s holds no style literal', (_, path) => {
    expect(literalsIn(readFileSync(path, 'utf8'))).toEqual([]);
  });
});
