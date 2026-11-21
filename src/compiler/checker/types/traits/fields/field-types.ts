/**
 * A struct's keys and the type of the field a key names, `keyof(S)` and `S[K]` (§5.2, §8.1, §10.2),
 * as `TypeRules.keysOf` and `TypeRules.fieldType` reduce them (wiring/program/program-type-rules.ts):
 * a known struct's, a mapped struct type's, and those of a struct not known yet, by its struct
 * constraints, beside one opaque type for its other keys (../struct-keys.ts). A value of a meet is a
 * value of each part laid out (proposal 21, Rule 6, `askLaidOut`), so its field is a value of each
 * type a part gives the field.
 */

import { compareOrdered } from '../../../../../foundation/language/order.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { meetOfAll, unionOf } from '../../algebra/index.ts';
import { aliasedAs } from '../../type/alias-uses.ts';
import { isOpaque } from '../../type/computed-types.ts';
import type { DifferenceType, MeetType, Type } from '../../type/index.ts';
import { errorType, isPrimitive, literalType, neverType } from '../../type/primitives.ts';
import { askLaidOut, type LaidOutPart } from '../../type/value-guarantees.ts';
import { entryRules, structConstraintsOn } from '../known-constraints.ts';
import {
  isKeyWithin,
  isStructType,
  keyName,
  mappedFieldType,
  withoutKeys,
} from '../struct-keys.ts';

/**
 * The keys of `of` but those `without` names (../struct-keys.ts): a known struct type's literals,
 * `Never` for none; one not known yet's named literals beside its opaque other keys; a mapped
 * struct type's named fields' beside its own keys; a meet's or a difference's those of the parts
 * having keys (Rule 6), a meet of structs with other keys being empty. The error type for any
 * other type.
 */
export function keysOf(checker: CheckerContext, of: Type, without: readonly string[]): Type {
  if (of.kind === 'error') {
    return of;
  }
  return askLaidOut(
    of,
    (part) => partKeysOf(checker, part, without),
    (keys) => {
      const found = keys.filter((each) => each.kind !== 'error');
      const [only] = found;
      if (only === undefined) {
        return errorType;
      }
      return found.length === 1 ? only : unionOf(found, checker.typeRules);
    },
  );
}

/** The keys of `of`, no meet, but those `without` names, as `keysOf` says. */
function partKeysOf(checker: CheckerContext, of: LaidOutPart, without: readonly string[]): Type {
  const rules = checker.typeRules;
  const left = (name: string) => !without.includes(name);
  if (isStructType(of)) {
    const fields = (checker.fieldsOf(of) ?? []).filter((field) => left(field.name));
    const keys = unionOf(
      fields.map((field) => literalType(field.name)),
      rules,
    );
    return without.length === 0 ? aliasedAs(keys, { kind: 'keys', of }) : keys;
  }
  if (of.kind === 'mapped') {
    const named = of.named.filter((field) => left(field.name));
    return unionOf(
      [...named.map((field) => literalType(field.name)), withoutKeys(checker, of.keys, without)],
      rules,
    );
  }
  const models = isOpaque(of) ? structConstraintsOn(checker, of) : [];
  if (models.length === 0) {
    return errorType;
  }
  const named = [...new Set(models.flatMap((model) => model.named.map((entry) => entry.name)))];
  const others: Type = { kind: 'keys', of, without: inNameOrder([...named, ...without]) };
  return unionOf([...inNameOrder(named.filter(left)).map(literalType), others], rules);
}

/**
 * The type of the field `key` names in `of` (§5.2): a known struct's field's, the union of their
 * types for several keys, `Never` for none. A key not known yet names an opaque field of its own,
 * and so does one a struct constraint names without an exact type. The error type when `of` has no
 * keys, or `key` is no key of `of`.
 */
export function fieldTypeOf(checker: CheckerContext, of: Type, key: Type): Type {
  if (of.kind === 'error' || key.kind === 'error') {
    return errorType;
  }
  if (of.kind === 'meet' || of.kind === 'difference') {
    return partsFieldType(checker, of, key);
  }
  if (key.kind === 'union') {
    const types = key.members.map((member) => fieldTypeOf(checker, of, member));
    return types.some((type) => type.kind === 'error')
      ? errorType
      : unionOf(types, checker.typeRules);
  }
  if (isPrimitive(key, 'Never')) {
    return neverType;
  }
  const name = keyName(key);
  if (name !== undefined) {
    return namedFieldType(checker, of, name);
  }
  const keys = keysOf(checker, of, []);
  if (keys.kind === 'error' || !isKeyWithin(checker, key, keys)) {
    return errorType;
  }
  if (
    of.kind === 'mapped' &&
    checker.fitting.memberUnionOf(key) !== undefined &&
    isKeyWithin(checker, key, of.keys)
  ) {
    return mappedFieldType(checker, of, key);
  }
  return opaqueFieldType(checker, of, key) ?? { kind: 'field', of, key };
}

/** `names` each once, in the name order keys are in (§5.2). */
function inNameOrder(names: readonly string[]): readonly string[] {
  return [...new Set(names)].sort(compareOrdered);
}

/**
 * The type of the field `key` names in a meet or a difference (§4.2, proposal 21 Rule 6): a value
 * of it is a value of each part, so its field is a value of each type a part, as it is laid out,
 * gives the field, their meet; the error type where no part has it.
 */
function partsFieldType(checker: CheckerContext, of: MeetType | DifferenceType, key: Type): Type {
  return askLaidOut(
    of,
    (part) => fieldTypeOf(checker, part, key),
    (types) => {
      const found = types.filter((type) => type.kind !== 'error');
      return found.length === 0 ? errorType : meetOfAll(found, checker.typeRules);
    },
  );
}

/** The type of the field `name` names in `of`, as `fieldTypeOf` says. */
function namedFieldType(checker: CheckerContext, of: Type, name: string): Type {
  if (isStructType(of)) {
    return checker.fieldNamed(of, name)?.member.type ?? errorType;
  }
  if (of.kind === 'mapped') {
    const field = of.named.find((each) => each.name === name);
    if (field !== undefined) {
      return field.type;
    }
    return isKeyWithin(checker, literalType(name), of.keys)
      ? mappedFieldType(checker, of, literalType(name))
      : errorType;
  }
  return (isOpaque(of) && opaqueFieldType(checker, of, literalType(name))) || errorType;
}

/**
 * The type of the field `key` names in `of`, a struct not known yet: the exact type its struct
 * constraints give it, else the opaque field meeting what they ask; undefined when they ask
 * nothing of it, so it may not be there.
 */
function opaqueFieldType(checker: CheckerContext, of: Type, key: Type): Type | undefined {
  const opaque: Type = { kind: 'field', of, key };
  const rules = entryRules(checker, opaque);
  const exact = rules.find((rule) => rule.kind === 'type');
  if (exact !== undefined) {
    return exact.type;
  }
  return rules.length === 0 ? undefined : opaque;
}
