/**
 * The facts of one body checker's body (constructs/narrowing/), composed from what the body checker
 * and its program give: names as bound, references as declared, sugars as desugared, field reads as
 * found, members as a receiver looks them up, and the source around a `let` that narrowing's
 * pre-scan of its changes walks. Where checking stands, with those facts, is here too (`hereOf`):
 * work waiting on a body's locals runs back where it was made.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionScopes } from '../../../constructs/closures/functions.ts';
import type { Desugarings } from '../../../constructs/desugaring/index.ts';
import { BodyNarrowing, type NarrowingReads } from '../../../constructs/narrowing/index.ts';
import type { LoopTurns } from '../../../constructs/narrowing/loop-turns.ts';
import type { NarrowedReads } from '../../../constructs/narrowing/narrowed-reads.ts';
import type { Variables } from '../../../contexts/body/body-context.ts';
import type { FieldReadRecord } from '../../../contexts/body/unit-records.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import {
  meansSomething,
  membersOfAccess,
} from '../../../resolution/choosing/members/member-meaning.ts';
import { storedFieldName } from '../../../surface/fields/checked-field.ts';
import type { Here } from '../scopes/body-locals.ts';

/** What composing a body's facts reads of its body checker. */
interface NarrowedBody extends Pick<NarrowingReads, 'entityOf' | 'recordType'> {
  readonly variables: Pick<Variables, 'isReference' | 'typeOf'>;
  readonly sugars: { readonly coreOf: NarrowingReads['coreOf'] };
  readonly narrowedReads: NarrowedReads;
  readonly fieldReads: Pick<FieldReadRecord, 'of'>;
}

/** The facts of `body`, a body of `module`, as `checker` checks it, its loops' as `turns` says. */
export function bodyNarrowing(
  checker: CheckerContext,
  module: ModuleId,
  body: NarrowedBody,
  turns: LoopTurns,
): BodyNarrowing {
  const { inputs } = checker;
  return new BodyNarrowing(
    {
      rules: checker.typeRules,
      entityOf: (name) => body.entityOf(name),
      storedField: (access) => {
        const read = body.fieldReads.of(access);
        return read === undefined ? undefined : storedFieldName(read);
      },
      isReference: (variable) => body.variables.isReference(variable),
      declaredOf: (variable) => body.variables.typeOf(variable),
      holdersOf: (node) => inputs.holdersOf(module, node),
      bodyOf: (declaration) => inputs.bodyOf(module, declaration),
      coreOf: (node) => body.sugars.coreOf(node),
      recordType: (read, type) => body.recordType(read, type),
      namesMember: (access, type) =>
        meansSomething(membersOfAccess(checker, module, access, { type })),
    },
    body.narrowedReads,
    turns,
  );
}

/**
 * Where `body`'s checking stands now, to run work there later: in the functions being checked, in
 * the words of the sugar being checked, under the facts holding.
 */
export function hereOf(body: {
  readonly functions: Pick<FunctionScopes, 'frames' | 'within'>;
  readonly sugars: Pick<Desugarings, 'here'>;
  readonly narrowing: Pick<BodyNarrowing, 'current' | 'within'>;
}): Here {
  const { frames } = body.functions;
  const words = body.sugars.here();
  const facts = body.narrowing.current;
  return (work) =>
    words(() => body.functions.within(frames, () => body.narrowing.within(facts, work)));
}
