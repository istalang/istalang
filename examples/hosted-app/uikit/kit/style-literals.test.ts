/**
 * The kit's components carry no style literal (kit-design.md §2): no hex, rgb or hsl colour, no
 * pixel length and no font's name in a component's React, which reads the page's tokens through the
 * theme's utilities instead. A rule a machine checks, here over every component file.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const uikit = join(import.meta.dirname, '..');

const LITERALS = [
  { what: 'a hex colour', pattern: /#[\da-f]{3,8}\b/giu },
  { what: 'an rgb or hsl colour', pattern: /\b(?:rgba?|hsla?)\(/giu },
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

const components = () =>
  readdirSync(uikit, { recursive: true, encoding: 'utf8' }).filter(
    (path) => path.endsWith('.tsx') && !path.endsWith('.test.tsx'),
  );

describe("the kit's components", () => {
  it('finds a hex colour, a pixel length and a font named in a component', () => {
    expect(
      literalsIn('<p className="text-[#B42318] w-[12px]" style={{ fontFamily: "Inter" }} />'),
    ).toEqual(['a hex colour: #B42318', 'a pixel length: 12px', "a font's name: Inter"]);
  });

  it.each(components())('%s holds no style literal', (path) => {
    expect(literalsIn(readFileSync(join(uikit, path), 'utf8'))).toEqual([]);
  });
});
