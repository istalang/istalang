/**
 * How a value of a type known only per instantiation, or of a meet, stores a field (§8.1; proposal
 * 21, Rule 6): its own type's field where a struct constraint names it, which code may write; a
 * part's where a part laid out as a struct has it, read but never written, since an instance may
 * narrow what the part holds. Apart from the reads (field-reads.ts), since a write's rule
 * (writes.ts) reads it too.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { structFieldOf } from '../../../surface/checked-field.ts';
import type { Type } from '../../type/index.ts';
import { askLaidOut } from '../../type/value-guarantees.ts';
import { structConstraintsOn } from '../known-constraints.ts';
import { isStructType } from '../struct-keys.ts';

/**
 * How a value of `type`, known only per instantiation or a meet, stores the field `name`: `named`
 * where a struct constraint names it; `part` where only a part laid out as a struct or shape has it,
 * so `x.a` on `{ a: Int? } & T` reads it, but no write, since an instance may narrow it
 * (`{ a: Int }`); undefined where it stores none.
 */
export function storedFieldOf(
  checker: CheckerContext,
  type: Type,
  name: string,
): 'named' | 'part' | undefined {
  const named = structConstraintsOn(checker, type).some((model) =>
    model.named.some((entry) => entry.name === name),
  );
  if (named) {
    return 'named';
  }
  const inPart = askLaidOut(
    type,
    (part) => isStructType(part) && structFieldOf(checker, part, name) !== undefined,
    (answers) => answers.some(Boolean),
  );
  return inPart ? 'part' : undefined;
}
