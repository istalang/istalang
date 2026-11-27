/**
 * Overlapping union witnesses (§8.2): a member with no function of its own meets a trait through
 * the one function declared for a union holding it
 * (resolution/conformance/witnesses/declared-witness.ts `coveredUnion`), so two such functions of
 * one trait covering a common member leave its witness unclear, an error at the declaration, as
 * Rust's overlapping implementations are. A plain call of the name stays as §6.3 has it, unions
 * that only overlap never clashing: only meeting the trait needs the one witness, wherever the
 * member's values go.
 *
 * The functions tried are those conformance covers members through (`coveredUnion`), and each
 * member's witness is chosen as conformance chooses it (`chooseWitness`), so a function of the
 * member's own settles it, as does the narrower of two unions, one holding the other (§6.3), and
 * two unions tie only where conformance would tie. A tie is reported at each union function of the
 * module tied, after the other: the later one, or the one beside a tied function of another module,
 * naming the other's union.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import {
  declaredFunctions,
  type FunctionDeclaration,
} from '../../../../syntax/declarations/functions.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import { typeParametersOf } from '../../../../syntax/declarations/type-parameters.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { searchSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { visibleTraits } from '../../../resolution/choosing/candidates.ts';
import { signatureOf } from '../../../resolution/choosing/choice.ts';
import {
  chooseWitness,
  coveredUnion,
} from '../../../resolution/conformance/witnesses/declared-witness.ts';
import { rootGoalsAt } from '../../../resolution/conformance/witnesses/root-goals.ts';
import { typeText } from '../../../types/text/type-text.ts';
import {
  constraintSubstitution,
  requiredFunctions,
} from '../../../types/traits/constraints/index.ts';
import { parameterType, type Type, type UnionType } from '../../../types/type/index.ts';

/** A member two union functions of one trait both cover, and the other function, of `union`. */
interface Overlap {
  readonly trait: TraitDeclaration;
  readonly member: Type;
  readonly union: UnionType;
}

/** Reports every function of `module` declared for a union whose witness overlaps another's. */
export function checkWitnessOverlaps(checker: CheckerContext, module: ModuleId): void {
  const traits = visibleTraits(checker, module);
  const functions = declaredFunctions({ items: checker.inputs.itemsOf(module) });
  // Another module's function counts as before, so the tie is reported in this one.
  const before = (other: FunctionDeclaration, declaration: FunctionDeclaration) =>
    !functions.includes(other) || functions.indexOf(other) < functions.indexOf(declaration);
  for (const declaration of functions) {
    const union = coveredUnion(checker, declaration);
    const overlap =
      union === undefined
        ? undefined
        : traits
            .flatMap((trait) => union.members.map((member) => ({ trait, member })))
            .map(({ trait, member }) =>
              overlapBefore(checker, { declaration, before }, trait, member),
            )
            .find((each) => each !== undefined);
    if (overlap !== undefined) {
      const { span, text } = declaration.name;
      const member = typeText(overlap.member);
      const other = typeText(overlap.union);
      const trait = overlap.trait.name.text;
      checker.report(
        module,
        checkerDiagnostics.overlappingWitnesses(span, { name: text, member, other, trait }),
      );
    }
  }
}

/**
 * The overlap of `member`'s witness of `trait`'s function named as `declaration`: a tie between it
 * and another declared `before` it; undefined where there is none.
 */
function overlapBefore(
  checker: CheckerContext,
  {
    declaration,
    before,
  }: {
    readonly declaration: FunctionDeclaration;
    readonly before: (other: FunctionDeclaration, declaration: FunctionDeclaration) => boolean;
  },
  trait: TraitDeclaration,
  member: Type,
): Overlap | undefined {
  const required = requiredFunctions(trait).find(
    (each) => each.name.text === declaration.name.text,
  );
  if (required === undefined) {
    return undefined;
  }
  const constraint = {
    trait,
    arguments: typeParametersOf(trait.typeParameters).map(parameterType),
  };
  const signature = signatureOf(checker, required, constraintSubstitution(constraint, member));
  const choice = chooseWitness(checker, member, signature, rootGoalsAt(searchSite(checker)));
  if (choice.kind !== 'several') {
    return undefined;
  }
  const tied = choice.tied.map(({ candidate }) => candidate.declaration);
  const other = tied.find((each) => each !== declaration && before(each, declaration));
  const union = other === undefined ? undefined : coveredUnion(checker, other);
  return tied.includes(declaration) && union !== undefined ? { trait, member, union } : undefined;
}
