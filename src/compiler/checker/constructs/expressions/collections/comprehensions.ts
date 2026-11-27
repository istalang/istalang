/**
 * Array comprehensions (§10.5): `[for x in xs if c: e]` runs over any iterable like a `for`
 * (constructs/loops/iteration.ts) and builds an array of `e` for each item `c` keeps. The expected
 * array's element type, seen as an array literal sees it (collections.ts), is what `e` is expected
 * to have; `is` bindings in `c` reach `e` as the binder arranged.
 *
 * `[for k, v in ...x: e]` builds one of `e` per field of `x` instead
 * (constructs/loops/field-passes.ts), `e` checked once per pass with only the expected element type
 * expected, so no pass decides another's; the elements then agree as an array literal's do, in any
 * order (constructs/agreement/agreement.ts), each settled back in its own pass, widened with
 * nothing expected as disagreeing ones widen however many passes there are, so a key gives a String
 * (§11.2) over one field as over several, and over a generic struct as over the one substituted for
 * it. A struct with no fields gives no element, so an array of `Never` with nothing expected.
 */

import type {
  Comprehension,
  FieldComprehension,
} from '../../../../syntax/expressions/collections/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { boolType, neverType } from '../../../types/type/primitives.ts';
import { arrayOf } from '../../../types/type/well-known.ts';
import {
  agreedType,
  type Produced,
  producedBy,
  producedWidened,
  settleProduced,
} from '../../agreement/agreement.ts';
import { checkedFieldPasses, inFieldPasses } from '../../loops/field-passes.ts';
import { checkLoopOver } from '../../loops/iteration.ts';
import { expectedArrayItem } from './collections.ts';

export function checkComprehension(
  context: BodyContext,
  node: Comprehension,
  expected: Type | undefined,
): Type {
  const { checker } = context;
  checkLoopOver(context, node);
  const { narrowing } = context;
  const { condition } = node;
  // The element is produced where the filter holds (proposal 19, Rule 2).
  const filtered =
    condition === undefined
      ? narrowing.current
      : narrowing.outcomes(condition, () => context.expect(condition, boolType)).whenTrue;
  const expectedElement = expectedArrayItem(context, expected);
  const element = narrowing.within(filtered, () => context.expect(node.body, expectedElement));
  return arrayOf(checker, expectedElement ?? element);
}

export function checkFieldComprehension(
  context: BodyContext,
  node: FieldComprehension,
  expected: Type | undefined,
): Type {
  const expectedElement = expectedArrayItem(context, expected);
  const byPass: (Produced | undefined)[] = [];
  const produced: Produced[] = [];
  const passes = checkedFieldPasses(context, node.header);
  const checked = inFieldPasses(context, node.header, passes, ({ visits }) => {
    const type = context.expression(node.body, expectedElement);
    const element = producedBy(context, node.body, type);
    // A pass visiting no field gives no element: its body never runs.
    byPass.push(visits.kind === 'none' ? undefined : element);
    if (visits.kind !== 'none') {
      produced.push(element);
    }
  });
  const decided = agreedElement(context, produced, expectedElement);
  if (decided !== undefined) {
    const agreed = {
      decided,
      expected: expectedElement,
      mismatch: (span: Produced['span'], agreedOn: Type, found: Type) =>
        checkerDiagnostics.itemTypes(span, 'element', typeText(agreedOn), typeText(found)),
    };
    checked.inEach((_, index) => {
      const element = byPass[index];
      if (element !== undefined) {
        settleProduced(context, element, agreed);
      }
    });
  }
  return arrayOf(context.checker, expectedElement ?? decided ?? neverType);
}

/**
 * What a field comprehension's elements agree on: with nothing expected, widened as producers
 * that disagree widen, a key inside an element built from it too, so a key is a String whichever
 * and however many fields it names (§10.5), and a generic comprehension has, instantiated, the type
 * it has over the struct substituted.
 */
function agreedElement(
  context: BodyContext,
  produced: readonly Produced[],
  expected: Type | undefined,
): Type | undefined {
  const { decided } = agreedType(produced, context.checker, expected);
  return expected === undefined && decided !== undefined
    ? producedWidened(decided, produced, context.checker)
    : decided;
}
