/**
 * What a pattern proves for narrowing (proposal 19), as its walk takes each part
 * (../../../../contexts/narrowing-facts.ts `PartProof`, `BoundPart`).
 *
 * - A part reached by fields, a variant's fields and tuple items alone, a member or downcast
 *   selected on the way being the same value, is known by those steps from the value: a variant's
 *   field by its name, as a read of the variant a test proved names it (`w.d` after
 *   `w is Has(...)`); past any other step (an array's item) narrowing knows no part of it. Where the
 *   pattern matches, such a part holds what it took of it, where that is less than its type, or of
 *   an enum, some of its variants alone (Rules 2 and 3).
 * - A name the pattern binds is a value of its own, whatever step reaches its part: it holds the
 *   variants the pattern proves of that part (`case Ok(Rejected(...) as r)`), and where it binds
 *   the whole value, those the test proves of the value too (`case _ as r` after other cases).
 */

import { isUnnamed } from '../../../../../../foundation/language/names/naming.ts';
import type { Identifier } from '../../../../../syntax/tree/node.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import type {
  BoundPart,
  PartProof,
  PathStep,
  Variants,
} from '../../../../contexts/narrowing-facts.ts';
import type { PartStep } from '../../../../surface/patterns/checked-steps.ts';
import { sameNormalForm } from '../../../../types/identity/identity.ts';
import type { Type } from '../../../../types/type/index.ts';
import type { TypeRules } from '../../../../types/type/type-rules.ts';
import { variantsMatched } from '../../exhaustiveness/variant-evidence.ts';
import { ownTypeOf, type ValuePart } from '../taking/parts.ts';
import { rowOf } from '../taking/rows.ts';
import type { Take } from '../taking/takes.ts';

/**
 * What a pattern taking `matched.take` of `part`, leaving it `matched.part`, proves of the part
 * where it matches; undefined for the whole value, a part narrowing knows no steps to, or nothing
 * new.
 */
export function partProofOf(
  rules: TypeRules,
  part: ValuePart,
  matched: { readonly part: ValuePart; readonly take: Take },
): PartProof | undefined {
  const steps = part.path.length > 0 ? stepsAlong(part.path) : undefined;
  if (steps === undefined) {
    return undefined;
  }
  const { type } = matched.part;
  const variants = variantsTaken(rules, { part, matched: type, take: matched.take });
  return variants !== undefined || !sameNormalForm(type, ownTypeOf(part))
    ? { steps, type, variants }
    : undefined;
}

/**
 * Notes, where `walk` may fail to match, what it proves of the part `name` binds where it takes
 * `take` of it: the variants the part holds, and whether it is the whole value (the banner).
 */
export function noteBound(
  walk: {
    readonly refutable: boolean;
    readonly context: Pick<BodyContext, 'checker'>;
    readonly bound: BoundPart[];
  },
  name: Identifier,
  taken: { readonly part: ValuePart; readonly matched: Type; readonly take: Take },
): void {
  if (walk.refutable && !isUnnamed(name.text)) {
    const variants = variantsTaken(walk.context.checker.typeRules, taken);
    walk.bound.push({ name, variants, whole: taken.part.path.length === 0 });
  }
}

/**
 * The variants of its enum a value of `part` that `take` takes, leaving it `matched`, may hold,
 * where fewer than all.
 */
function variantsTaken(
  rules: TypeRules,
  {
    part,
    matched,
    take,
  }: { readonly part: ValuePart; readonly matched: Type; readonly take: Take },
): Variants | undefined {
  const own = ownTypeOf(part);
  return variantsMatched(rules, { subject: own, matched }, rowOf(rules, own, take));
}

/** The steps narrowing knows a part by, from the value it is part of (the module's banner). */
function stepsAlong(path: readonly PartStep[]): readonly PathStep[] | undefined {
  const steps: PathStep[] = [];
  for (const step of path) {
    if (typeof step === 'number') {
      steps.push({ kind: 'position', index: step });
    } else if (step.kind === 'field' || step.kind === 'variantField') {
      steps.push({ kind: 'field', name: step.name });
    } else if (step.kind !== 'member' && step.kind !== 'downcast') {
      return undefined;
    }
  }
  return steps;
}
