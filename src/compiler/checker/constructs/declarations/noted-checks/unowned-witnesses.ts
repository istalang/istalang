/**
 * Coherence (§8.2): only a function declared beside the type or the trait is a witness, so one a
 * module owning neither declares is passed over silently, a `toJson(self: Point)` beside a caller
 * sending a `Point` included. Where the module needs the trait for the type, a witness search there
 * having sought the requirement (`UseSite.seeksWitness`), such a function of the requirement's name
 * that conformance would take as the witness (`holdsWitness`) is warned of at that use. A local
 * helper the module never needs as a witness is left alone.
 *
 * Whether a module passes one over is the same at every use asking it, so it is an entry per
 * module, requirement and type: many uses seek one witness.
 */

import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import { directFunction } from '../../../../binder/function-names.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { declaredFunctions } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import type { SoughtWitness } from '../../../contexts/goals.ts';
import { searchSite, type UseSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { witnessCandidates } from '../../../resolution/choosing/static-candidates.ts';
import { holdsWitness } from '../../../resolution/conformance/conformance.ts';
import { requiredSignatureOf } from '../../../resolution/conformance/witnesses/required-signature.ts';
import { traitGoalKey } from '../../../resolution/conformance/witnesses/witness-outcomes.ts';
import { mentionsError } from '../../../types/parts/type-parts.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { traitBoundSubstitution } from '../../../types/traits/trait-bounds/index.ts';
import { traitNameOf } from '../../../types/type/traits/trait.ts';

/** A witness sought in a module. */
interface SoughtIn {
  readonly module: ModuleId;
  readonly sought: SoughtWitness;
}

export class UnownedWitnesses {
  readonly #checker: CheckerContext;
  /** Whether a module passes a sought witness over, keyed by its module, requirement and trait goal (`check`). */
  readonly #passedOver: EntryTable<CheckerNote, string, boolean, SoughtIn>;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#passedOver = checker.entries.table({
      name: 'unowned witnesses',
      compute: (_key, { module, sought }) => passesOver(checker, module, sought),
    });
  }

  /** Warns at `site` of a function of `module` `sought`'s witness search passed over. */
  check(site: UseSite, module: ModuleId, sought: SoughtWitness): void {
    const { typeKeys } = this.#checker;
    const key = JSON.stringify([
      module,
      typeKeys.identityOf(sought.required),
      traitGoalKey(typeKeys, sought),
    ]);
    if (this.#passedOver.get(key, { module, sought })) {
      const { type, traitBound, required } = sought;
      const [name, shown, trait] = [
        required.name.text,
        typeText(type),
        traitNameOf(traitBound.trait),
      ];
      site.report((at) => checkerDiagnostics.unownedWitness(at, name, shown, trait));
    }
  }
}

/**
 * Whether `module` declares a function of `sought`'s requirement's name, none of its witness's
 * candidates, that conformance would take as its witness.
 */
function passesOver(
  checker: CheckerContext,
  module: ModuleId,
  { type, traitBound, required }: SoughtWitness,
): boolean {
  const named = declaredFunctions({ items: checker.inputs.itemsOf(module) }).filter(
    (declaration) => declaration.name.text === required.name.text,
  );
  // A type that didn't resolve was reported already, and its module is unknown.
  if (named.length === 0 || mentionsError(type)) {
    return false;
  }
  const signature = requiredSignatureOf(
    checker,
    required,
    traitBoundSubstitution(traitBound, type),
  );
  const parameterTypes = signature.parameters.map((parameter) => parameter.type);
  const candidates = witnessCandidates(checker, type, { required, parameterTypes });
  return named.some(
    (declaration) =>
      !candidates.some((candidate) => candidate.declaration === declaration) &&
      holdsWitness(searchSite(checker), [directFunction(declaration)], { type, signature }),
  );
}
