/**
 * A record row (§5.2, §8.1) reads one named field without enumerating its siblings, so defaults
 * may read an earlier field while another is being typed. Enumeration keeps a row's explicit
 * names and the domain outside those entries in their own orders. Each open part of a meet
 * supplies its own owner and exclusions; only the loop over those domains combines their pass,
 * whose field no one part types.
 */
import { compareOrdered } from '../../../../../foundation/language/values/order.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { meetOfAll, unionOf, unionOfEach } from '../../algebra/index.ts';
import { guaranteedBy, isMistaken, shapeEntryOf } from '../../conditions/reading/guarantees.ts';
import { aliasedAs } from '../../type/alias-uses.ts';
import { isOpaque } from '../../type/computed/computed-types.ts';
import type { FieldMember, Type } from '../../type/index.ts';
import { keyName, literalType } from '../../type/literals.ts';
import { errorType, isPrimitive, neverType } from '../../type/primitives.ts';
import { outerLayoutOf } from '../../type/recursive-types.ts';
import { askLaidOut } from '../../type/value-guarantees.ts';
import { entryConditionOf, fieldConditionOf, knownShapeOf } from '../conditions/known.ts';
import { mappedFields } from './mapped-fields.ts';
import { isKeyWithin, isStructType, rowKeys } from './struct-keys.ts';

interface RowValue {
  /** True when the selected key is a single name established in every instance. */
  readonly fixed: boolean;
  readonly type: Type;
}
type KeyRead = (key: Type) => RowValue | undefined;
type FieldDomain = { readonly keys: (without: readonly string[]) => Type } & (
  | { readonly kind: 'closed'; readonly entries: () => readonly FieldMember[] }
  | { readonly kind: 'open' }
);
type RecordRow = FieldDomain & { readonly at: KeyRead };
type FieldSource = FieldDomain & { readonly provided: KeyRead };

/** The row of a single part, with its projections evaluated on demand. */
function fieldSource(checker: CheckerContext, of: Type): FieldSource | undefined {
  const open = checker.openSpreadOf(of);
  if (open !== undefined) {
    return fieldSource(checker, open.row);
  }
  if (isStructType(of)) {
    const entries = () => checker.fieldsOf(of) ?? [];
    const keys = (without: readonly string[]) => {
      const domain = rowKeys(
        checker,
        entries().map((field) => field.name),
        without,
      );
      return without.length === 0 ? aliasedAs(domain, { kind: 'keyof', of }) : domain;
    };
    return {
      kind: 'closed',
      entries,
      keys,
      provided: (key) => {
        const name = keyName(key);
        const found = name === undefined ? undefined : checker.fieldNamed(of, name);
        return found && { fixed: true, type: found.member.type };
      },
    };
  }
  if (of.kind === 'mapped') {
    const row = mappedFields(checker, of);
    return { kind: 'open', keys: row.keys, provided: row.at };
  }
  if (of.kind !== 'difference') {
    return isOpaque(of) ? shapeSource(checker, of) : undefined;
  }
  // A difference narrowing an open type (`askLaidOut`): a field its left side knows keeps that
  // side's form (proposal 21 Rule 6), so `(S - None)["x"]` is `S["x"]` where `S` stores `x`; the
  // rest is read narrowed, as `id` of `S["meta"] - None` under `meta: { id: Int }?`.
  const whole = shapeSource(checker, of);
  const left = shapeSource(checker, outerLayoutOf(of));
  return whole === undefined || left === undefined
    ? whole
    : { ...whole, keys: left.keys, provided: (key) => left.provided(key) ?? whole.provided(key) };
}

/** The row an open type's known shape gives it (`knownShapeOf`); undefined where it knows none. */
function shapeSource(checker: CheckerContext, of: Type): FieldSource | undefined {
  const shape = knownShapeOf(checker, of);
  if (shape === undefined) {
    return undefined;
  }
  const mistaken = isMistaken(shape);
  const keys = (without: readonly string[]) => {
    if (mistaken) {
      return errorType;
    }
    const names = shape.entries.map((entry) => entry.field).toSorted(compareOrdered);
    return rowKeys(checker, names, without, {
      kind: 'keys',
      of,
      without: [...new Set([...names, ...without])].sort(compareOrdered),
    });
  };
  return {
    kind: 'open',
    keys,
    provided: (key) => {
      const name = keyName(key);
      const entry = name === undefined ? undefined : shapeEntryOf(shape, name)?.condition;
      if (!mistaken && entry === undefined) {
        return;
      }
      const exactly = mistaken ? errorType : entry && guaranteedBy(entry).exactly;
      return { fixed: true, type: exactly ?? { kind: 'field', of, key } };
    },
  };
}

/** The value selected in one row, including member parameters, unions and empty selections. */
export function recordRowOfPart(checker: CheckerContext, of: Type): RecordRow | undefined {
  const source = fieldSource(checker, of);
  if (source === undefined) {
    return undefined;
  }
  const { provided, ...domain } = source;
  const at = (key: Type): RowValue | undefined => {
    if (key.kind === 'error' || isPrimitive(key, 'Never')) {
      return { fixed: false, type: key };
    }
    if (key.kind === 'union') {
      const type = unionOfEach(key.members, (member) => at(member)?.type, checker.typeRules);
      return type === undefined ? undefined : { fixed: false, type };
    }
    if (keyName(key) !== undefined) {
      return provided(key);
    }
    if (!isKeyWithin(checker, key, source.keys([]))) {
      return undefined;
    }
    const field = { kind: 'field', of, key } as const;
    return (
      provided(key) ?? {
        fixed: false,
        type: guaranteedBy(entryConditionOf(checker, field)).exactly ?? field,
      }
    );
  };
  return { ...domain, at };
}

/** The keys of a value's rows, with the written keyof alias on an unfiltered closed row. */
export function keysOf(
  checker: CheckerContext,
  of: Type,
  without: readonly string[],
): Type | undefined {
  if (of.kind === 'error') {
    return of;
  }
  return askLaidOut(
    of,
    (part) => recordRowOfPart(checker, part)?.keys(without),
    (keys) => {
      const found = keys.filter((key) => key !== undefined);
      return found.length < 2 ? found[0] : unionOf(found, checker.typeRules);
    },
  );
}

/** A field guaranteed by any row part is readable; only one fixed by every part is writable. */
export function storedFieldOf(
  checker: CheckerContext,
  of: Type,
  name: string,
): RowValue | undefined {
  const fields = askLaidOut(
    of,
    (part) => [recordRowOfPart(checker, part)?.at(literalType(name))],
    (parts) => parts.flat(),
  );
  if (!fields.some((field) => field?.fixed)) {
    return;
  }
  return {
    fixed: fields.every((field) => field?.fixed),
    get type() {
      return meetOfAll(
        fields.flatMap((field) => field?.type ?? []),
        checker.typeRules,
      );
    },
  };
}

/** S[K], distributing over the key per row before meeting the answers of a bounded layout. */
export function fieldTypeOf(checker: CheckerContext, of: Type, key: Type): Type | undefined {
  if (of.kind === 'error' || key.kind === 'error') {
    return errorType;
  }
  if (of.kind === 'union') {
    return sharedFieldOf(checker, of, key);
  }
  if (of.kind === 'meet' || of.kind === 'difference') {
    return askLaidOut(
      of,
      (part) => rowFieldType(checker, part, key),
      (types) => {
        const found = types.filter((type) => type !== undefined);
        return found.length === 0
          ? spannedFieldOf(checker, of, key)
          : meetOfAll(found, checker.typeRules);
      },
    );
  }
  return rowFieldType(checker, of, key);
}

/**
 * The field of a meet or difference a key names that no one part's row types, as a field loop's
 * others pass spanning several open parts' domains: opaque until an instantiation picks the field.
 */
function spannedFieldOf(checker: CheckerContext, of: Type, key: Type): Type | undefined {
  return checker.typeRules.isKeyOf(key, of) ? { kind: 'field', of, key } : undefined;
}

/**
 * The type of the field `key` names in the one row of `of`; for an open type under a union
 * condition, which has no row, the field every alternative names (`sharedFieldOf`).
 */
function rowFieldType(checker: CheckerContext, of: Type, key: Type): Type | undefined {
  if (isPrimitive(key, 'Never')) {
    return neverType;
  }
  const row = recordRowOfPart(checker, of);
  return row === undefined ? sharedFieldOf(checker, of, key) : row.at(key)?.type;
}

/**
 * The type of the field `key` names in every member of a union `of` is laid out as, the union of
 * theirs, or in every alternative of an open `of`'s union condition (`fieldConditionOf`), read per
 * instantiation (proposal 22 decision 35): one mechanism for both; undefined where one names none.
 */
export function sharedFieldOf(checker: CheckerContext, of: Type, key: Type): Type | undefined {
  const laidOut = outerLayoutOf(of);
  if (laidOut.kind === 'union') {
    const fieldOfMember = (member: Type) => checker.typeRules.fieldType(member, key);
    return unionOfEach(laidOut.members, fieldOfMember, checker.typeRules);
  }
  return isOpaque(laidOut) &&
    keyName(key) !== undefined &&
    fieldConditionOf(checker, of, key) !== undefined
    ? { kind: 'field', of, key }
    : undefined;
}
