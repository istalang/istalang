/**
 * What a pattern tested of a value proves of it (proposal 19, Rules 2 and 3; §11.3): where it holds,
 * what the pattern took of it, its variants and parts; where it fails, what it left. `is`, a `match`
 * case and `==` against a variant with no fields (D16) all read it from here, so they decide and
 * narrow by one rule.
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { Evidence, NotedTest, Variants } from '../../contexts/narrowing-facts.ts';
import { cantMatch } from '../../surface/patterns/checked-tests.ts';
import { meetOf } from '../../types/algebra/index.ts';
import type { Type } from '../../types/type/index.ts';
import { isPrimitive, neverType } from '../../types/type/primitives.ts';
import { unfolded } from '../../types/type/recursive-types.ts';
import { analyzedCases } from '../patterns/exhaustiveness/outside-values.ts';
import { remainingOf, variantsLeft } from '../patterns/exhaustiveness/remaining.ts';
import { variantsMatched } from '../patterns/exhaustiveness/variant-evidence.ts';
import type { WalkedPattern } from '../patterns/walk/index.ts';
import { rowOf } from '../patterns/walk/taking/rows.ts';
import { meetVariants, normalizedKnown } from './variants.ts';

/** What a test proves of its subject where it holds and where it fails. */
type TestProof = NonNullable<NotedTest['proven']>['proof'];

/**
 * What testing `subjectNode`, of type `subject`, against a pattern, `walked`, proves of it and
 * whether its types decide it: the one rule of `is` (§11.3), which `==` against a variant with no
 * fields shares (decided-conditions.ts, D16). Always false where only values outside the subject's
 * type reach the pattern, as a case would; always true where it leaves nothing of its subject.
 */
export function patternTestOf(
  context: BodyContext,
  subjectNode: Expression,
  { subject, walked }: { readonly subject: Type; readonly walked: WalkedPattern },
): { readonly decided: boolean | undefined; readonly proof: TestProof } {
  const { tests, surely, take, own, takesAnything } = walked;
  const whole = unfolded(subject);
  const { checker } = context;
  const taking = { shape: rowOf(checker.typeRules, whole, take, own), guarded: false, surely };
  const possible = context.narrowing.variantsOf(subjectNode);
  // What it leaves of its subject's type and its enum's variants, the variants left saying it too.
  const left = normalizedKnown(checker.typeRules, {
    type: remainingOf(checker, whole, [taking]),
    variants: variantsLeft(checker, whole, possible, [taking]),
  });
  const never =
    cantMatch(tests) || analyzedCases(checker, whole, [taking], possible).ruledOut.length > 0;
  const always = !takesAnything && isPrimitive(left.type, 'Never');
  const decided = never || always ? !never : undefined;
  // Where it holds, what the pattern took of its subject; where it fails, what it left, but for a
  // pattern taking anything, which no type decides, so its failing teaches nothing.
  const all = { subject: whole, type: never ? neverType : whole, variants: () => possible };
  return {
    decided,
    proof: {
      whenTrue: evidenceOf(context, subjectNode, { walked, left: all }),
      whenFalse: takesAnything ? { type: whole } : left,
    },
  };
}

/**
 * What `walked`, a pattern tested of `subject`, proves where it matches of what is left of the
 * subject, `left` (proposal 19, Rules 2 and 3): the subject is what the pattern took of it, its
 * variants those the pattern may take of those left, its parts what the pattern tested them to be,
 * and the names it binds hold what is known there. The variants are asked only where something
 * can know of them: the subject is a value narrowing knows, or the pattern binds names.
 */
export function evidenceOf(
  context: BodyContext,
  subject: Expression,
  { walked, left }: { readonly walked: WalkedPattern; readonly left: CaseLeft },
): Evidence {
  const rules = context.checker.typeRules;
  const { matched, take, own, parts, bound } = walked;
  const asked = context.narrowing.isStable(subject) || bound.length > 0;
  const variants = asked
    ? meetVariants(
        left.variants(),
        variantsMatched(
          rules,
          { subject: left.subject, matched },
          rowOf(rules, left.subject, take, own),
        ),
      )
    : undefined;
  return { known: { type: meetOf(matched, left.type, rules), variants }, parts, bound };
}

/** What the cases before a case leave of its subject: its type, and the variants it may hold. */
export interface CaseLeft {
  readonly subject: Type;
  readonly type: Type;
  readonly variants: () => Variants | undefined;
}
