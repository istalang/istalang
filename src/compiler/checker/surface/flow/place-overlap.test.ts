/**
 * Whether two places overlap (place-overlap.ts): by path from one root, and through handles that
 * may be one.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type MayAlias,
  type Overlap,
  type OverlapPath,
  type OverlapStep,
  overlaps,
} from './place-overlap.ts';

/** Where a place's text splits into steps: before each `.`, `[]` and `->`. */
const stepBoundary = /(?=\.|\[\]|->)/u;

/** A place written `x.a[]->b`: a root, then `.name`, `[]` for an element and `->` for a handle. */
function place(text: string): OverlapPath<string> {
  const [root = '', ...rest] = text.split(stepBoundary);
  const steps = rest.flatMap((token): OverlapStep[] => {
    if (token === '[]') {
      return [{ kind: 'element' }];
    }
    if (token.startsWith('->')) {
      const name = token.slice(2);
      return name === '' ? [{ kind: 'behind' }] : [{ kind: 'behind' }, { kind: 'named', name }];
    }
    return [{ kind: 'named', name: token.slice(1) }];
  });
  return { root, steps };
}

const apart: MayAlias<string> = () => false;
const anyHandle: MayAlias<string> = () => true;

function overlapOf(first: string, second: string, mayAlias = apart): Overlap {
  return overlaps(place(first), place(second), mayAlias);
}

describe('overlaps', () => {
  it('finds a place surely overlapping itself and its parts', () => {
    expect(overlapOf('p', 'p')).toBe('must');
    expect(overlapOf('p', 'p.a.b')).toBe('must');
    expect(overlapOf('x->', 'x->a')).toBe('must');
  });

  it('keeps sibling fields apart', () => {
    expect(overlapOf('p.a', 'p.b')).toBe('none');
    expect(overlapOf('p.a.c', 'p.b.c')).toBe('none');
  });

  it('finds elements maybe overlapping, whatever their keys', () => {
    expect(overlapOf('a[]', 'a[]')).toBe('may');
    expect(overlapOf('a[]', 'a[].x')).toBe('may');
    expect(overlapOf('a', 'a[].x')).toBe('must');
    expect(overlapOf('a[].x', 'a[].y')).toBe('none');
  });

  it('keeps a holder apart from the state behind its handle', () => {
    expect(overlapOf('x', 'x->a')).toBe('none');
    expect(overlapOf('p.h', 'p.h->a')).toBe('none');
  });

  it('keeps distinct roots apart unless their handles may be one', () => {
    expect(overlapOf('u->cart', 'w->cart')).toBe('none');
    expect(overlapOf('u->cart', 'w->cart', anyHandle)).toBe('may');
    expect(overlapOf('u->cart', 'w->user', anyHandle)).toBe('none');
    expect(overlapOf('x->a->c', 'x->b->c', anyHandle)).toBe('may');
  });

  it('is symmetric', () => {
    const token = fc.constantFrom('.a', '.b', '[]', '->');
    const text = fc.tuple(fc.constantFrom('x', 'y'), fc.array(token, { maxLength: 4 }));
    fc.assert(
      fc.property(text, text, fc.boolean(), ([root, steps], [otherRoot, otherSteps], alias) => {
        const first = root + steps.join('');
        const second = otherRoot + otherSteps.join('');
        const mayAlias = alias ? anyHandle : apart;
        expect(overlapOf(first, second, mayAlias)).toBe(overlapOf(second, first, mayAlias));
      }),
    );
  });
});
