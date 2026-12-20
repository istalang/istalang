/**
 * The generated ista is committed (generate.ts): each file is what the generator writes from the
 * schemas now, and no generated file is left over from a component the catalog no longer holds. A
 * hand-written component's ista carries its schema's help as a generated one would.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GROUPS } from '../../components.ts';
import { componentComments, componentProps, generated, HEADER } from './generate.ts';
import { componentPlace } from './ista-spelling.ts';

const uikit = join(import.meta.dirname, '../..');

/** A hand-written component's ista, by where the catalog places it. */
const handWritten = Object.entries(GROUPS).flatMap(([group, components]) =>
  components
    .filter((component) => component.handWritten)
    .map((component) => ({
      component,
      text: readFileSync(join(uikit, componentPlace(group, component.name).path), 'utf8'),
    })),
);

/** Every ista module below uikit/ that opens as a generated one. */
const generatedOnDisk = () =>
  readdirSync(uikit, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.ista'))
    .filter((path) => readFileSync(join(uikit, path), 'utf8').startsWith(HEADER));

describe('the generated ista', () => {
  it.each(generated().map(({ path, text }) => [path, text]))(
    '%s is what its schema generates (npm run hosted-app:generate)',
    (path, text) => {
      expect(readFileSync(join(uikit, path), 'utf8')).toBe(text);
    },
  );

  it('has no file the generator no longer writes', () => {
    expect(generatedOnDisk().toSorted()).toEqual(
      generated()
        .map(({ path }) => path)
        .toSorted(),
    );
  });

  it.each(handWritten.map(({ component, text }) => [component.name, component, text] as const))(
    "hand-written %s carries its schema's help above its declarations",
    (name, component, text) => {
      const comments = componentComments(component, componentProps(component, new Map()).params);
      expect(text).toContain([...comments.constructor, 'fn '].join('\n'));
      expect(text).toContain([...comments.struct, `struct ${name}<`].join('\n'));
      for (const key of Object.keys(component.props)) {
        expect(text).toContain([...comments.field(key), `  ${key}: `].join('\n'));
      }
    },
  );
});
