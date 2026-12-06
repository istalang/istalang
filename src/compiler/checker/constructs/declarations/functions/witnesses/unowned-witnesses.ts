/**
 * Coherence (§8.2): only a function declared beside the type or the trait is a witness, so one a
 * module owning neither declares is passed over silently, a `toJson(self: Point)` beside a caller
 * sending a `Point` included. Where such a function would meet a requirement of its name of a trait
 * the module sees, as conformance would choose it (`chooseWitnessAmong`), its result fitting, it
 * is warned of at its declaration. A generic function is left alone: which type it would be a witness of is open.
 */

import { directFunction } from '../../../../../binder/function-names.ts';
import type { ModuleId } from '../../../../../program/module-ids.ts';
import {
  declaredFunctions,
  type FunctionDeclaration,
} from '../../../../../syntax/declarations/functions.ts';
import type { TraitDeclaration } from '../../../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { searchSite } from '../../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { visibleTraits, witnessCandidates } from '../../../../resolution/choosing/candidates.ts';
import { signatureOf } from '../../../../resolution/choosing/choice.ts';
import {
  chooseWitnessAmong,
  requiredSignatureOf,
} from '../../../../resolution/conformance/witnesses/declared-witness.ts';
import { rootGoalsAt } from '../../../../resolution/conformance/witnesses/root-goals.ts';
import { resultFitBetween } from '../../../../types/fitting/conversion-parts.ts';
import { noSubstitution } from '../../../../types/parts/substitution.ts';
import { mentionsError } from '../../../../types/parts/type-parts.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import {
  selfBoundOf,
  traitBoundSubstitution,
} from '../../../../types/traits/trait-bounds/index.ts';
import { requiredFunctionsOf } from '../../../../types/traits/trait-record.ts';
import type { Type } from '../../../../types/type/index.ts';
import { traitNameOf } from '../../../../types/type/traits/trait.ts';

/** Warns of every function of `module` that would be a witness its module can't declare. */
export function checkUnownedWitnesses(checker: CheckerContext, module: ModuleId): void {
  const traits = visibleTraits(checker, module);
  const functions = declaredFunctions({ items: checker.inputs.itemsOf(module) });
  for (const declaration of functions) {
    const unowned = traits
      .map((trait) => ({ trait, type: unownedWitnessOf(checker, declaration, trait) }))
      .find(({ type }) => type !== undefined);
    if (unowned?.type !== undefined) {
      const { span, text } = declaration.name;
      const [type, trait] = [typeText(unowned.type), traitNameOf(unowned.trait)];
      checker.report(module, checkerDiagnostics.unownedWitness(span, text, type, trait));
    }
  }
}

/**
 * The type `declaration` would meet `trait`'s requirement of its name for, chosen as a witness is,
 * where it isn't one of that type's witness candidates; undefined otherwise.
 */
function unownedWitnessOf(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
  trait: TraitDeclaration,
): Type | undefined {
  const required = requiredFunctionsOf(checker, trait).find(
    (each) => each.name.text === declaration.name.text && each.owner === undefined,
  );
  const owner =
    required === undefined
      ? undefined
      : requiredSignatureOf(checker, required, noSubstitution).owner;
  if (
    required === undefined ||
    owner === undefined ||
    declaration.owner !== undefined ||
    declaration.typeParameters.length > 0
  ) {
    return undefined;
  }
  const own = signatureOf(checker, declaration);
  const type = own.parameters[owner]?.type;
  // A type that didn't resolve was reported already, and its module is unknown.
  if (type === undefined || mentionsError(type)) {
    return undefined;
  }
  const signature = requiredSignatureOf(
    checker,
    required,
    traitBoundSubstitution(selfBoundOf(trait), type),
  );
  const parameterTypes = signature.parameters.map((parameter) => parameter.type);
  const candidates = witnessCandidates(checker, type, { required, parameterTypes });
  if (candidates.some((candidate) => candidate.declaration === declaration)) {
    return undefined;
  }
  const goals = rootGoalsAt(searchSite(checker));
  const chosen = chooseWitnessAmong(
    checker,
    [directFunction(declaration)],
    { type, signature },
    goals,
  );
  // A witness's result fits the required one as a function value's does (proposal 22, Rule 1).
  const fits =
    chosen.kind !== 'none' &&
    resultFitBetween(checker, own.result(), signature.result()) !== undefined;
  return fits ? type : undefined;
}
