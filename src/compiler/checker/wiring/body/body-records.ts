/**
 * What checking one body records of its nodes (body-checker/index.ts), each record kept per pass of a
 * field loop (passes.ts), so the body reads as each pass checked it, and the passes nested in it
 * the same way. The facts a CheckedBody answers are read from these records and from the body's
 * units (wiring/body/facts/recorded-body.ts).
 */

import type { Entity } from '../../../binder/entities/index.ts';
import type { MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { FieldLoopHeader } from '../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { StringLiteral } from '../../../syntax/expressions/literals/literals.ts';
import type { Identifier, NodeOf } from '../../../syntax/tree/node.ts';
import type { FieldPassType, Pass, Passes } from '../../contexts/passes/passes.ts';
import type { ContextProvisions, FieldGiver } from '../../surface/body/checked-body.ts';
import type { RecordedFit, ValueSite } from '../../surface/body/checked-fit.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';

/** A field loop's pass as checked: its key and value, and the pass its records are kept in. */
interface CheckedPass extends FieldPassType {
  readonly pass: Pass;
}

/**
 * Keeps in `table` what `record` makes of `type` for `key`, and makes it again once the scope
 * holding `type` solves it (body-checker/index.ts `#keep`).
 */
export type Keep = <K, V>(
  table: { readonly set: (key: K, value: V) => void },
  key: K,
  type: Type,
  record: (solved: Type) => V,
) => void;

/** The records a body keeps of its nodes itself, beside those its units keep, each per pass. */
export function bodyRecords(passes: Passes) {
  return {
    types: passes.table<Expression, Type>((type, by) => by.type(type)),
    expected: passes.table<ValueSite, Type>((type, by) => by.type(type)),
    lookedUpOn: passes.table<MemberAccess, Type>((type, by) => by.type(type)),
    givenFields: passes.table<FieldGiver, FieldMember>((field, by) => by.field(field)),
    keyFields: passes.table<StringLiteral, readonly FieldMember[]>((fields, by) =>
      fields.map(by.field),
    ),
    chosenEntities: passes.table<Identifier, Entity>(),
    provisions: passes.table<NodeOf<string>, ContextProvisions>(),
    // A fit of a type a local's uses still decide waits for them to settle (`Scopes.fitsLater`),
    // and a field loop's passes are of a subject read settled (`BodyContext.settled`), so neither
    // records one of their variables.
    fits: passes.table<ValueSite, RecordedFit>(),
    fieldPasses: passes.table<FieldLoopHeader, readonly CheckedPass[]>(),
  };
}
