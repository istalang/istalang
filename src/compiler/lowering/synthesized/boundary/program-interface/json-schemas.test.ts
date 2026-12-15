/**
 * The std types json-schemas.ts writes as a string, held to the std's own codecs: every type whose
 * `toJson` writes `json.encodeText(self)`, read from the std modules' sources, and no other.
 */

import { describe, expect, it } from 'vitest';
import { compareOrdered } from '../../../../../foundation/language/values/order.ts';
import { stdModuleSources } from '../../../../../stdlib/std-sources.ts';
import { stdModuleId } from '../../../../program/module-ids.ts';
import { textTypes } from './json-schemas.ts';

/** `<module>.<Type>` of each std type whose codec writes its text. */
function writtenAsText(): string[] {
  return Object.entries(stdModuleSources).flatMap(([module, source]) =>
    [
      ...source.matchAll(
        /^fn toJson\(self: (?<type>\w+)\) -> json\.Json: json\.encodeText\(self\)$/gmu,
      ),
    ].map(({ groups }) => `${stdModuleId(module)}.${groups?.type ?? ''}`),
  );
}

describe('the std types crossing as text', () => {
  it('are those whose toJson writes json.encodeText, and no other', () => {
    expect([...textTypes].sort(compareOrdered)).toEqual(writtenAsText().sort(compareOrdered));
  });
});
