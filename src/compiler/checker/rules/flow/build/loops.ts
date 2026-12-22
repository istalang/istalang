/**
 * Loops (§8.4, §11.1), the way every iterating construct runs:
 *
 * - Over an iterable, through the cursor its `iterate` gives: the iterable is the loop's header,
 *   its temporaries released once `iterate` took it, as a variable lets go at its last use, so the
 *   loop's writes find no holder of it but the cursor. The top calls the cursor and tests
 *   its step for `Next`, going on with the item it holds, or leaving past the loop on `Done`; an
 *   instantiation leaving its items no value (`Array<Never>`) goes past it alone. A
 *   spread a literal copies whole runs no loop (expressions/literals.ts).
 * - Over a struct's fields: the subject once, then the top goes past the loop or to a pass of
 *   those `passesOf` gives, each read as checking checked that pass, with the header's key and value
 *   bound to the name of the field it visits and that field's value. Which comes next is left
 *   open: lowering runs each pass once per field it visits.
 *
 * A pass is a scope of its own; `break` leaves past the loop and `continue` goes to its top.
 */

import { stepVariants } from '../../../../../foundation/language/well-known/variants.ts';
import type {
  Comprehension,
  FieldHeader,
  Spread,
} from '../../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { For, Loop } from '../../../../syntax/statements/loops.ts';
import type { OverFields } from '../../../../syntax/statements/readings.ts';
import type { FieldPass } from '../../../surface/body/checked-iteration.ts';
import type { BlockId, ValueId } from '../../../surface/flow/flow-ir.ts';
import { tupleType } from '../../../types/type/tuples.ts';
import type { FlowBuilder } from './builder/flow-builder.ts';
import { callsAsyncValue, implicitCall, noContext } from './implicit-calls.ts';
import { bindTargets, readPayload } from './parts.ts';
import { variantTest } from './variants.ts';

/** A loop's passes: the scope its exits name, if any, and what each pass runs. */
interface Passes<Pass> {
  readonly scope?: Loop | undefined;
  readonly pass: Pass;
}

/** A construct running over an iterable through a cursor. */
type Iterating = For | Comprehension | Spread;

/**
 * Runs `pass` once per item `node` runs over, `iterable`'s value, from the top of a loop whose
 * exits `scope` names, if any; goes on past the loop.
 */
export function itemLoop(
  builder: FlowBuilder,
  node: Iterating,
  iterable: Expression,
  { scope, pass }: Passes<(item: ValueId) => void>,
): void {
  const { result: iterated, made: header } = builder.claimedIn(() => builder.expression(iterable));
  const cursor = implicitCall(builder, 'iterate', { site: node, passed: [iterated] });
  builder.scopes.releaseMade(header, iterable);
  loop(builder, scope, (top) => {
    const { type } = builder.valueOf(cursor);
    const step = builder.temporary(
      node,
      type?.kind === 'function' ? type.result : undefined,
      'step',
    );
    const call = {
      op: 'callValue',
      into: step,
      callee: cursor,
      arguments: [],
      context: noContext,
      spreads: [],
      async: callsAsyncValue(builder, cursor),
    } as const;
    builder.emit({ ...call, site: node });
    const test = variantTest(builder, step, stepVariants.next);
    const [next, done] = builder.decidedBranch(test, builder.decided(node));
    return {
      exit: done,
      passes: () => {
        builder.resumeIn(next);
        pass(readPayload(builder, { from: step, variant: stepVariants.next }, node));
        builder.end({ kind: 'goto', to: top });
      },
    };
  });
}

/** Binds `node`'s targets to each item, in a scope of each pass's own, and runs `body`. */
export function targetsLoop(
  builder: FlowBuilder,
  node: For | Comprehension,
  scope: Loop | undefined,
  body: () => void,
): void {
  itemLoop(builder, node, node.iterable, {
    scope,
    pass: (item) =>
      builder.scopes.inScope(node, () => {
        bindTargets(builder, node, item);
        body();
      }),
  });
}

/**
 * Runs `pass` in each pass of the field loop `header` heads, read as that pass, in a scope of its
 * own, its header's targets bound (`fieldsBinding`); goes on past the loop. The field each pass
 * visits, none for one over the fields not known yet.
 */
export function fieldLoop(
  builder: FlowBuilder,
  node: OverFields,
  scope: Loop | undefined,
  pass: () => void,
): readonly (string | undefined)[] {
  const { header } = node;
  const bind = header.kind === 'FieldHeader' ? fieldsBinding(builder, header) : undefined;
  const passes = builder.body.passesOf(header);
  const fields = passes.map(({ visits }) => (visits.kind === 'field' ? visits.name : undefined));
  loop(builder, scope, (top) => {
    const test = { kind: 'fieldPass', header, fields } as const;
    const [exit, ...starts] = builder.branch(test, passes.length + 1) as [BlockId, ...BlockId[]];
    return {
      exit,
      passes: () => {
        for (const [index, each] of passes.entries()) {
          builder.resumeIn(starts[index] as BlockId);
          builder.inView(each.body, () =>
            builder.scopes.inScope(node, () => {
              bind?.(each);
              pass();
            }),
          );
          builder.end({ kind: 'goto', to: top });
        }
      },
    };
  });
  return fields;
}

/**
 * How a pass over a value's fields binds `header`'s targets: to the pair of its key, the one value
 * of its key's type, the name of the field it visits, and that field's value, read from the
 * subject, which is read once, before the loop. A loop over a type's keys reads no value: its key
 * is a type, read where it is named as a value (expressions/index.ts).
 */
function fieldsBinding(builder: FlowBuilder, header: FieldHeader): (pass: FieldPass) => void {
  const subject = builder.expression(header.subject);
  return (each) => {
    const key = builder.compute(builder.temporary(header, each.key, 'key'), header, {
      kind: 'typeValue',
    });
    const value = builder.temporary(header, each.value, 'value');
    const part = { kind: 'keyed', key } as const;
    builder.emit({ op: 'read', site: header, into: value, from: subject, part });
    const field = builder.temporary(header, tupleType([each.key, each.value]), 'field');
    const made = { kind: 'tuple' } as const;
    builder.emit({ op: 'make', site: header, into: field, made, parts: [key, value] });
    bindTargets(builder, header, field);
  };
}

/** A loop's top, tested: where it goes past the loop, and how its passes are built from there. */
interface LoopTop {
  readonly exit: BlockId;
  readonly passes: () => void;
}

/**
 * A loop: its top, which `test` builds, testing whether to run a pass or go past the loop; `break`
 * goes past it, `continue` back to its top.
 */
function loop(
  builder: FlowBuilder,
  scope: Loop | undefined,
  test: (top: BlockId) => LoopTop,
): void {
  const top = builder.newBlock();
  builder.continueIn(top);
  const { exit, passes } = test(top);
  if (scope === undefined) {
    passes();
  } else {
    builder.scopes.withExits(scope, exit, top, passes);
  }
  builder.resumeIn(exit);
}
