/**
 * How a checked body records the conversions of the values it gives (§4.2, §8.2, §6.4): where a
 * value is given, each conversion fitting it there, and the parts an assignment writes. Lowering
 * and an instantiation read them (checked-body.ts `BodyFacts.fitsAt`, `assignedOf`).
 */

import type { Spread } from '../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { NumericSource } from '../../../syntax/expressions/literals/numbers.ts';
import type { Block, Return } from '../../../syntax/statements/index.ts';
import type { Fit } from '../../types/fitting/fit/index.ts';
import type { Type } from '../../types/type/index.ts';
import type { TargetStep } from '../patterns/checked-steps.ts';

/**
 * How a value a flow copies converts (§4.1, §8.2, §6.4): as checked, or, where a key that may name
 * several fields reads the place written (§10.2), into whichever field the key names, each
 * conversion derived from the field types the instantiation makes concrete. A key of several names
 * in a generic body may name one field once instantiated, which then takes the value as that one
 * field's conversion says.
 */
export interface KeyedFieldFit {
  readonly kind: 'intoKeyedField';
  readonly numeric: NumericSource | undefined;
  /** How the value fits each field the key may name, those it fits with no conversion left out. */
  readonly fields: readonly FitStep[];
}

export type WrittenFit = Fit | KeyedFieldFit;

/** The field selected by a dynamic key supplies its concrete destination at the write. */
export function isKeyedFit(fit: WrittenFit | readonly FitStep[] | undefined): fit is KeyedFieldFit {
  return fit !== undefined && 'kind' in fit;
}

/**
 * One conversion: a value of `from` made a value of `to` as `fit` says (§4.2, §8.2, §6.4), each type
 * as the view reading the body makes it. A body records one where its check fits a value; an
 * instantiation fits its own two types again, keeping the member of a union the generic check chose
 * (wiring/body/facts/instantiated-fits.ts), which may take two.
 */
export interface FitStep {
  readonly from: Type;
  readonly to: Type;
  readonly fit: Fit;
}

/** How a value given at a site fits there: by a conversion, or not at all (reported there). */
export type RecordedFit = FitStep | 'misfit';

/**
 * How a view reads a value given at a site fitting there: each conversion it takes, none where it
 * keeps its layout; or a misfit, reported there, which takes none.
 */
export type SiteFit = readonly FitStep[] | 'misfit';

/** A named assignment target, the path to its part of the value, and how the part fits the place. */
export interface AssignedPart {
  readonly target: Expression;
  readonly path: readonly TargetStep[];
  readonly type: Type;
  readonly fits: readonly FitStep[] | KeyedFieldFit;
}

/**
 * A node giving a value where one is expected (§4.2): an expression, the `Unit` a bare `return`, or
 * a block with no tail expression, gives, or an array literal's spread, each of whose items fits
 * alike.
 */
export type ValueSite = Expression | Return | Block | Spread;

/** A written producer, rather than an implicit block, spread or bare return. */
export function isValueExpression(site: ValueSite | undefined): site is Expression {
  return (
    site !== undefined && site.kind !== 'Return' && site.kind !== 'Block' && site.kind !== 'Spread'
  );
}
