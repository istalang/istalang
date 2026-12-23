/** The theme's hex colours are those of styles/theme.css, which writes them in oklch. */

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { docsTheme } from './shiki-theme.ts';

/** From cone responses to linear sRGB (Ottosson's Oklab, which CSS Color 4 takes `oklch()` from). */
const coneToRgb = [
  [4.076_741_662_1, -3.307_711_591_3, 0.230_969_929_2],
  [-1.268_438_004_6, 2.609_757_401_1, -0.341_319_396_5],
  [-0.004_196_086_3, -0.703_418_614_7, 1.707_614_701],
] as const;

function hexOf(lightness: number, chroma: number, hue: number): string {
  const angle = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(angle);
  const b = chroma * Math.sin(angle);
  const cones = [
    (lightness + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3,
    (lightness - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3,
    (lightness - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3,
  ];
  const channels = coneToRgb.map((row) => {
    const linear = row.reduce((sum, factor, at) => sum + factor * (cones[at] ?? 0), 0);
    const encoded = linear <= 0.003_130_8 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
    const byte = Math.round(Math.min(1, Math.max(0, encoded)) * 255);
    return byte.toString(16).padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

it('draws in colours of the site', () => {
  const css = readFileSync(new URL('../styles/theme.css', import.meta.url), 'utf8');
  const palette = Array.from(
    css.matchAll(/oklch\((?<lightness>[\d.]+) (?<chroma>[\d.]+) (?<hue>[\d.]+)\)/gu),
    ({ groups }) => hexOf(Number(groups?.lightness), Number(groups?.chroma), Number(groups?.hue)),
  );
  const drawn = JSON.stringify(docsTheme).match(/#[\da-f]{6}/gu) ?? [];
  expect(drawn).not.toEqual([]);
  expect(palette).toEqual(expect.arrayContaining(drawn));
});
