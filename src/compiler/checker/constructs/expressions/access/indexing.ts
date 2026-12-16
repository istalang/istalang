/**
 * Indexing and slicing (§10.2): `x[k]` calls `op_index(x, k)`, found like an operator's function
 * and chosen as the method call `x.index(k)` is, `x` giving its type parameters exactly (§8.1), as
 * the keyed read `x.k` is (constructs/declarations/functions/members/getters.ts), among the
 * `op_index` functions taking both by value, as the brackets pass them; so any type with an
 * `op_index` can be indexed, and slicing is indexing with a `Range`. Writing an element is the rule
 * of places (resolution/calls/places.ts). An index can be a link of an optional chain
 * (constructs/expressions/access/optionals.ts), as in `a?.items[0]`.
 *
 * A struct is indexed by its keys first (§5.2, §10.2): `s[k]` with `k` within `keyof(S)` reads the
 * field `k` names, typed `S[K]`, before any `op_index`. Where `S` declares no `op_index` of its own, the
 * brackets expect a key, so a literal there is one (`s["region"]`); where it does, a key is what
 * a key's type makes one, and anything else calls `op_index`: a literal key has its literal type
 * where `op_index` takes one, as `K in keyof(S)` does.
 */

import { operatorFunctions } from '../../../../../foundation/language/well-known/implicit-calls.ts';
import { isOptionallyChained } from '../../../../syntax/expressions/access/chains.ts';
import type { Index } from '../../../../syntax/expressions/access/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { resolveCall } from '../../../resolution/calls/resolve/index.ts';
import { topLevelCandidates } from '../../../resolution/choosing/candidates.ts';
import { readsByIndex } from '../../../resolution/choosing/members/keyed-indexes.ts';
import { takesAsSelf } from '../../../resolution/choosing/members/receivers.ts';
import { namedStorage } from '../../../surface/fields/checked-field.ts';
import { keyedFieldRead } from '../../../types/traits/fields/field-reads.ts';
import { aliasedAs, type KeysUse } from '../../../types/type/alias-uses.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { keyedFieldType, knownKeys } from '../../../types/type/type-rules.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';
import { stoppedOperation } from '../stopped-operations.ts';
import { insideOptional } from './inside-optional.ts';

export function checkIndex(context: BodyContext, node: Index, expected: Type | undefined): Type {
  const container = context.chains.target(context, node);
  const operands = [{ node: node.target, type: container }];
  const stopped = stoppedOperation(context, node, operands);
  if (stopped !== undefined) {
    return stopped;
  }
  const rules = context.checker.typeRules;
  const selected: KeysUse = {
    kind: 'keyof',
    of: container,
    storage: namedStorage(container, node.target),
  };
  // Keys read through a mistake are the error type, which takes any key silently.
  const keys = rules.keysOf(container, []);
  const indexed = knownKeys(keys) !== undefined && declaresIndex(context, container);
  const expectedKey =
    keys === undefined || selected.storage === undefined ? keys : aliasedAs(keys, selected);
  const key = context.settled(node.index, indexed ? undefined : expectedKey);
  const stoppedByKey = stoppedOperation(context, node, [
    ...operands,
    { node: node.index, type: key },
  ]);
  if (stoppedByKey !== undefined) {
    return stoppedByKey;
  }
  if (keys !== undefined && rules.isKeyOf(key, container)) {
    context.recordKey(node.index, selected);
    context.fieldReads.record(node, keyedFieldRead(context.checker, container, key));
    return keyedFieldType(rules, container, key);
  }
  if (expectedKey !== undefined && !indexed) {
    context.fit(key, expectedKey, node.index);
    return errorType;
  }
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

/** Whether a struct type declares an `op_index` taking its value, which a key gives way to (§10.2). */
function declaresIndex(context: BodyContext, container: Type): boolean {
  const { checker, module } = context;
  return topLevelCandidates(checker, module, operatorFunctions.index, [container]).some(
    (candidate) => takesAsSelf(checker, candidate, container),
  );
}
