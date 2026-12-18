/**
 * `a!` (§10.4) is a call of the prelude's `_unwrap(a)`: the value inside an optional or the `Ok` of
 * a `Result`, else a panic. The core is type-blind; the sugar decides once, from the operand's
 * carrier and the overload its call chose, what it reports.
 *
 * - `_unwrap` is the prelude's, bound by the desugaring, whatever a local name shadows (§7.1).
 * - The core settles on its own (`settles`), as `?` settles its operand, so the overload it chose is
 *   recorded when `checked` reads it, even as an argument of a generic call whose scope settles
 *   later.
 * - The operand's carrier is read as `?` reads it (../expressions/control/carriers.ts). An
 *   optional holding a `Result` is refused as `?` refuses it (5436), since neither operator can tell
 *   which of the two to take.
 * - A value of any other type comes into the optional overload by implicit wrap and is warned of as
 *   redundant (5406), the one report there. A `Result` comes there too when its error isn't
 *   `Stringable`, so there is no text to panic with: refused, naming `match`, instead of 5406.
 *   Which overload was chosen is read off its parameter's written type, both sharing one name, so
 *   the `Stringable` rule keeps its one home, the prelude's bound; asking the error type here
 *   would be a second rule beside it.
 * - `!` is warned of where it is written, since it panics (5411), except in a test module, where it
 *   is how a test takes a value it expects (§18), and in a std module, the language's own code.
 */

import { unwrapFunction } from '../../../../foundation/language/well-known/implicit-calls.ts';
import type { Unwrap } from '../../../syntax/expressions/access/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { ResolvedCall } from '../../surface/calls/resolved-call.ts';
import { typeText } from '../../types/text/type-text.ts';
import { resultPartsOf } from '../../types/type/well-known.ts';
import { reportRedundant } from '../expressions/access/optionals.ts';
import { carrierOf } from '../expressions/control/carriers.ts';
import { stops } from '../expressions/stopped-operations.ts';
import { callOf, preludeName } from './core-nodes.ts';
import type { Desugar } from './index.ts';

export const unwraps: Desugar<Unwrap> = {
  core: (context, node) => {
    const origin = { sugar: node, role: 'core' };
    const unwrap = preludeName(context, origin, unwrapFunction, node.span);
    return callOf(origin, node.span, unwrap, [node.operand]);
  },
  settles: true,
  checked: (context, node) => {
    const operand = context.typeOf(node.operand);
    if (stops(operand)) {
      return false;
    }
    const carrier = carrierOf(context.checker, operand);
    const at = node.operand.span;
    if (carrier.kind === 'ambiguous') {
      context.report(checkerDiagnostics.ambiguousPropagation(at, '!', typeText(operand)));
      return true;
    }
    if (carrier.kind === 'result' && !choseResult(context, node)) {
      context.report(checkerDiagnostics.unwrapUnwritableError(at, typeText(carrier.err)));
      return true;
    }
    if (carrier.kind === 'none') {
      reportRedundant(context, { node: node.operand, type: operand }, '!');
    } else if (!takesExpectedValues(context)) {
      context.report(checkerDiagnostics.forceUnwrap(node.span, carrier.kind));
    }
    return false;
  },
  wording: {},
};

/**
 * Whether the body's module takes values it expects to be there with `!`, unwarned: a test module,
 * or a std module, the language's own code.
 */
function takesExpectedValues({ checker, module }: BodyContext): boolean {
  return checker.inputs.isTestModule(module) || checker.isStd(module);
}

/** Whether `node`'s core call chose the overload of `_unwrap` taking a `Result`. */
function choseResult(context: BodyContext, node: Unwrap): boolean {
  const core = context.sugars.coreOf(node);
  const call = core?.kind === 'Call' ? context.calls.of(core) : undefined;
  return call !== undefined && takesResult(context, call);
}

/** Whether `call`'s function takes a `Result`, as its parameter's written type says. */
function takesResult(context: BodyContext, call: ResolvedCall): boolean {
  const [parameter] = call.function.parameters;
  if (parameter?.kind !== 'Parameter' || parameter.type === undefined) {
    return false;
  }
  const { checker } = context;
  const type = checker.resolveType(checker.moduleOf(call.function), parameter.type);
  return resultPartsOf(checker, type) !== undefined;
}
