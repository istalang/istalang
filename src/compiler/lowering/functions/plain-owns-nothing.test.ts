/**
 * Plain values own nothing (design.md § Plain values): over a program mixing plain and counted
 * locals, no instruction of any code entry lets go of a register whose type's lifetime is plain, and
 * the code still lets go of counted ones, so the check is not vacuous. The ownership verifier
 * refuses such a let-go too; this names the register and entry.
 */

import { describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../../../../test/timeouts.ts';
import { effectOf } from '../../../definition/instructions/effects.ts';
import type { Definition } from '../../../definition/tables/index.ts';
import { lifetimeOf } from '../../../definition/tables/type-facts.ts';
import { mainDefinition } from '../../compile.test-kit.ts';

const program = `
import * as runtime from '/std/runtime'

enum Mode:
  On
  Off

struct Point:
  x: Int
  y: Int

fn scale(point: Point, by: Int) -> Point:
  const x = point.x * by
  const flag = x > 3
  const mode = if flag: Mode.On else: Mode.Off
  const label = "a" + "b"
  const kept = if mode == Mode.On: label else: "c"
  Point{x: x, y: point.y + 1}

fn counter() -> fn() -> Int:
  let step = 1
  fn next() -> Int:
    step += 1
    step
  next

live async fn main(): await runtime.run(runtime.id()) _main()
ista async fn _main():
  const bump = counter()
  let total = 0
  for i in [1, 2, 3]:
    const p = scale(Point{x: i, y: i}, bump())
    total += p.x + p.y
  String(total)
`;

/** Every register a let-go or a return's `releasing` names in `definition`, as `entry: rN at pc (kind)`, by lifetime. */
function letGoRegisters(definition: Definition): Record<'plain' | 'counted', string[]> {
  const named: Record<'plain' | 'counted', string[]> = { plain: [], counted: [] };
  for (const entry of definition.functions) {
    if (entry.kind === 'code') {
      entry.instructions.forEach((instruction, pc) => {
        const released = [
          ...effectOf(entry, instruction).letGo,
          ...(instruction.kind === 'return' ? instruction.releasing : []),
        ];
        for (const register of released) {
          const type = entry.registers[register]?.type;
          if (type !== undefined) {
            named[lifetimeOf(definition.types, type)].push(
              `${entry.name}: r${String(register)} at ${String(pc)} (${instruction.kind})`,
            );
          }
        }
      });
    }
  }
  return named;
}

describe('plain values own nothing', () => {
  it('lowering lets go of no register holding a plain value, and still of counted ones', {
    timeout: slowTestTimeout,
  }, () => {
    const { plain, counted } = letGoRegisters(mainDefinition(program));
    expect(plain).toEqual([]);
    expect(counted.length).toBeGreaterThan(0);
  });
});
