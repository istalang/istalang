/**
 * Binding a written field name both checks its nominal visibility and supplies the editor's
 * denotation. A field read on a target joining its scope has a type holding the scope's variables,
 * so it is kept as every such record is (`Keep`), written again once they settle.
 */

import { unparenthesized } from '../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { CheckedModule } from '../../contexts/context.ts';
import { checkFieldName, checkKeyName } from '../../types/written/keys/field-visibility.ts';
import type { bodyRecords, Keep } from './body-records.ts';

export function writtenFieldNames(
  where: CheckedModule,
  records: ReturnType<typeof bodyRecords>,
  keep: Keep,
): Pick<BodyContext, 'recordKey' | 'recordField'> {
  return {
    recordField(giver, field, storage) {
      if (giver.kind === 'Identifier') {
        checkFieldName(where, field, giver, storage);
      }
      keep(records.givenFields, giver, field.type, (type) => ({ ...field, type }));
    },
    recordKey(value, source) {
      const literal = unparenthesized(value);
      if (source !== undefined && literal.kind === 'StringLiteral') {
        const fields = checkKeyName(where, source, literal);
        if (fields.length > 0) {
          records.keyFields.set(literal, fields);
        }
      }
    },
  };
}
