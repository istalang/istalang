/**
 * The types make every component, prop, variant and field carry a help string, but an empty or
 * placeholder one satisfies them: each help of the catalog (components.ts) is real prose, a whole
 * sentence, and a component's props are exactly those its help lines.
 */

import { describe, expect, it } from 'vitest';
import { COMPONENTS, EXTERNS, TYPES } from '../../components.ts';
import { istaNames } from '../ista-types.ts';

/** Under it, a line says nothing (the shortest real one is "Who, by id."). */
const STUB = 10;
const PLACEHOLDER = /\b(?:TODO|TBD|FIXME|XXX|lorem)\b/iu;

/** Why `text` is no help, if it isn't. */
function flaw(text: unknown): string | undefined {
  if (typeof text !== 'string' || text.trim().length < STUB) {
    return 'a stub';
  }
  if (text !== text.trim()) {
    return 'padded with whitespace';
  }
  if (PLACEHOLDER.test(text)) {
    return 'a placeholder';
  }
  return undefined;
}

/** Each help line of the catalog as `[where, text]`. */
const lines: readonly (readonly [string, unknown])[] = [
  ...COMPONENTS.flatMap(({ name, doc }) => [
    [`${name}.shows`, doc.shows] as const,
    [`${name}.behaves`, doc.behaves] as const,
    [`${name}.use`, doc.use] as const,
    ...(doc.notes === undefined ? [] : [[`${name}.notes`, doc.notes] as const]),
    ...Object.entries(doc.props).map(([key, line]) => [`${name}.${key}`, line] as const),
  ]),
  ...Object.values(TYPES)
    .flat()
    .flatMap((schema) => {
      const named = istaNames.get(schema);
      if (named === undefined || (named.kind !== 'enum' && named.kind !== 'struct')) {
        throw new Error('a catalogued type is no kit enum or struct');
      }
      return [
        [`${named.name}`, named.doc.about] as const,
        ...Object.entries(named.doc.members).map(
          ([key, line]) => [`${named.name}.${key}`, line] as const,
        ),
      ];
    }),
  ...Object.values(EXTERNS)
    .flat()
    .map(({ name, doc }) => [name, doc] as const),
];

describe("the kit's help", () => {
  it('covers every component, type and extern, not a few', () => {
    expect(COMPONENTS.length).toBeGreaterThan(50);
    expect(lines.length).toBeGreaterThan(500);
  });

  it.each(COMPONENTS.map((component) => [component.name, component] as const))(
    "lines exactly %s's props",
    (_name, { props, doc }) => {
      expect(new Set(Object.keys(doc.props))).toEqual(new Set(Object.keys(props)));
    },
  );

  it('has no stub, padded or placeholder line', () => {
    const flawed = lines.flatMap(([where, text]) => {
      const why = flaw(text);
      return why === undefined ? [] : [`${where}: ${why}`];
    });
    expect(flawed).toEqual([]);
  });
});
