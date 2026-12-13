/**
 * Where a place is written (§7.3, §10.2): an element of an `Array` or a `Map` is a place of its own,
 * written where it is; any other container's element is written into the element as it stands when
 * the write happens, read anew then, so what changed another part meanwhile stays.
 */

import { describe, expect, it } from 'vitest';
import type { FlowFunction } from '../../../surface/flow/flow-ir.ts';
import { subjectFlow } from './flow.test-kit.ts';

/** The accessors `flow` calls, by name, in block order. */
function accessorsCalledIn(flow: FlowFunction): readonly string[] {
  return flow.blocks.flatMap(({ operations }) =>
    operations.flatMap((operation) => {
      const name = operation.op === 'call' ? operation.call.function.name.text : undefined;
      return name === 'op_index' || name === 'op_setIndex' ? [name] : [];
    }),
  );
}

/** The parts of each place `flow` writes, by kind. */
function writtenPaths(flow: FlowFunction): readonly (readonly string[])[] {
  return flow.blocks.flatMap(({ operations }) =>
    operations.flatMap((operation) =>
      operation.op === 'write' ? [operation.place.path.map(({ part }) => part.kind)] : [],
    ),
  );
}

const grid = [
  'struct Row { x: Int }',
  'struct Grid { rows: Array<Row> }',
  'fn op_index(self: Grid, key: Int) -> Row: self.rows[key]',
  'fn op_setIndex(self: &Grid, key: Int, value: Row): self.rows[key] = value',
];

describe("a place's flow", () => {
  it("writes a part of an Array's element where it is, through no accessor", () => {
    const flow = subjectFlow('let xs = [Point{x: 0, y: 0}]\nxs[0].x += 1');
    expect(accessorsCalledIn(flow)).toEqual([]);
    expect(writtenPaths(flow)).toEqual([['element', 'step']]);
  });

  it("reads another container's element where entered, and anew where a part of it is written", () => {
    const flow = subjectFlow('let g = Grid{rows: [Row{x: 0}]}\ng[0].x += 1', grid);
    expect(accessorsCalledIn(flow)).toEqual(['op_index', 'op_index', 'op_setIndex']);
  });

  it('writes an element an assignment ends at with op_setIndex alone', () => {
    const flow = subjectFlow('let m = ["a": 1]\nm["b"] = 2');
    expect(accessorsCalledIn(flow)).toEqual(['op_setIndex']);
  });
});
