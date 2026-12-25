/**
 * The required functions a call's witnesses meet, each paired with the call meeting it: witnesses
 * stand per type parameter, per trait bound in its condition's order, per required function in its
 * trait's (`requiredFunctionsOf`), so this is the one reader of that layout for rules asking which
 * requirement a witness stands in for. A value put into an `any` carries its witnesses in the same
 * order (§8.3), read here too.
 */

import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import {
  type ResolvedCall,
  type Witnesses,
  witnessCallAt,
} from '../../surface/calls/resolved-call.ts';
import { guaranteedBy } from '../conditions/reading/guarantees.ts';
import { type SitedConversion, witnessesPutIn } from '../fitting/any-conversions.ts';
import type { TraitBound, Type } from '../type/index.ts';
import { requiredFunctionsOf } from './trait-record.ts';

/** A function a trait bound on `parameter` requires, and the call meeting it. */
export interface MetRequirement {
  readonly parameter: TypeBinder;
  readonly traitBound: TraitBound;
  readonly required: FunctionDeclaration;
  readonly witness: ResolvedCall;
}

/** Each required function `witnesses` meets with a call, in their order. */
export function metRequirements(
  checker: Pick<CheckerContext, 'conditionOf' | 'traitRecordOf'>,
  witnesses: Witnesses,
): readonly MetRequirement[] {
  return [...witnesses].flatMap(([parameter, met]) =>
    guaranteedBy(checker.conditionOf(parameter)).traits.flatMap((traitBound, index) =>
      requiredFunctionsOf(checker, traitBound.trait).flatMap((required, member) => {
        const witness = witnessCallAt(met[index], member);
        return witness === undefined ? [] : [{ parameter, traitBound, required, witness }];
      }),
    ),
  );
}

/** A function a value put into an `any` at `site` meets, and the call meeting it there. */
export interface PutRequirement
  extends Pick<MetRequirement, 'traitBound' | 'required' | 'witness'> {
  readonly site: SitedConversion['site'];
  /** The value's own type. */
  readonly member: Type;
}

/**
 * Each required function the values `conversions` put into an `any` meet with a call (§8.3), as
 * lowering finds them. A value whose witnesses can't be named here, a type parameter's, gives
 * none: the call instantiating the code putting it in names them.
 */
export function putRequirements(
  checker: Pick<CheckerContext, 'traitRecordOf' | 'traitObjects'>,
  conversions: readonly SitedConversion[],
): readonly PutRequirement[] {
  return conversions.flatMap(({ site, conversion }) =>
    (witnessesPutIn(checker, conversion) ?? []).flatMap(({ traitBound, position, witness }) => {
      const required = requiredFunctionsOf(checker, traitBound.trait)[position];
      return witness.kind !== 'call' || required === undefined
        ? []
        : [{ site, member: conversion.member, traitBound, required, witness: witness.call }];
    }),
  );
}
