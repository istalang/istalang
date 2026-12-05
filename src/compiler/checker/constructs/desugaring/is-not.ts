/**
 * `x is not P` (§11.3) is `not (x is P)`: one test, so `if`, `match`, narrowing and lowering read
 * it as the `is` they already know.
 *
 * - It binds nothing; the binder refuses a name its pattern binds (binder/link/testing-patterns.ts).
 * - The `is` inside is decided as any `is` is, and warned of as the `is not` written: always true
 *   where the `is` is always false.
 */

import type { Is, IsNot } from '../../../syntax/expressions/control/match.ts';
import type { Unary } from '../../../syntax/expressions/operators/nodes.ts';
import { synthesized } from '../../contexts/synthesized.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { decidedWording, writesElse } from '../expressions/operators/decided-conditions.ts';
import type { Desugar } from './index.ts';

export const isNots: Desugar<IsNot> = {
  core: (_context, node) => {
    const origin = { sugar: node, role: 'core' };
    const { span, subject, pattern } = node;
    const test: Is = synthesized(origin, { kind: 'Is', span, subject, pattern });
    const core: Unary = { kind: 'Unary', span, operator: 'not', operand: test };
    return synthesized(origin, core);
  },
  wording: {
    [checkerDiagnostics.decidedCondition.code]: (context, diagnostic, { sugar }) => {
      const core = context.sugars.coreOf(sugar);
      const decided =
        core?.kind === 'Unary' ? context.decisions.decisionOf(core.operand)?.value : undefined;
      if (decided === undefined) {
        return diagnostic;
      }
      const wording = decidedWording(!decided, () => writesElse(context, sugar, [sugar.subject]));
      return checkerDiagnostics.decidedCondition(diagnostic.span, wording);
    },
  },
};
