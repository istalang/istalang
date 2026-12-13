/**
 * The `clone`s a flow writes (proposal 25B, rule 2): where each causes a copy, and those counting for
 * nothing, a warning whose fix unwraps the call.
 *
 * - **Unneeded:** a `clone` of a variable at its last use holding only what the flow made shares
 *   with no other holder: the value is handed on as it is. A `clone` of a handle shares the handle, which a
 *   second holder never copies.
 * - **Generic code** writes `clone` where a type parameter might be an array (rule 2), so a `clone`
 *   of a value whose type names one is never warned of.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { isCloneCall } from '../../surface/declared/clone-function.ts';
import type { OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import type { FlowPosition } from '../../surface/flow/uses.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { isHandleType } from '../../types/properties/handles.ts';
import type { CopyFlow } from './flow-facts.ts';

/** The warnings of the `clone`s `copy`'s flow writes that count for nothing (the banner). */
export function cloneUseDiagnostics(
  checker: CheckerContext,
  copy: CopyFlow,
): readonly Diagnostic<AnchoredSpan>[] {
  return copy.flow.blocks.flatMap(({ operations }) =>
    operations.flatMap((operation) =>
      operation.op === 'call' && isCloneCall(checker, operation)
        ? unneededCloneOf(copy, operation)
        : [],
    ),
  );
}

/** The warning of `clone` call `call` where it counts for nothing (the banner). */
function unneededCloneOf(
  copy: CopyFlow,
  operation: OperationOf<'call'>,
): readonly Diagnostic<AnchoredSpan>[] {
  const [argument] = operation.arguments;
  const type = argument?.kind === 'value' ? copy.flow.values[argument.value]?.type : undefined;
  const site = argument?.kind === 'value' ? copy.siteOf(argument.value)?.span : undefined;
  // A clone of a type parameter's value counts per instantiation, which a generic body can't tell.
  if (type === undefined || site === undefined || openKeysIn(type).length > 0) {
    return [];
  }
  const call = copy.siteOf(operation.into)?.span ?? operation.site.span;
  const unneeded = (why: string) => [checkerDiagnostics.unneededClone(call, call, site, why)];
  if (isHandleType(type)) {
    return unneeded('a handle is shared, never copied, so its clone is the same handle');
  }
  return copy.cloneHandsOn(operation)
    ? unneeded('nothing uses what it clones after it, so the value is handed on as it is')
    : [];
}

/** The `clone` calls the value `value` came from, through copies. */
export function cloneSitesOf(
  checker: CheckerContext,
  copy: CopyFlow,
  value: ValueId,
): readonly AnchoredSpan[] {
  const seen = new Set<ValueId>();
  const sites: AnchoredSpan[] = [];
  const visit = (each: ValueId) => {
    if (seen.has(each)) {
      return;
    }
    seen.add(each);
    const writes =
      copy.flow.values[each]?.kind === 'variable'
        ? copy.writersOf(each).map(({ operation }) => operation)
        : [copy.producerOf(each)];
    for (const operation of writes) {
      if (operation?.op === 'copy') {
        visit(operation.from);
      } else if (operation?.op === 'call' && isCloneCall(checker, operation)) {
        sites.push(copy.siteOf(operation.into)?.span ?? operation.site.span);
      }
    }
  };
  if (copy.fromClone(value)) {
    visit(value);
  }
  return sites;
}

/**
 * The values a `clone` relates to `value` holding at `at`: what it cloned, where it is a clone,
 * and the clones of it. They share its node, a relation the `nodes` grain keeps only as sharing.
 */
export function clonePartners(
  checker: CheckerContext,
  copy: CopyFlow,
  value: ValueId,
  at: FlowPosition,
): readonly ValueId[] {
  const holds = (each: ValueId) => copy.heldThroughout(each) || copy.liveAfter(each, at);
  const clones = copy.flow.blocks.flatMap(({ operations }) =>
    operations.flatMap((operation) => {
      if (operation.op !== 'call' || !isCloneCall(checker, operation)) {
        return [];
      }
      const [argument] = operation.arguments;
      const source = argument?.kind === 'value' ? copy.sourceOf(argument.value) : undefined;
      const holders = copy.flow.values.flatMap((_, each) =>
        copy
          .writersOf(each)
          .some(
            (written) =>
              written.operation.op === 'copy' && written.operation.from === operation.into,
          )
          ? [each]
          : [],
      );
      return source === undefined ? [] : holders.map((holder) => ({ source, holder }));
    }),
  );
  return [
    ...clones.filter(({ holder }) => holder === value).map(({ source }) => source),
    ...clones.filter(({ source }) => source === value).map(({ holder }) => holder),
  ].filter((each) => each !== value && holds(each));
}
