/**
 * Indexing and slicing (§10.2): `x[k]` calls `op_index(x, k)`, found like an operator's function
 * and chosen as the method call `x.index(k)` is, `x` giving its type parameters exactly (§8.1), as
 * the keyed read `x.k` is (constructs/declarations/functions/members/getters.ts), among the
 * `op_index` functions taking both by value, as the brackets pass them; so any type with an
 * `op_index` can be indexed, and slicing is indexing with a `Range`. Writing an element is the rule
 * of places (resolution/calls/places.ts): `x[k] = v` calls `op_setIndex` alone, so its target is
 * typed as that call takes the value (`writtenWhole`, `checkWrittenElement`), with no `op_index`
 * needed or judged. The handler tells it from the nodes holding the index, never the whole tree,
 * so an edit elsewhere in its module leaves its body's check standing. Passing it down from the
 * assignment (`placeType`) was tried and rejected, since checking the element outside
 * `BodyContext.expression` skips what that does around a node, and a local its uses still decide
 * (`let m = [:]`) broke. An index can be a link of an optional chain
 * (constructs/expressions/access/optionals.ts), as in `a?.items[0]`.
 *
 * A struct is indexed by its keys first (§5.2, §10.2): `s[k]` with `k` within `keyof(S)` reads
 * the field `k` names, typed `S[K]`, before any `op_index`. Where `S` declares no accessor of its
 * own (`op_index` to read, `op_setIndex` to write), the brackets expect a key, so a literal there
 * is one (`s["region"]`); where it does, a key is what a key's type makes one, and anything else
 * calls the accessor: a literal key has its literal type where it takes one, as `K in keyof(S)`
 * does.
 */

import { operatorFunctions } from '../../../../../foundation/language/well-known/implicit-calls.ts';
import { isOptionallyChained } from '../../../../syntax/expressions/access/chains.ts';
import type { Index, MemberAccess } from '../../../../syntax/expressions/access/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import { writtenWhole } from '../../../../syntax/statements/targets.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { EndElement } from '../../../contexts/body/unit-records.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  elementTaken,
  type WrittenElement,
} from '../../../resolution/calls/collection-functions.ts';
import { resolveCall } from '../../../resolution/calls/resolve/index.ts';
import { topLevelCandidates } from '../../../resolution/choosing/candidates.ts';
import {
  keyedWrites,
  readsByIndex,
  servesName,
  unservedKey,
} from '../../../resolution/choosing/members/keyed-indexes.ts';
import { takesAsSelf } from '../../../resolution/choosing/members/receivers.ts';
import { namedStorage } from '../../../surface/fields/checked-field.ts';
import { unionOf } from '../../../types/algebra/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { keyedFieldRead } from '../../../types/traits/fields/field-reads.ts';
import { aliasedAs, type KeysUse } from '../../../types/type/alias-uses.ts';
import type { Type } from '../../../types/type/index.ts';
import { literalType } from '../../../types/type/literals.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { keyedFieldType, knownKeys } from '../../../types/type/type-rules.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';
import { stoppedOperation } from '../stopped-operations.ts';
import { insideOptional } from './inside-optional.ts';

export function checkIndex(context: BodyContext, node: Index, expected: Type | undefined): Type {
  if (writtenWhole(context.checker.inputs.holdersOf(context.module, node), node)) {
    return checkWrittenElement(context, node);
  }
  const reached = reachedBy(context, node, operatorFunctions.index);
  return reached.kind === 'typed' ? reached.type : readElement(context, node, reached, expected);
}

/** The element `reached` names, read by the container's `op_index`. */
function readElement(
  context: BodyContext,
  node: Index,
  { container, key }: Extract<Reached, { readonly kind: 'element' }>,
  expected: Type | undefined,
): Type {
  const literal = writtenLiteral(unparenthesized(node.index));
  const resolve = () =>
    resolveCall(context, {
      site: node,
      name: '[]',
      candidates: topLevelCandidates(context.checker, context.module, operatorFunctions.index, [
        container,
        key,
      ]).filter((candidate) => readsByIndex(context.checker, candidate)),
      arguments: [
        { node: node.target, type: container, passing: 'receiver' },
        { node: node.index, type: key, passing: 'value', literal },
      ],
      typeArguments: undefined,
      expected,
      form: 'operator',
      hint: () => insideOptional(node.target.span, container, '['),
    });
  // A link continuing an optional chain is called in a scope of its own, as a call continuing one is.
  return isOptionallyChained(node) ? context.scopes.isolated(resolve) : resolve();
}

/**
 * `node`, the element an assignment `x[k] = v` writes whole: typed as the `op_setIndex` writing it
 * takes its value, which alone it calls (§10.2), never read; a field its key names is that field.
 */
function checkWrittenElement(context: BodyContext, node: Index): Type {
  const reached = reachedBy(context, node, operatorFunctions.setIndex);
  if (reached.kind === 'typed') {
    return reached.type;
  }
  const { container, key } = reached;
  // A container its uses still decide, `Bag<T>` with `T` open, is typed by the `op_setIndex` its
  // head chooses, what it still holds open left to the value written (proposal 21, Rule 3); the
  // call is made once they have decided it (`writeElement`).
  const taken = elementTaken(context, { node, container, key, keyNode: node.index });
  const { locals } = context;
  if (taken === undefined && (locals.holdsOpen(container) || locals.holdsOpen(key))) {
    // Its head itself still open, it is typed as its `op_index` reads it, which the value written
    // bounds, the two agreeing for every type taking both.
    return readElement(context, node, reached, undefined);
  }
  return takenType(context, { node, container, key, keyNode: undefined }, taken);
}

/**
 * `node`, the member an assignment `x.k = v` writes whole through a keyed `op_setIndex` (§10.2),
 * as `x["k"] = v` does; undefined where none takes `container`, so the member is read as ever. A key
 * they don't take is reported, listing those they do.
 */
export function checkWrittenMember(
  context: BodyContext,
  node: MemberAccess,
  container: Type,
): Type | undefined {
  const { checker, module } = context;
  if (!writtenWhole(checker.inputs.holdersOf(module, node), node)) {
    return undefined;
  }
  const indexes = keyedWrites(checker, module, container);
  if (indexes.length === 0) {
    return undefined;
  }
  const { member } = node;
  if (!indexes.some((each) => servesName(checker, each, member.text))) {
    context.report(unservedKey(member, container, indexes));
    return errorType;
  }
  const written = { node, container, key: literalType(member.text), keyNode: member };
  return takenType(context, written, elementTaken(context, written));
}

/**
 * The type of `taken`, an element an assignment ends at, recorded: what a value written may be, of
 * several types their union, though a value goes into one of them alone; reported where none is.
 */
function takenType(
  context: BodyContext,
  { node, container, key }: WrittenElement,
  taken: EndElement | undefined,
): Type {
  if (taken !== undefined) {
    context.calls.recordEnd(taken);
    return unionOf(taken.types, context.checker.typeRules);
  }
  context.report(
    checkerDiagnostics.notIndexAssignable(node.span, typeText(container), typeText(key)),
  );
  return errorType;
}

/**
 * What `node`'s brackets reach, its target and key checked: a field its key names, or a mistake,
 * typed; else the element of `container` at `key`, which `accessor` reads or writes, a struct's
 * own `accessor` taking a key that isn't one of its fields' (§10.2).
 */
type Reached =
  | { readonly kind: 'typed'; readonly type: Type }
  | { readonly kind: 'element'; readonly container: Type; readonly key: Type };

function reachedBy(context: BodyContext, node: Index, accessor: string): Reached {
  const typed = (type: Type) => ({ kind: 'typed', type }) as const;
  const container = context.chains.target(context, node);
  const operands = [{ node: node.target, type: container }];
  const stopped = stoppedOperation(context, node, operands);
  if (stopped !== undefined) {
    return typed(stopped);
  }
  const rules = context.checker.typeRules;
  const selected: KeysUse = {
    kind: 'keyof',
    of: container,
    storage: namedStorage(container, node.target),
  };
  // Keys read through a mistake are the error type, which takes any key silently.
  const keys = rules.keysOf(container);
  const indexed = knownKeys(keys) !== undefined && declares(context, container, accessor);
  const expectedKey =
    keys === undefined || selected.storage === undefined ? keys : aliasedAs(keys, selected);
  const key = context.settled(node.index, indexed ? undefined : expectedKey);
  const stoppedByKey = stoppedOperation(context, node, [
    ...operands,
    { node: node.index, type: key },
  ]);
  if (stoppedByKey !== undefined) {
    return typed(stoppedByKey);
  }
  if (keys !== undefined && rules.isKeyOf(key, container)) {
    context.recordKey(node.index, selected);
    context.recordFieldRead(node, keyedFieldRead(context.checker, container, key));
    return typed(keyedFieldType(rules, container, key));
  }
  if (expectedKey !== undefined && !indexed) {
    context.fit(key, expectedKey, node.index);
    return typed(errorType);
  }
  return { kind: 'element', container, key };
}

/** Whether a struct type declares an `accessor` taking its value, a key giving way to it (§10.2). */
function declares(context: BodyContext, container: Type, accessor: string): boolean {
  const { checker, module } = context;
  return topLevelCandidates(checker, module, accessor, [container]).some((candidate) =>
    takesAsSelf(checker, candidate, container),
  );
}
