/**
 * Keyed indexes (§10.2): an `op_index` taking a receiver as `self`, its constraints met, whose key is a
 * member parameter of String literals (`K in keyof(S)`, `K in "click" | "hover"`). Member syntax
 * reads through one: `x.k`, where `x`'s type has no member `k`, is `x["k"]` (member-meaning.ts).
 *
 * - The keys one takes are its member parameter's union as the receiver gives its type
 *   parameters, so `keyof(S)` on a `GroupScope<Supplier>` is Supplier's field names. An opaque
 *   receiver's keys hold the names its constraints give, and others no name serves.
 * - An `op_setIndex` is keyed alike: `x.k = v`, where `x`'s type has no member `k`, is `x["k"] = v`,
 *   its container taken by value too where it holds a handle to what it changes.
 * - An `op_index` taking any `String`, as `Map<String, V>`'s does, is none: its key is no member
 *   parameter, so a map's members keep their meaning.
 *
 * A probe: it chooses nothing and reports nothing, so asking leaves no trace.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { isPrivate } from '../../../../../foundation/language/names/naming.ts';
import { operatorFunctions } from '../../../../../foundation/language/well-known/implicit-calls.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { memberUnionOf } from '../../../types/conditions/reading/guarantees.ts';
import { type Substitution, substitute } from '../../../types/parts/substitution.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { isKeyWithin } from '../../../types/traits/fields/struct-keys.ts';
import { opaqueKeysOf } from '../../../types/type/computed/computed-types.ts';
import { membersOf, type Type, typeParameterOf } from '../../../types/type/index.ts';
import { keyName, literalType } from '../../../types/type/literals.ts';
import { isPrimitive } from '../../../types/type/primitives.ts';
import type { SignatureSlot } from '../binding/call-arguments.ts';
import { type Candidate, topLevelCandidates } from '../candidates.ts';
import { signatureOf } from '../choice.ts';
import { metSelfInference } from './receivers.ts';

/**
 * An `op_index`, or an `op_setIndex`, serving member names on a receiver, and the keys it takes
 * there.
 */
export interface KeyedIndex {
  readonly candidate: Candidate;
  /** String literal types, maybe beside a receiver's opaque other keys (`keys`). */
  readonly keys: Type;
  /** Its key's member parameter, and what its other type parameters are on the receiver. */
  readonly key: TypeBinder;
  readonly substitution: Substitution;
}

/** The keyed indexes taking a receiver of type `receiver`, seen from `module`. */
export function keyedIndexes(
  checker: CheckerContext,
  module: ModuleId,
  receiver: Type,
): readonly KeyedIndex[] {
  const candidates = topLevelCandidates(checker, module, operatorFunctions.index, [receiver]);
  return candidates.flatMap(
    (candidate) => keyedIndexOf(checker, candidate, receiver, takesReceiverAndKey) ?? [],
  );
}

/** The keyed `op_setIndex` functions taking a receiver of type `receiver`, seen from `module`. */
export function keyedWrites(
  checker: CheckerContext,
  module: ModuleId,
  receiver: Type,
): readonly KeyedIndex[] {
  const candidates = topLevelCandidates(checker, module, operatorFunctions.setIndex, [receiver]);
  return candidates.flatMap(
    (candidate) => keyedIndexOf(checker, candidate, receiver, takesReceiverKeyAndValue) ?? [],
  );
}

/** The functions of `keyed`. */
export function candidatesOf(keyed: readonly KeyedIndex[]): readonly Candidate[] {
  return keyed.map(({ candidate }) => candidate);
}

/** Whether `keyed` takes `name` as a key. */
export function servesName(checker: CheckerContext, keyed: KeyedIndex, name: string): boolean {
  return dotKey(name) && isKeyWithin(checker, literalType(name), keyed.keys);
}

/** Dot syntax spells only public keys, including when the index is in the same module. */
function dotKey(name: string): boolean {
  return !isPrivate(name);
}

/** The names `keyed` takes, those its receiver's opaque keys may hold aside. */
export function keyNamesOf(keyed: KeyedIndex): readonly string[] {
  return membersOf(keyed.keys)
    .flatMap((member) => keyName(member) ?? [])
    .filter(dotKey);
}

/** That none of `indexes`, all taking `receiver`, takes `name` as a key, listing those they take. */
export function unservedKey(
  name: Identifier,
  receiver: Type,
  indexes: readonly KeyedIndex[],
): Diagnostic<AnchoredSpan> {
  const keys = [...new Set(indexes.flatMap(keyNamesOf))];
  return checkerDiagnostics.unknownKey(name.span, typeText(receiver), name.text, keys);
}

/** What `keyed` gives read by the key `name`, each key its own instantiation (§8.1). */
export function keyedReadType(checker: CheckerContext, keyed: KeyedIndex, name: string): Type {
  const { result } = signatureOf(
    checker,
    keyed.candidate.declaration,
    keyed.candidate.requirement?.substitution,
  );
  const substitution = new Map([...keyed.substitution, [keyed.key, literalType(name)]]);
  return substitute(result(), substitution, checker.typeRules);
}

/**
 * `candidate` as a keyed index, its parameters what `takes` asks, where its `self` takes a value of
 * `receiver`, its constraints met; undefined where it takes none so, or its key is no member
 * parameter of String literals.
 */
function keyedIndexOf(
  checker: CheckerContext,
  candidate: Candidate,
  receiver: Type,
  takes: (parameters: readonly SignatureSlot[]) => boolean,
): KeyedIndex | undefined {
  const { parameters } = signatureOf(
    checker,
    candidate.declaration,
    candidate.requirement?.substitution,
  );
  const keyType = takes(parameters) ? parameters[1]?.type : undefined;
  const key = keyType === undefined ? undefined : typeParameterOf(keyType);
  const union = key && memberUnionOf(checker.conditionOf(key));
  const inference = union && metSelfInference(checker, candidate, receiver);
  if (key === undefined || union === undefined || inference === undefined) {
    return undefined;
  }
  const substitution = inference.substitution();
  const keys = substitute(union, substitution, checker.typeRules);
  return isStringKeys(keys) ? { candidate, keys, key, substitution } : undefined;
}

/**
 * Whether `candidate` can serve `x[k]` (§10.2): it takes the container and the key, both by value,
 * as the brackets pass them.
 */
export function readsByIndex(checker: CheckerContext, candidate: Candidate): boolean {
  const { parameters } = signatureOf(
    checker,
    candidate.declaration,
    candidate.requirement?.substitution,
  );
  return takesReceiverAndKey(parameters);
}

/**
 * Whether a read passing a receiver and a key, both by value, fills `parameters`, as `x["k"]` does:
 * neither taken by `&` nor collected by a rest, and every later parameter left to its default.
 */
function takesReceiverAndKey(parameters: readonly SignatureSlot[]): boolean {
  const [self, key, ...later] = parameters;
  return isByValue(self) && isByValue(key) && later.every(isLeftOut);
}

/** Whether a write passing a receiver, by `&` or by value, a key and a value fills `parameters`. */
function takesReceiverKeyAndValue(parameters: readonly SignatureSlot[]): boolean {
  const [self, key, value, ...later] = parameters;
  return (
    self !== undefined &&
    self.rest === undefined &&
    isByValue(key) &&
    isByValue(value) &&
    later.every(isLeftOut)
  );
}

function isByValue(slot: SignatureSlot | undefined): boolean {
  return slot !== undefined && slot.passing.kind === 'value' && slot.rest === undefined;
}

/** Whether a call may leave `slot` out. */
function isLeftOut(slot: SignatureSlot): boolean {
  return slot.hasDefault || slot.rest !== undefined;
}

/**
 * Whether every member of `keys` is a String literal, or a receiver's opaque other keys; `Never`,
 * an empty struct's keys, is none (§5.2).
 */
function isStringKeys(keys: Type): boolean {
  return membersOf(keys).every(
    (member) =>
      keyName(member) !== undefined ||
      opaqueKeysOf(member) !== undefined ||
      isPrimitive(member, 'Never'),
  );
}
