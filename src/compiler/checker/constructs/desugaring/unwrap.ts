/**
 * `a!` (§10.4) is `a ?? panic("Force-unwrapped none.")`: the value inside `a`, or a panic.
 *
 * - The `panic` is the prelude's, bound by the desugaring, whatever a local one shadows (§7.1).
 * - `!` is warned of where it is written, since it panics on `none`, which `??`, `is` and `match`
 *   handle; no core rule says so, so the sugar does, once its core is checked: on an operand that
 *   never holds `none` it can't panic, and `??`'s warning that it does nothing, naming the `!`
 *   written, is the only one.
 */

import { panicFunction } from '../../../../foundation/language/well-known/implicit-calls.ts';
import type { Unwrap } from '../../../syntax/expressions/access/index.ts';
import type { Binary } from '../../../syntax/expressions/operators/nodes.ts';
import { synthesized } from '../../contexts/synthesized.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { besidePossibleNone } from '../../types/fitting/unwrapped.ts';
import { typeText } from '../../types/text/type-text.ts';
import { callOf, preludeName, stringOf } from './core-nodes.ts';
import type { Desugar } from './index.ts';

/** What the panic of a `none` unwrapped says. */
const unwrappedNone = 'Force-unwrapped none.';

export const unwraps: Desugar<Unwrap> = {
  core: (context, node) => {
    const origin = { sugar: node, role: 'core' };
    const { span } = node;
    const panic = preludeName(context, origin, panicFunction, span);
    const right = callOf(origin, span, panic, [stringOf(origin, span, unwrappedNone)]);
    const core: Binary = { kind: 'Binary', span, left: node.operand, operator: '??', right };
    return synthesized(origin, core);
  },
  checked: (context, node) => {
    const operand = context.typeOf(node.operand);
    if (besidePossibleNone(operand, context.checker.typeRules) !== undefined) {
      context.report(checkerDiagnostics.forceUnwrap(node.span));
    }
  },
  wording: {
    [checkerDiagnostics.redundantOptional.code]: (context, diagnostic, { sugar }) =>
      checkerDiagnostics.redundantOptional(
        diagnostic.span,
        '!',
        typeText(context.typeOf(sugar.operand)),
      ),
  },
};
