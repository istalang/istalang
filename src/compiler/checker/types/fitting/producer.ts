/** Type agreement, fitting and overload selection inspect a producer before its numeric
 * spelling is materialized. Other producers are fully described by their static type. */
import type { NumericSource } from '../../../syntax/expressions/literals/numbers.ts';
import { unionStoodFor } from '../conditions/reading/open-bounds.ts';
import { outerLayoutOf } from '../type/computed-types.ts';
import type { Type } from '../type/index.ts';
import type { TypeRules } from '../type/type-rules.ts';

export interface TypedProducer {
  readonly type: Type;
  readonly numeric?: NumericSource | undefined;
}

/**
 * A producer written of literals in place, its type their bases': a parameter by value sees it as
 * written (`literal`), a literal's literal type or a tuple of them (§4.3), and one by `&` its type.
 */
export interface WrittenProducer extends TypedProducer {
  readonly literal?: Type | undefined;
}

/** Syntax supplies digits where a number was written; a singleton's static type proves an integer
 * for every producer, including a parameter or an effectful call. */
export function numericEvidence(
  { type, numeric }: TypedProducer,
  rules: Pick<TypeRules, 'openBoundOf'>,
): NumericSource | undefined {
  if (numeric !== undefined) {
    return numeric;
  }
  const value = knownInteger(type, rules);
  return value === undefined ? undefined : { kind: 'integer', value };
}

/** Every member of a meet satisfies each part, and a member parameter satisfies its declared
 * bound. A union proves one integer only when every member proves that same integer. */
function knownInteger(
  type: Type,
  rules: Pick<TypeRules, 'openBoundOf'>,
  path?: ReadonlySet<Type>,
): bigint | undefined {
  const part = outerLayoutOf(type);
  if (part.kind === 'literal') {
    return typeof part.value === 'bigint' ? part.value : undefined;
  }
  if (path?.has(part)) {
    return undefined;
  }
  const read = (bound: Type) => knownInteger(bound, rules, new Set(path).add(part));
  switch (part.kind) {
    case 'meet':
      for (const bound of part.parts) {
        const value = read(bound);
        if (value !== undefined) {
          return value;
        }
      }
      return undefined;
    case 'union':
      return sharedInteger(part.members, read);
    default: {
      const bound = unionStoodFor(part, rules);
      return bound === undefined ? undefined : read(bound);
    }
  }
}

function sharedInteger(
  members: readonly Type[],
  read: (member: Type) => bigint | undefined,
): bigint | undefined {
  const [head, ...tail] = members;
  const value = head === undefined ? undefined : read(head);
  return value !== undefined && tail.every((member) => read(member) === value) ? value : undefined;
}
