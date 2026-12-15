/**
 * A separation's report (design.md §5.5): naming the callee's parameters it relies on apart, and,
 * where they are plain function types, the one-word remedy a generic library has, typing them
 * `sendable` or `inert` (§6.4, §16).
 */

import { describe, expect, it } from 'vitest';
import { parseText } from '../../../../parser/parse.test-kit.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { intType } from '../../../types/type/primitives.ts';
import { diagnosticOf } from './reports.ts';

/** The message of a separation `run`'s first two parameters, declared as `parameters`, rely on. */
function separationMessage(parameters: string): string {
  const [run] = parseText(`fn run(${parameters}): ()`).root.items as FunctionDeclaration[];
  if (run === undefined) {
    throw new Error('run parsed to nothing');
  }
  const violation = {
    kind: 'separation' as const,
    separated: {
      reached: { kind: 'parameter' as const, index: 0 },
      apart: { kind: 'parameter' as const, index: 1 },
    },
    site: run,
    holderType: intType,
    callee: run,
  };
  return diagnosticOf({ moduleOf: () => undefined as never }, violation).message;
}

describe("a separation's report", () => {
  it('suggests typing its plain function parameters to share nothing', () => {
    expect(separationMessage('open: fn() -> Int, check: live async fn() -> Int')).toContain(
      "Or type 'open' or 'check' 'sendable' or 'inert', a function sharing nothing (§6.4).",
    );
  });

  it('suggests it only of those not typed so already, nor of any other type', () => {
    expect(separationMessage('open: sendable fn() -> Int, check: fn() -> Int')).toContain(
      "Or type 'check' 'sendable' or 'inert'",
    );
    expect(separationMessage('open: Array<Int>, check: inert fn() -> Int')).not.toContain(
      'Or type',
    );
  });
});
