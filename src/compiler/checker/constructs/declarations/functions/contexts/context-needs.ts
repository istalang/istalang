/**
 * What an inferred context needs (§6.1, docs/work/done/inferred-contexts/design.md, "Solving"): the
 * fields its function's provisional pass needed of its own frame, and through each call to a
 * function whose context is inferred too, that function's needs, read at the call: its type
 * arguments substituted, less what the call's nearer frames provide, and less `__caller`, which
 * every call gives itself; none through a call spreading a struct, which fills the context whole. Functions calling one another in a cycle close together
 * (foundation/structures/graphs/closed-sets.ts), the least set every member's needs reach.
 *
 * A need read through a call takes that call as where it comes from, so a report about a function's
 * context names a call in it. A function whose context is written needs nothing of its callers, so
 * its calls are no edges.
 */

import { callerParameter } from '../../../../../../foundation/language/well-known/index.ts';
import { closedSets } from '../../../../../../foundation/structures/graphs/closed-sets.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { AnchoredSpan } from '../../../../../syntax/tree/positions.ts';
import type {
  ContextEdge,
  ContextNeed,
  FrameRecords,
} from '../../../../contexts/body/context-records.ts';
import type { CheckerContext, CheckerNote } from '../../../../contexts/context.ts';
import { sameNormalFormSpelled } from '../../../../types/parts/spellings.ts';
import { substitute } from '../../../../types/parts/substitution.ts';

/** What closing needs reads of each function. */
interface NeedSources {
  readonly recordsOf: (declaration: FunctionDeclaration) => FrameRecords | undefined;
  /** Whether `declaration`'s context is inferred, so its calls carry needs to it. */
  readonly inferred: (declaration: FunctionDeclaration) => boolean;
}

/** Each function's needs, closed over the calls its inferred context reaches (the banner). */
export function contextNeeds(
  checker: CheckerContext,
  { recordsOf, inferred }: NeedSources,
): (declaration: FunctionDeclaration) => readonly ContextNeed[] {
  const { typeKeys, typeRules } = checker;
  return closedSets<CheckerNote, FunctionDeclaration, ContextEdge, ContextNeed>(checker.entries, {
    name: 'context needs',
    identityOf: typeKeys.identityOf,
    own: (declaration) => recordsOf(declaration)?.needs ?? [],
    edgesOf: (declaration) => (inferred(declaration) ? (recordsOf(declaration)?.edges ?? []) : []),
    targetOf: ({ callee }) => callee,
    through: (_caller, edge, needs) =>
      needs
        .filter(({ name }) => !edge.spreads && name !== callerParameter && !edge.provided.has(name))
        .map(({ name, type }) => ({
          name,
          type: substitute(type, edge.substitution, typeRules),
          origin: edge.origin,
        })),
    keyOf: ({ name, type }) => `${name}:${typeKeys.typeKey(type)}`,
    equal: sameNeed,
    // A body that reads a solved context it leads back to reaches its own edges again: none there,
    // the solved context it read answering that cycle (contexts.ts).
    cyclicEdges: { standIn: () => [] },
  });
}

/** Whether two needs are alike: a name, of alike types, from one call. */
function sameNeed(first: ContextNeed, second: ContextNeed): boolean {
  return (
    first.name === second.name &&
    first.origin.callee === second.origin.callee &&
    sameSpan(first.origin.span, second.origin.span) &&
    sameNormalFormSpelled(first.type, second.type)
  );
}

function sameSpan(first: AnchoredSpan, second: AnchoredSpan): boolean {
  return first.segment === second.segment && first.from === second.from && first.to === second.to;
}
