/**
 * Key types and anonymous struct types as written (§5.2): `keyof(S)`, `S[K]`, and a `{…}` type, a
 * mapped one among them. Each builds through the program's rules (../../type/type-rules.ts), which
 * reduce it once what it is built from is known, so a written type and a substituted one are one
 * type; here, what only writing it can get wrong is reported.
 *
 * - An anonymous struct's field takes no annotation (§5.5), which is reported here, where nothing
 *   else declares it, without computing its value: that could reach the very type being resolved.
 * - A mapped entry's keys are its parameter's union less the names the braces give fields
 *   (its condition's `memberOf`), each a String literal naming a field, or the keys of a struct not
 *   known yet; one entry at most. Its value is resolved once, its parameter standing for every key.
 */

import {
  followsConvention,
  isPrivate,
  isUnnamed,
} from '../../../../../foundation/language/names/naming.ts';
import {
  type GenericDeclaration,
  typeParametersOf,
} from '../../../../syntax/declarations/binders.ts';
import type { StringLiteral } from '../../../../syntax/expressions/literals/literals.ts';
import { isKeyword } from '../../../../syntax/tokens/words/keywords.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { FieldEntry, FieldsNode } from '../../../../syntax/types/conditions.ts';
import { writtenMemberOf } from '../../../../syntax/types/conditions.ts';
import type { IndexedType, TypeNode } from '../../../../syntax/types/index.ts';
import { type MappedField, structTypeFieldOf } from '../../../../syntax/types/structs.ts';
import type { CheckedModule, CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { KeySource } from '../../../surface/fields/checked-keys.ts';
import { memberUnionOf } from '../../conditions/reading/guarantees.ts';
import { unionStoodFor } from '../../conditions/reading/open-bounds.ts';
import { type Substitution, substitute, substitutionFor } from '../../parts/substitution.ts';
import { typeText } from '../../text/type-text.ts';
import { aliasedAs } from '../../type/alias-uses.ts';
import { keySourcesOf } from '../../type/computed/computed-types.ts';
import { anonymousStructType } from '../../type/fields/anonymous-structs.ts';
import {
  keyParameter,
  membersOf,
  type ParameterKey,
  parameterType,
  type Type,
} from '../../type/index.ts';
import { keyName } from '../../type/literals.ts';
import { errorType } from '../../type/primitives.ts';
import { nestedConditionAt } from '../names/nested-conditions.ts';
import { writtenInOf } from '../names/written-in.ts';
import { reportWritten, type Written } from '../written.ts';
import { structTypeMembers } from './declared-fields.ts';
import { checkKeyName } from './field-visibility.ts';

/** `keyof(S)` (§5.2): the union of `S`'s keys; the error type, reported, for no struct type. */
export function keysWritten(written: Written, node: TypeNode, owner: Type): Type {
  const keys = written.checker.typeRules.keysOf(owner, []);
  if (keys === undefined) {
    reportWritten(written, checkerDiagnostics.noStructKeys(node.span, typeText(owner)));
    return errorType;
  }
  return keys.alias?.kind === 'keyof' && keys.alias.of === owner
    ? keys
    : aliasedAs(keys, { kind: 'keyof', of: owner });
}

/**
 * `S[K]` (§5.2): the type of the field `K` names, or the union of those it may name; the error
 * type, reported, when `S` has no keys or `K` isn't one of them.
 */
export function fieldWritten(written: Written, node: IndexedType, owner: Type, key: Type): Type {
  const { checker } = written;
  checkWrittenKeys({ ...written, report: (d) => reportWritten(written, d) }, node.key, () => ({
    kind: 'keyof',
    of: owner,
  }));
  const keys = keysWritten(written, node.owner, owner);
  const type = checker.typeRules.fieldType(owner, key);
  if (type !== undefined) {
    return type;
  }
  if (keys.kind !== 'error') {
    reportWritten(
      written,
      checkerDiagnostics.notKeyOf(node.key.span, typeText(key), typeText(owner)),
    );
  }
  return errorType;
}

/**
 * A `{…}` type (§5.2): an anonymous struct, or a mapped struct type when one of its entries maps
 * keys; each type it writes resolved by `resolve`.
 */
export function structWritten(
  written: Written,
  node: FieldsNode,
  resolve: (node: TypeNode) => Type,
): Type {
  const { checker, module } = written;
  const writtenIn = writtenInOf(checker, module);
  const entryType = (each: FieldEntry): Type | undefined => {
    const nested = nestedConditionAt(writtenIn, each.condition);
    if (nested !== undefined) {
      return parameterType(nested);
    }
    const field = structTypeFieldOf(each);
    return field === undefined ? undefined : resolve(field.type);
  };
  for (const each of node.entries) {
    for (const annotation of each.annotations ?? []) {
      reportWritten(written, checkerDiagnostics.anonymousStructFieldAnnotation(annotation.span));
    }
    if (
      each.kind === 'FieldEntry' &&
      structTypeFieldOf(each) === undefined &&
      nestedConditionAt(writtenIn, each.condition) === undefined
    ) {
      reportWritten(written, checkerDiagnostics.conditionEntryInStructType(each.span));
    }
  }
  const named = structTypeMembers(module, node, entryType);
  const [entry, ...more] = node.entries.filter((each) => each.kind === 'MappedField');
  if (entry === undefined) {
    return anonymousStructType(node, named);
  }
  for (const extra of more) {
    reportWritten(written, checkerDiagnostics.severalMappedEntries(extra.span));
  }
  const keys = mappedKeysWritten(written, entry, resolve);
  if (keys.kind === 'error') {
    return keys;
  }
  const { parameter } = entry;
  const ranging = new Map<ParameterKey, Type>([[parameter, keyParameter(parameter, keys)]]);
  const value = substitute(resolve(entry.type), ranging, checker.typeRules);
  return checker.typeRules.mappedType({
    origin: node,
    named,
    parameter,
    keys,
    value,
    keySources: keySourcesOf(keys),
  });
}

/** A mapped entry's keys, each reported that names no field; the error type after a report. */
function mappedKeysWritten(
  written: Written,
  entry: MappedField,
  resolve: (node: TypeNode) => Type,
): Type {
  const { checker, pass } = written;
  const keys =
    memberUnionOf(
      checker.conditionOf(entry.parameter, 'whole', pass === undefined ? undefined : resolve),
    ) ?? errorType;
  if (keys.kind === 'error') {
    return keys;
  }
  const at: AnchoredSpan = writtenMemberOf(entry.parameter)?.span ?? entry.parameter.span;
  const names = membersOf(keys).flatMap((key) => keyName(key) ?? []);
  if (!membersOf(keys).every((key) => isKey(checker, key))) {
    reportWritten(written, checkerDiagnostics.mappedKeysNotNames(at, typeText(keys)));
    return errorType;
  }
  const misnamed = names.find((name) => !isFieldName(name));
  if (misnamed !== undefined) {
    reportWritten(written, checkerDiagnostics.mappedFieldName(at, misnamed));
    return errorType;
  }
  return keys;
}

/**
 * Whether `key` may stand among a mapped entry's keys: a String literal, `Never`, a struct's other
 * keys not known yet, or a type standing for one member (a member parameter, a member-bounded
 * associated type), one of its union's.
 */
function isKey(checker: CheckerContext, key: Type): boolean {
  switch (key.kind) {
    case 'literal':
      return typeof key.value === 'string';
    case 'keys':
      return true;
    case 'primitive':
      return key.name === 'Never';
    default:
      return unionStoodFor(key, checker.typeRules) !== undefined;
  }
}

/** Whether `name` can name a field, as a key a mapped entry makes one of (§2.1, §5.2). */
function isFieldName(name: string): boolean {
  return !(isUnnamed(name) || isKeyword(name)) && followsConvention(name, 'value');
}

/** The instantiated expected key domain, including a member parameter's declared bound. */
export function givenKeyType(
  checker: Pick<CheckerContext, 'typeRules'>,
  declared: Type | undefined,
  substitution: Substitution,
): Type | undefined {
  if (declared === undefined) {
    return;
  }
  const union = unionStoodFor(declared, checker.typeRules) ?? declared;
  return substitute(union, substitution, checker.typeRules);
}

/** Operands of a key-type expression that still name fields of the same record. */
export function keyTypeOperands(node: SyntaxNode): readonly TypeNode[] | undefined {
  switch (node.kind) {
    case 'OptionalType':
    case 'ParenthesizedType':
      return [node.inner];
    case 'UnionType':
      return node.members;
    case 'MeetType':
      return node.parts;
    case 'DifferenceType':
      return [node.of, node.minus];
    default:
      return undefined;
  }
}

function privateKeysIn(node: TypeNode): readonly StringLiteral[] {
  const operands = keyTypeOperands(node);
  if (operands !== undefined) {
    return operands.flatMap(privateKeysIn);
  }
  return node.kind === 'LiteralType' &&
    node.value.kind === 'StringLiteral' &&
    isPrivate(node.value.value)
    ? [node.value]
    : [];
}

/** Written key types are checked at their spelling, once their contextual record is known. */
export function checkWrittenKeys(
  where: CheckedModule,
  node: TypeNode,
  ownerOf: () => KeySource | undefined,
): void {
  const keys = privateKeysIn(node);
  const owner = keys.length === 0 ? undefined : ownerOf();
  if (owner !== undefined) {
    for (const key of keys) {
      checkKeyName(where, owner, key);
    }
  }
}

/** Explicit arguments of member parameters can denote keys of an earlier type argument. */
export function checkKeyArguments(
  where: CheckedModule,
  declaration: GenericDeclaration,
  written: readonly TypeNode[],
  args: readonly Type[],
): void {
  const parameters = typeParametersOf(declaration.typeParameters);
  let substitution: Substitution | undefined;
  const ownerOf = (index: number) => {
    const parameter = parameters[index];
    if (parameter === undefined) {
      return;
    }
    substitution ??= substitutionFor(declaration.typeParameters, args);
    return givenKeyType(
      where.checker,
      memberUnionOf(where.checker.conditionOf(parameter)),
      substitution,
    );
  };
  for (const [index, node] of written.entries()) {
    checkWrittenKeys(where, node, () => ownerOf(index));
  }
}
