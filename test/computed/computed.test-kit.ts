/**
 * Helpers of the computed-type tests alone (docs/proposals/4-computed-types.md), beside the
 * written-type probes they share with the union tests (../written-types.test-kit.ts): the
 * observation of two identical types, where a name resolves, and a format round trip. Random struct
 * shapes for property tests are generated-fields.test-kit.ts's.
 */

import { parseText } from '../../src/compiler/parser/parse.test-kit.ts';
import { dump } from '../../src/compiler/syntax/tree/tree.test-kit.ts';
import { programAt } from '../../src/editor/language-service/language-service.test-kit.ts';
import { nameAt } from '../../src/editor/language-service/navigation/declarations.ts';
import { placeOf } from '../../src/editor/language-service/navigation/navigation.test-kit.ts';
import { formatText } from '../../src/formatter/format.ts';
import type { TypeComparison } from '../written-types.test-kit.ts';

/** Expected observation when two written types are identical and mutually assignable. */
export const sameComputedType: TypeComparison = {
  syntaxErrors: [],
  same: true,
  sameKey: true,
  assignCodes: [],
};

/** Declaration places (`module:line:col:text`) that the identifier at `‸` resolves to. */
export function declaredPlacesAt(...lines: readonly string[]): readonly string[] {
  const { program, module, offset } = programAt(...lines);
  const found = nameAt(program, module, offset);
  return (found?.declarations ?? []).map(({ at }) => placeOf(program, at));
}

/** Formatting `source` twice, and the syntax tree's dump before and after. */
interface FormattedRoundTrip {
  readonly formatted: string | undefined;
  readonly twice: string | undefined;
  readonly dumpBefore: string;
  readonly dumpAfter: string | undefined;
}

/** Formats `source` twice and dumps its syntax tree before and after. */
export function formatRoundTrip(source: string): FormattedRoundTrip {
  const treeBefore = parseText(source);
  const formatted = formatText(source);
  const twice = formatted === undefined ? undefined : formatText(formatted);
  const treeAfter = formatted === undefined ? undefined : parseText(formatted);
  return {
    formatted,
    twice,
    dumpBefore: dump(treeBefore, treeBefore.root),
    dumpAfter: treeAfter === undefined ? undefined : dump(treeAfter, treeAfter.root),
  };
}
