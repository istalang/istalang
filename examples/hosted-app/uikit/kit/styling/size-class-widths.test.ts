/**
 * The widths the help text quotes (size-class.ts) are the ones the stylesheets set: the kit's size
 * classes (styles/kit.css) and Tailwind's `sm` breakpoint, which CSS declares and TS can't import.
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REGULAR_FROM, SMALL_WINDOW, WIDE_FROM } from './size-class.ts';

const require = createRequire(import.meta.url);

/** The value `css` declares for the custom property `name`. */
const declared = (css: string, name: string) =>
  new RegExp(`${name}:\\s*([^;]+);`, 'u').exec(css)?.[1]?.trim();

describe('the widths the help quotes', () => {
  const kit = readFileSync(join(import.meta.dirname, '../../styles/kit.css'), 'utf8');

  it('are the size classes kit.css sets', () => {
    expect(declared(kit, '--container-regular')).toBe(`${REGULAR_FROM}px`);
    expect(declared(kit, '--container-wide')).toBe(`${WIDE_FROM}px`);
  });

  it("are Tailwind's sm breakpoint", () => {
    const theme = readFileSync(require.resolve('tailwindcss/theme.css'), 'utf8');
    expect(declared(theme, '--breakpoint-sm')).toBe(`${SMALL_WINDOW / 16}rem`);
  });
});
