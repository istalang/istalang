/**
 * A drawing as patches leave it: a node replaced at its path, a hidden one gone with its subtree,
 * and the text it reads as, its nodes in path order with indices compared as numbers.
 */

import { describe, expect, it } from 'vitest';
import { applyPatch, type Drawing } from '../../bridge/client/drawing.ts';
import { childPaths, type Node, textOf } from './nodes.ts';

const text = (markdown: string): Node => ({ _type: 'Text', markdown });

const drawn = (patches: readonly (readonly [string, Node | { readonly _type: 'Hidden' }])[]) => {
  const drawing: Drawing = new Map();
  for (const [path, node] of patches) {
    applyPatch(drawing, { path, node });
  }
  return drawing;
};

describe('a drawing', () => {
  it('reads its nodes in path order, indices as numbers', () => {
    const drawing = drawn([
      ['', { _type: 'Card', title: 'Leave' }],
      ['/10', text('ten')],
      ['/2', text('two')],
      ['/2/0', { _type: 'Button', label: 'Send', tone: { _type: 'Neutral' }, checks: true }],
    ]);
    expect(textOf(drawing)).toBe('# Leave | two | <Send> | ten');
  });

  it('replaces a node at its path, and loses a hidden one with its subtree', () => {
    const drawing = drawn([
      ['/0', { _type: 'Section', title: null }],
      ['/0/0', text('inside')],
      ['/01', text('beside')],
      ['/1', text('before')],
      ['/1', text('after')],
      ['/0', { _type: 'Hidden' }],
    ]);
    expect([...drawing.keys()]).toEqual(['/01', '/1']);
    expect(textOf(drawing)).toBe('beside | after');
  });

  it('reads an input as its label and value, with its errors', () => {
    const days: Node = {
      _type: 'NumberField',
      key: 'request',
      path: 'days',
      syncMs: 2000n,
      label: 'Days',
      value: 30n,
      errors: ['At most 26'],
      min: null,
      max: 26n,
    };
    expect(textOf(drawn([['/0', days]]))).toBe('Days=30 (At most 26)');
  });
});

describe("a drawing's tree", () => {
  it("gives each node's children, one segment below it, in index order", () => {
    const tree = childPaths(
      drawn([
        ['', { _type: 'Column' }],
        ['/10', text('ten')],
        ['/2', { _type: 'Row' }],
        ['/2/0', text('in the row')],
      ]),
    );
    expect(Object.fromEntries(tree)).toEqual({ '': ['/2', '/10'], '/2': ['/2/0'] });
  });
});
