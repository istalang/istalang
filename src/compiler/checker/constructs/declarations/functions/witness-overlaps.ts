/**
 * Overlapping union witnesses (§8.2): a member with no function of its own meets a trait through
 * the one function declared for a union holding it (resolution/conformance/declared-witness.ts),
 * so two such functions of one trait covering a common member leave its witness unclear, an error
 * at the declaration, as Rust's overlapping implementations are. A plain call of the name stays as
 * §6.3 has it, unions that only overlap never clashing: only meeting the trait needs the one
 * witness, wherever the member's values go.
 *
 * The member's witness is chosen as conformance chooses it (`chooseWitness`), so a function of the
 * member's own settles it, and two unions tie only where it would tie. Only a union naming no type
 * parameter covers its members (`toJson<T>(self: T?)` none but `None`), as conformance has it. A
 * tie is reported at each union function of the module tied, after the other: the later one, or
 * the one beside a tied function of another module.
 */

import type { ModuleId } from '../../../../program/program.ts';
import {
  declaredFunctions,
  type FunctionDeclaration,
  type TraitDeclaration,
  typeParametersOf,
} from '../../../../syntax/declarations/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { searchSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { visibleTraits } from '../../../resolution/choosing/candidates.ts';
import { signatureOf } from '../../../resolution/choosing/choice.ts';
import { chooseWitness } from '../../../resolution/conformance/declared-witness.ts';
import { rootGoalsAt } from '../../../resolution/conformance/root-goals.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { constraintSubstitution, requiredFunctions } from '../../../types/traits/constraints.ts';
import { parameterType, type Type, type UnionType } from '../../../types/type/index.ts';

/** Reports every function of `module` declared for a union whose witness overlaps another's. */
export function checkWitnessOverlaps(checker: CheckerContext, module: ModuleId): void {
  const traits = visibleTraits(checker, module);
  const functions = declaredFunctions({ items: checker.inputs.itemsOf(module) });
  // Another module's function counts as before, so the tie is reported in this one.
  const before = (other: FunctionDeclaration, declaration: FunctionDeclaration) =>
    !functions.includes(other) || functions.indexOf(other) < functions.indexOf(declaration);
  for (const declaration of functions) {
    const union = coveringUnionOf(checker, declaration);
    const overlap =
      union === undefined
        ? undefined
        : traits
            .flatMap((trait) => union.members.map((member) => ({ trait, member })))
            .find(({ trait, member }) =>
              overlapsBefore(checker, { declaration, before }, trait, member),
            );
    if (overlap !== undefined) {
      const { span, text } = declaration.name;
      const member = typeText(overlap.member);
      const trait = overlap.trait.name.text;
      checker.report(module, checkerDiagnostics.overlappingWitnesses(span, text, member, trait));
    }
  }
}

/** The union `declaration` takes by value as its receiver, naming no type parameter; else none. */
function coveringUnionOf(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
): UnionType | undefined {
  if (declaration.owner !== undefined) {
    return undefined;
  }
  const [receiver] = signatureOf(checker, declaration).parameters;
  const type = receiver?.type;
  return receiver?.isReceiver === true &&
    !receiver.reference &&
    type?.kind === 'union' &&
    openKeysIn(type).length === 0
    ? type
    : undefined;
}

/**
 * Whether `member`'s witness of `trait`'s function named as `declaration` is a tie between it and
 * another declared `before` it.
 */
function overlapsBefore(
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
): boolean {
  const required = requiredFunctions(trait).find(
    (each) => each.name.text === declaration.name.text,
  );
  if (required === undefined) {
    return false;
  }
  const constraint = {
    trait,
    arguments: typeParametersOf(trait.typeParameters).map(parameterType),
  };
  const signature = signatureOf(checker, required, constraintSubstitution(constraint, member));
  const choice = chooseWitness(checker, member, signature, rootGoalsAt(searchSite(checker)));
  if (choice.kind !== 'several') {
    return false;
  }
  const tied = choice.tied.map(({ candidate }) => candidate.declaration);
  return (
    tied.includes(declaration) &&
    tied.some((other) => other !== declaration && before(other, declaration))
  );
}
