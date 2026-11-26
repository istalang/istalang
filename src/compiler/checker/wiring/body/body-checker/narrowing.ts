/**
 * The facts of one body checker's body (rules/narrowing/), composed from what the body checker and
 * its program give: names as bound, references as declared, sugars as desugared, and the source
 * around a `let` that narrowing's pre-scan of its changes walks.
 */

import type { ModuleId } from '../../../../program/program.ts';
import type { Variables } from '../../../contexts/body-context.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { BodyNarrowing, type NarrowingReads } from '../../../rules/narrowing/index.ts';
import type { NarrowedReads } from '../../../rules/narrowing/narrowed-reads.ts';

/** What composing a body's facts reads of its body checker. */
interface NarrowedBody extends Pick<NarrowingReads, 'entityOf' | 'recordType'> {
  readonly variables: Pick<Variables, 'isReference'>;
  readonly sugars: { readonly coreOf: NarrowingReads['coreOf'] };
  readonly narrowedReads: NarrowedReads;
}

/** The facts of `body`, a body of `module`, as `checker` checks it. */
export function bodyNarrowing(
  checker: CheckerContext,
  module: ModuleId,
  body: NarrowedBody,
): BodyNarrowing {
  const { inputs } = checker;
  return new BodyNarrowing(
    {
      rules: checker.typeRules,
      entityOf: (name) => body.entityOf(name),
      isReference: (variable) => body.variables.isReference(variable),
      holdersOf: (node) => inputs.holdersOf(module, node),
      bodyOf: (declaration) => inputs.bodyOf(module, declaration),
      coreOf: (node) => body.sugars.coreOf(node),
      recordType: (read, type) => body.recordType(read, type),
    },
    body.narrowedReads,
  );
}
