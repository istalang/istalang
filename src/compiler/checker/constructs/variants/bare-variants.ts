/**
 * The variant a bare name means (§5.3): the one an expected enum has; where none has it, the one
 * of the only enum having it that the module names, so `Ok(1)` is a `Result` unless the module
 * names another enum with an `Ok`. A call, a value, a pattern and a function value read it here.
 *
 * - A postponed bare variant's `Admits` (constructs/expressions/structs/variants.ts) asks the
 *   expected enum alone: choosing among overloads, the module's fallback would let a candidate
 *   expecting no enum take it, `f(Int)` beside `f(Result)` taking `f(Ok(1))` as either.
 */

import { staticName } from '../../../../foundation/language/names/static-names.ts';
import type { Entity } from '../../../binder/entities/index.ts';
import type {
  VariantEntity,
  VariantNaming,
  VariantsEntity,
} from '../../../binder/entities/types.ts';
import type { EnumDeclaration, Variant } from '../../../syntax/declarations/type-declarations.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CheckedModule, CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { Type } from '../../types/type/index.ts';
import { expectsError } from '../../types/type/primitives.ts';
import { enumsExpected } from '../../types/written/names/named-types.ts';

/** Where a bare variant is chosen: the module's, which reports and records the variant chosen. */
interface VariantChoosing extends CheckedModule {
  readonly recordChosen: (name: Identifier, entity: Entity) => void;
}

/**
 * The variant a name written at `at` means: the one its qualification names, or, bare, the one
 * `variantMeant` finds (§5.3), recorded for the bare name. A pattern names a variant the same way,
 * its value's type expected.
 */
export function chooseVariant(
  context: VariantChoosing,
  at: { readonly span: AnchoredSpan; readonly name: Identifier },
  naming: VariantNaming,
  expected: Type | undefined,
): { enum: EnumDeclaration; variant: Variant } | undefined {
  if (naming.kind === 'variant') {
    return { enum: naming.enum, variant: naming.variant };
  }
  const chosen = variantMeant(context.checker.inputs, naming, expected);
  if (chosen === undefined) {
    if (!expectsError(expected)) {
      const qualified = qualifiedHere(context, naming);
      context.report(checkerDiagnostics.bareVariant(at.span, at.name.text, qualified));
    }
    return undefined;
  }
  context.recordChosen(at.name, chosen);
  return { enum: chosen.enum, variant: chosen.variant };
}

/**
 * The variant a bare name means where `expected` is expected (§5.3): an expected enum's, else that
 * of the only enum having it that the module names, which a misfit then reports as any value's.
 */
export function variantMeant(
  inputs: Pick<CheckerContext['inputs'], 'variantNamed' | 'variantsQualifiableIn'>,
  naming: VariantsEntity,
  expected: Type | undefined,
): VariantEntity | undefined {
  const chosen = inputs.variantNamed(naming, enumsExpected(expected));
  if (chosen !== undefined || expectsError(expected)) {
    return chosen;
  }
  const [only, ...others] = inputs.variantsQualifiableIn(naming);
  return others.length === 0 ? only : undefined;
}

/**
 * The variants a bare `name`, which the module's names bind to a type, may also mean (§5.3): an
 * expected enum's of that name, else those of the enums the module names. A name a variant and a
 * type share is qualified, so a report naming a type where a variant was meant suggests these:
 * `Cancelled(c)` in a module declaring `enum Outcome { Cancelled(…) }`, the prelude's `Cancelled`
 * bound, says `Outcome.Cancelled`.
 */
export function variantsSharingName(
  context: CheckedModule,
  name: string,
  expected: Type | undefined,
): readonly string[] {
  const naming: VariantsEntity = { kind: 'variants', module: context.module, name };
  const { inputs } = context.checker;
  const meant = inputs.variantNamed(naming, enumsExpected(expected));
  const candidates = meant === undefined ? inputs.variantsQualifiableIn(naming) : [meant];
  return candidates.map((candidate) =>
    staticName(candidate.enum.name.text, candidate.variant.name.text),
  );
}

/**
 * How the module `context` checks can qualify a bare variant: through each enum having one of its
 * name that the module's top level names, so a message suggests only what it can write, whatever
 * other modules declare (`variantsQualifiableIn`).
 */
function qualifiedHere(context: CheckedModule, naming: VariantsEntity): readonly string[] {
  return context.checker.inputs
    .variantsQualifiableIn(naming)
    .map((candidate) => staticName(candidate.enum.name.text, candidate.variant.name.text));
}
