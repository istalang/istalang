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
 * naming the other's union. The traits tried are every trait of the program requiring a function
 * of the declaration's name, not those the module sees: a function declared beside its types
 * witnesses a trait its module never names, and coherence asks one witness per type wherever the
 * trait is met. They are kept per name program-wide (`traitsRequiring`), so an edit elsewhere that
 * leaves them alike checks no module's overlaps again.
 */

import { sameItems } from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import {
  declaredFunctions,
  type FunctionDeclaration,
} from '../../../../syntax/declarations/functions.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { searchSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  chooseWitness,
  coveredUnion,
} from '../../../resolution/conformance/witnesses/declared-witness.ts';
import { requiredSignatureOf } from '../../../resolution/conformance/witnesses/required-signature.ts';
import { rootGoalsAt } from '../../../resolution/conformance/witnesses/root-goals.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { selfBoundOf, traitBoundSubstitution } from '../../../types/traits/trait-bounds/index.ts';
import { requiredFunctionsOf } from '../../../types/traits/trait-record.ts';
import type { Type, UnionType } from '../../../types/type/index.ts';
import { type Trait, traitNameOf } from '../../../types/type/traits/trait.ts';

/** A member two union functions of one trait both cover, and the other function, of `union`. */
interface Overlap {
  readonly trait: Trait;
  readonly member: Type;
  readonly union: UnionType;
}

/** The overlapping union witnesses of each module, its traits by requirement name kept apart. */
export class WitnessOverlaps {
  readonly #checker: CheckerContext;
  readonly #traitsRequiring: EntryTable<CheckerNote, string, readonly TraitDeclaration[]>;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#traitsRequiring = checker.entries.table({
      name: 'traits requiring',
      compute: (name: string) => traitsRequiring(checker, name),
      equal: sameItems(),
    });
  }

  /** Reports every function of `module` declared for a union whose witness overlaps another's. */
  check(module: ModuleId): void {
    checkWitnessOverlaps(this.#checker, module, (name) => this.#traitsRequiring.get(name));
  }
}

/** Reports every function of `module` declared for a union whose witness overlaps another's. */
function checkWitnessOverlaps(
  checker: CheckerContext,
  module: ModuleId,
  traitsNamed: (name: string) => readonly TraitDeclaration[],
): void {
  const functions = declaredFunctions({ items: checker.inputs.itemsOf(module) });
  // Another module's function counts as before, so the tie is reported in this one.
  const before = (other: FunctionDeclaration, declaration: FunctionDeclaration) =>
    !functions.includes(other) || functions.indexOf(other) < functions.indexOf(declaration);
  for (const declaration of functions) {
    const union = coveredUnion(checker, declaration);
    const overlap =
      union === undefined
        ? undefined
        : traitsNamed(declaration.name.text)
            .flatMap((trait) => union.members.map((member) => ({ trait, member })))
            .map(({ trait, member }) =>
              overlapBefore(checker, { declaration, before }, trait, member),
            )
            .find((each) => each !== undefined);
    if (overlap !== undefined) {
      const { span, text } = declaration.name;
      const member = typeText(overlap.member);
      const other = typeText(overlap.union);
      const trait = traitNameOf(overlap.trait);
      checker.report(
        module,
        checkerDiagnostics.overlappingWitnesses(span, { name: text, member, other, trait }),
      );
    }
  }
}

/** Every trait the program declares requiring a function `name`, in its modules' order. */
function traitsRequiring(checker: CheckerContext, name: string): readonly TraitDeclaration[] {
  const { inputs } = checker;
  return inputs
    .modules()
    .flatMap((module) => inputs.itemsOf(module))
    .filter(
      (item): item is TraitDeclaration =>
        item.kind === 'TraitDeclaration' &&
        requiredFunctionsOf(checker, item).some((required) => required.name.text === name),
    );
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
  trait: Trait,
  member: Type,
): Overlap | undefined {
  const required = requiredFunctionsOf(checker, trait).find(
    (each) => each.name.text === declaration.name.text,
  );
  if (required === undefined) {
    return undefined;
  }
  const signature = requiredSignatureOf(
    checker,
    required,
    traitBoundSubstitution(selfBoundOf(trait), member),
  );
  const choice = chooseWitness(checker, member, signature, rootGoalsAt(searchSite(checker)));
  if (choice.kind !== 'several') {
    return undefined;
  }
  const tied = choice.tied.map(({ candidate }) => candidate.declaration);
  const other = tied.find((each) => each !== declaration && before(each, declaration));
  const union = other === undefined ? undefined : coveredUnion(checker, other);
  return tied.includes(declaration) && union !== undefined ? { trait, member, union } : undefined;
}
