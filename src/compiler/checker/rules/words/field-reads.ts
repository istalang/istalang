/**
 * A parameter used only for its fields (§6.1): the third way out of a kept plain parameter, beside
 * `esc` and a `clone`. Where a body reads nothing of a parameter but fields no keep follows, in
 * itself and in the closures capturing it, the keep the summaries found is a closure's capture of
 * the whole value (capture is per variable, §6.4), and reading those fields into constants first
 * leaves the closure nothing of the parameter to keep.
 *
 * Conservative on purpose, so the offer is made only where taking it ends the report: any other use
 * (the parameter passed, returned, written or bound to another name, a part read by anything but a
 * field's name) answers no, and so does a field a keep follows, a list's say, whose constant the
 * closure would keep in its turn.
 *
 * Rejected: capturing only the fields a closure reads (docs/work/todo-backlog/design.md, D2), a
 * second shape of capture for checking, flow and frames to carry.
 */

import type { FlowFunction, Operation, ValueId } from '../../surface/flow/flow-ir.ts';
import { usesOf } from '../../surface/flow/uses.ts';
import type { Type } from '../../types/type/index.ts';

/** Whether keeping a value of a type is a keep the words' rule reports. */
type FollowsKeeps = (type: Type) => boolean;

/** The fields a flow reads of a value, and whether a closure captured it to read them. */
interface FieldReads {
  readonly fields: readonly string[];
  readonly captured: boolean;
}

/**
 * A field to name in the offer to read `parameter`'s fields first: one `flow` reads, where a
 * closure captures the parameter and nothing is read of it but such fields (the banner).
 */
export function fieldToReadFirst(
  flow: FlowFunction,
  parameter: ValueId,
  follows: FollowsKeeps,
): string | undefined {
  const reads = fieldReadsOf(flow, parameter, follows);
  return reads?.captured === true ? reads.fields[0] : undefined;
}

/** What `flow` reads of `value`, if only fields no keep follows; undefined where it uses it whole. */
function fieldReadsOf(
  flow: FlowFunction,
  value: ValueId,
  follows: FollowsKeeps,
): FieldReads | undefined {
  const fields: string[] = [];
  let captured = false;
  for (const { block, index } of usesOf(flow).reads.get(value) ?? []) {
    // A read past the block's operations is its exit's: the value tested or returned whole.
    const operation = flow.blocks[block]?.operations[index];
    const read = operation === undefined ? undefined : readBy(flow, operation, value, follows);
    if (read === undefined) {
      return undefined;
    }
    fields.push(...read.fields);
    captured ||= read.captured;
  }
  return { fields, captured };
}

/** What `operation`, which reads `value`, reads of it: `fieldReadsOf`'s answer for one read. */
function readBy(
  flow: FlowFunction,
  operation: Operation,
  value: ValueId,
  follows: FollowsKeeps,
): FieldReads | undefined {
  switch (operation.op) {
    case 'copy':
      // A temporary is the value where an expression names it; a variable is another name for it.
      return flow.values[operation.into]?.kind === 'temporary'
        ? fieldReadsOf(flow, operation.into, follows)
        : undefined;
    case 'read': {
      const { part, into } = operation;
      const type = flow.values[into]?.type;
      return part.kind === 'step' &&
        typeof part.step === 'object' &&
        part.step.kind === 'field' &&
        type !== undefined &&
        !follows(type)
        ? { fields: [part.step.name], captured: false }
        : undefined;
    }
    case 'make':
      return operation.made.kind === 'closure'
        ? capturedReadsOf(operation.made.function, operation.parts, value, follows)
        : undefined;
    default:
      return undefined;
  }
}

/**
 * What the closure of `inner` reads of `value`, which it captures as each of `parts` that is it:
 * `fieldReadsOf`'s answer inside it, a capture among them.
 */
function capturedReadsOf(
  inner: FlowFunction,
  parts: readonly ValueId[],
  value: ValueId,
  follows: FollowsKeeps,
): FieldReads | undefined {
  const captures = parts.flatMap((part, position) =>
    part === value ? [inner.captures[position]] : [],
  );
  const reads = captures.map((capture) =>
    capture === undefined ? undefined : fieldReadsOf(inner, capture, follows),
  );
  return reads.includes(undefined)
    ? undefined
    : { fields: reads.flatMap((read) => read?.fields ?? []), captured: true };
}
