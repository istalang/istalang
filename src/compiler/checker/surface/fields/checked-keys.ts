/** The keys a field read is given (§10.2): where a key comes from, a literal key, and which fields several keys can name. */

import { distinctItems } from '../../../../foundation/structures/equality.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { SharedStructDeclaration } from '../../../syntax/declarations/structs.ts';
import type { Checker } from '../../check.ts';
import type { KeysUse } from '../../types/type/alias-uses.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';

/** A contextual type at a literal, or the actual receiver of a field lookup. */
export type KeySource = Type | KeysUse;

/** What one literal may name in the module that writes it. */
export interface LiteralKey {
  readonly nameable: boolean;
  readonly fields: readonly FieldMember[];
}

/** Instantiations of one declared field share its navigation target. */
export function distinctFields(fields: readonly FieldMember[]): readonly FieldMember[] {
  return distinctItems(
    fields,
    (first, second) =>
      first === second ||
      (first.declared !== undefined &&
        first.declared.node === second.declared?.node &&
        first.declared.module === second.declared.module),
  );
}

/** The field selected by a spelling owns its name only on a nominal row. */
export function nameableField(
  checker: Pick<Checker, 'canNameField' | 'moduleOf'>,
  module: ModuleId,
  field: FieldMember | undefined,
  storage?: SharedStructDeclaration,
): boolean {
  const declared = field?.declared;
  const fieldModule = declared?.kind === 'nominal' ? declared.module : undefined;
  const owner = storage === undefined ? fieldModule : checker.moduleOf(storage);
  return field === undefined || checker.canNameField(module, owner, field.name);
}
