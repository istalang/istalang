/**
 * Waits (§15.2, §15.4): `await` hands what it waits on to its `onAwait`, suspends, and gives what it
 * settled with. A `select` evaluates every case's awaitable, each holding the temporaries it computed
 * but what it gives an async call, which is the call's (`caseHoldings`); a case losing releases its
 * holdings and the scope around the `select` the winner's. It hands each awaitable to its `onAwait`;
 * an awaiting one suspends on them all, one that doesn't await never suspends. Then one case's body
 * runs, what its own future gave bound, or the `else`.
 */

import type { Await } from '../../../../../syntax/expressions/control/index.ts';
import type { Select, SelectCase } from '../../../../../syntax/expressions/control/select.ts';
import { selectCasesOf } from '../../../../../syntax/expressions/control/select.ts';
import type { BlockId, ValueId } from '../../../../surface/flow/flow-ir.ts';
import { isAsyncCall } from '../../given-values.ts';
import type { FlowBuilder } from '../builder/flow-builder.ts';
import { implicitCall } from '../implicit-calls.ts';
import { bindTargets } from '../parts.ts';
import { giveInto, valueInto } from './control.ts';

export function awaitFlow(builder: FlowBuilder, node: Await): ValueId {
  const future = builder.expression(node.operand);
  awaitedAt(builder, node, future);
  builder.emit({ op: 'suspend', site: node, awaited: [future] });
  return givenBy(builder, node, future);
}

/**
 * What `future` gave, once it has settled, read at `site`: of the type checking recorded there, an
 * await's own or the target a case binds, whatever awaitable it waited through.
 */
function givenBy(builder: FlowBuilder, site: Await | SelectCase, future: ValueId): ValueId {
  const given =
    site.kind === 'Await'
      ? builder.temporaryOf(site)
      : builder.temporary(site, builder.body.targetsOf(site)[0]?.type);
  builder.emit({ op: 'read', site, into: given, from: future, part: { kind: 'given' } });
  return given;
}

export function selectFlow(builder: FlowBuilder, node: Select): ValueId {
  const cases = selectCasesOf(node);
  const evaluated = cases.map((each) => builder.madeIn(() => builder.expression(each.future)));
  const futures = evaluated.map(({ result }) => result);
  const holds = evaluated.map(({ made }) => made.temporaries);
  for (const held of caseHoldings(builder, holds.flat())) {
    builder.scopes.declare(held);
  }
  for (const [index, each] of cases.entries()) {
    awaitedAt(builder, each, futures[index] as ValueId);
  }
  if (node.awaits) {
    builder.emit({ op: 'suspend', site: node, awaited: futures });
  }
  const given = { result: builder.temporaryOf(node), end: builder.newBlock() };
  const otherwise = node.elseClause?.body;
  const count = cases.length + (otherwise === undefined ? 0 : 1);
  const starts = builder.branch({ kind: 'select', node, futures, holds }, count);
  for (const [index, each] of cases.entries()) {
    builder.resumeIn(starts[index] as BlockId);
    builder.scopes.inScope(each, () => {
      if (each.binding !== undefined) {
        bindTargets(builder, each, givenBy(builder, each, futures[index] as ValueId));
      }
      valueInto(builder, given.result, each.body);
    });
    builder.end({ kind: 'goto', to: given.end });
  }
  if (otherwise !== undefined) {
    builder.resumeIn(starts[cases.length] as BlockId);
    giveInto(builder, given, otherwise);
  }
  builder.resumeIn(given.end);
  return given.result;
}

/**
 * Of `made`, what a `select`'s cases made, what the scope around it releases where its case wins
 * (§15.4): all but what a case gives an async call, which is that call's, its frame holding it until
 * the call ends, as an awaited call's does, so its statement releases it. A case's temporaries are
 * its own, so any operation passing one is of that case.
 */
function caseHoldings(builder: FlowBuilder, made: readonly ValueId[]): readonly ValueId[] {
  const givenToAsyncCalls = new Set(
    builder
      .operations()
      .filter(isAsyncCall)
      .flatMap((operation) =>
        operation.arguments.flatMap((argument) =>
          argument.kind === 'value' ? [argument.value] : [],
        ),
      ),
  );
  return made.filter((value) => !givenToAsyncCalls.has(value));
}

/** `node` handing `future` to its `onAwait`, with the wait's resolver, which is no value. */
function awaitedAt(builder: FlowBuilder, node: Await | SelectCase, future: ValueId) {
  implicitCall(builder, 'onAwait', { site: node, passed: [future] });
}
