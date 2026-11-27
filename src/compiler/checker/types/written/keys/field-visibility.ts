/** A field reference and a literal key enforce visibility on the selected declaration (§5.2). */

import { isPrivate } from '../../../../../foundation/language/names/naming.ts';
import type { SharedStructDeclaration } from '../../../../syntax/declarations/structs.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type { CheckedModule } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { type KeySource, nameableField } from '../../../surface/fields/checked-keys.ts';
import type { FieldMember } from '../../type/index.ts';

export function checkFieldName(
  where: CheckedModule,
  field: FieldMember | undefined,
  spelling: Pick<Identifier, 'span' | 'text'>,
  storage?: SharedStructDeclaration,
): void {
  if (!nameableField(where.checker, where.module, field, storage)) {
    where.report(checkerDiagnostics.privateField(spelling.span, spelling.text));
  }
}

/** A dynamic key names no declaration. Check the key when its literal spelling is chosen. */
export function checkKeyName(
  where: CheckedModule,
  source: KeySource,
  key: { readonly value: string; readonly span: Identifier['span'] },
) {
  const reading = where.checker.literalKey(where.module, source, key.value);
  if (isPrivate(key.value) && !reading.nameable) {
    where.report(checkerDiagnostics.privateField(key.span, key.value));
  }
  return reading.fields;
}
