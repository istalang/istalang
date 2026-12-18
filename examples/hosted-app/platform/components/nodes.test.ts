/**
 * A drawing as the component format has it, its nodes by path: the text it reads as, its nodes in
 * path order with indices compared as numbers, and the tree its paths make.
 */

import { describe, expect, it } from 'vitest';
import { childPaths, type Node, nodesOf, textOf } from './nodes.ts';

const text = (markdown: string): Node => ({ _type: 'Text', markdown });

const drawn = (nodes: readonly (readonly [string, Node])[]) => Object.fromEntries(nodes);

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

  it('reads an input as its label and value, with its errors', () => {
    const days: Node = {
      _type: 'NumberField',
      label: 'Days',
      value: 30,
      errors: ['At most 26'],
      min: null,
      max: 26,
    };
    expect(textOf(drawn([['/0', days]]))).toBe('Days=30 (At most 26)');
  });

  it('reads a closed view as closed', () => {
    expect(textOf(drawn([['', { _type: 'Closed' }]]))).toBe('(closed)');
  });
});

describe("a drawing's tree", () => {
  it("gives each node's children, one segment below it, in index order", () => {
    const tree = childPaths(
      nodesOf(
        drawn([
          ['', { _type: 'Column' }],
          ['/10', text('ten')],
          ['/2', { _type: 'Row' }],
          ['/2/0', text('in the row')],
        ]),
      ),
    );
    expect(Object.fromEntries(tree)).toEqual({ '': ['/2', '/10'], '/2': ['/2/0'] });
  });
});
