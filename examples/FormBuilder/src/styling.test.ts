/**
 * The renderer's styling contract, through the stylesheet a consumer's Tailwind build emits: the
 * app's `app.css` (Tailwind, then the renderer's `renderer.css`) built by Vite as the app builds it.
 *
 * - A utility Tailwind doesn't know emits nothing and styles nothing, silently: so every `fb-*`
 *   utility a source file spells must have a rule in the emitted CSS (a typo'd or unmapped theme
 *   name fails here, not in a browser).
 * - Rebranding is overriding `--fb-*` variables: the `fb-*` utilities must read them, never a
 *   literal, and dark mode must override every color the light theme sets.
 * - One styling system: no stylesheet beside the two, no hand-written `.fb-` class.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, type Rollup } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { browserConfig } from '../../vite.config.ts';

const app = fileURLToPath(new URL('..', import.meta.url));
const path = (relative: string): string => `${app}${relative}`;

/** Files under `folder`, relative to the app, skipping what is installed or built. */
function filesUnder(folder: string): readonly string[] {
  return readdirSync(path(folder), { withFileTypes: true }).flatMap((entry) => {
    const here = `${folder}/${entry.name}`;
    if (entry.isDirectory()) {
      return ['node_modules', 'build', 'dist'].includes(entry.name) ? [] : filesUnder(here);
    }
    return [here];
  });
}

/** What `app.css` emits, unminified so selectors stay as written. */
async function emittedCss(): Promise<string> {
  const output = await build({
    ...browserConfig,
    configFile: false,
    root: app,
    logLevel: 'silent',
    build: {
      write: false,
      cssMinify: false,
      rolldownOptions: { input: path('src/app.css') },
    },
  });
  const outputs = (Array.isArray(output) ? output : [output]) as Rollup.RollupOutput[];
  return outputs
    .flatMap((each) => each.output)
    .flatMap((chunk) => (chunk.type === 'asset' && chunk.fileName.endsWith('.css') ? [chunk] : []))
    .map((chunk) => String(chunk.source))
    .join('\n');
}

/** A class name as it is written in a selector. */
const selectorOf = (name: string): string => `.${name.replaceAll(/[^\w-]/gu, '\\$&')}`;

const styled = /\.(?:tsx?|css)$/u;
const tokenBreak = /[\s"'`{}]+/u;
const handWritten = /\.fb-[a-z]/u;
const notColor = /radius|shadow/u;

/** An `fb-*` utility: `bg-fb-accent/10`, `focus:ring-fb-danger/20`, `rounded-fb`. */
const fbUtility = /^(?:[\w-]+:)*[a-z]+(?:-[a-z]+)*-fb(?:-[a-z]+)*(?:\/\d+)?$/u;

/** Every `fb-*` utility the renderer's and the app's sources spell. */
function spelledFbUtilities(): ReadonlySet<string> {
  const sources = filesUnder('.').filter((file) => styled.test(file));
  return new Set(
    sources
      .filter((file) => !file.endsWith('.test.ts'))
      .flatMap((file) => readFileSync(path(file), 'utf8').split(tokenBreak))
      .filter((token) => fbUtility.test(token)),
  );
}

/** The declarations of the first rule whose selector list holds `selector`, as text. */
function declarationsOf(css: string, selector: string): string {
  const start = css.search(
    new RegExp(`${selector.replaceAll(/[\\/.]/gu, '\\$&')}(?=[\\s,{])`, 'u'),
  );
  return start < 0
    ? `no rule for ${selector}`
    : css.slice(css.indexOf('{', start), css.indexOf('}', start));
}

/** The `--fb-*` variables a block of `renderer.css` sets. */
function variablesOf(block: string): readonly string[] {
  return [...block.matchAll(/(?<name>--fb-[\w-]+)\s*:/gu)].map((match) => match.groups?.name ?? '');
}

describe('the renderer stylesheet a consumer builds', () => {
  let css = '';
  beforeAll(async () => {
    css = await emittedCss();
  }, longTestTimeout);

  it('has a rule for every fb-* utility the sources spell', () => {
    const spelled = [...spelledFbUtilities()];
    expect(spelled.length).toBeGreaterThan(20);
    const unstyled = spelled.filter((name) => !css.includes(selectorOf(name)));
    expect(unstyled, 'fb-* utilities Tailwind emitted nothing for').toEqual([]);
  });

  it('reads its colors and radius from --fb-* variables, so overriding them rebrands', () => {
    expect(declarationsOf(css, selectorOf('bg-fb-accent'))).toContain('var(--fb-accent)');
    expect(declarationsOf(css, selectorOf('text-fb-ink'))).toContain('var(--fb-ink)');
    expect(declarationsOf(css, selectorOf('rounded-fb'))).toContain('var(--fb-radius)');
  });

  it('keeps no hand-written fb- class beside the utilities', () => {
    expect(css).not.toMatch(handWritten);
    const stylesheets = filesUnder('.').filter((file) => file.endsWith('.css'));
    expect(stylesheets.sort()).toEqual(['./form-builder/renderer/renderer.css', './src/app.css']);
  });
});

describe('the renderer theme', () => {
  const theme = readFileSync(path('form-builder/renderer/renderer.css'), 'utf8');
  const block = (selector: string): string => {
    const start = theme.indexOf(`${selector} {`);
    return theme.slice(theme.indexOf('{', start), theme.indexOf('\n  }', start));
  };

  it('has dark values for every color the light theme sets', () => {
    const light = variablesOf(block(':root')).filter((name) => !notColor.test(name));
    const dark = variablesOf(block('.dark'));
    expect(light.length).toBeGreaterThan(5);
    expect(light.filter((name) => !dark.includes(name))).toEqual([]);
  });
});
