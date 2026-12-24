/**
 * Whether a candidate applies to a call (§6.1, §8.1, §6.2): how a function takes the arguments,
 * which parameter each fills and what inference finds matching them, or why it can't.
 *
 * - The parameters must take the arguments given (binding.ts), each argument passed by value or by
 *   `&` as its parameter is declared, and every argument must fit its parameter. A method's
 *   receiver takes its `&` implicitly, so it is passed either way, whichever its `self` asks for. A
 *   reference names the caller's own variable, so its type must be the parameter's exactly, with no
 *   implicit wrap (§7.3). A generic function's type parameters are inferred from the arguments
 *   meanwhile (types/inference/infer.ts); written type arguments are taken as given (§8.1).
 *   An argument fitting only as a relation not yet decided is noted (`Taken.waiting`), for choosing.
 * - A rest parameter's items, and a spread's items, are matched against its array's element type.
 *   A pack's (§8.1) are matched together against the pack: single values as the tuple of their
 *   types, or one spread of a value of a pack as that pack, exactly.
 * - A literal written in place has its literal type where its parameter expects one (§4.3), so it
 *   fits a parameter of a union of literals, and fills a member parameter (§8.1).
 * - An argument whose type the chosen function decides (`none`, a bare variant, a literal holding
 *   one) takes part with no type: it fits a parameter of a type it can take (an optional, an enum
 *   with that variant), any part of which may be a type parameter still to be inferred.
 * - A `struct{…}`'s shape gives way to typed bounds (types/inference/shapes.ts), so a bound its
 *   match refuses is that argument's misfit, checked against the type it didn't take, never a type
 *   parameter's conflict (5100), which typed arguments alone make.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { writtenTypeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { ContextReading } from '../../../contexts/body/pass-records.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { Binding } from '../../../surface/calls/call-bindings.ts';
import type { Fitting } from '../../../types/fitting/fit/index.ts';
import { Inference } from '../../../types/inference/infer.ts';
import { hasShape } from '../../../types/inference/shapes.ts';
import { isPlaceholder } from '../../../types/inference/variables.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { fillsPack } from '../../../types/type/functions/function-types.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { awaitsUnion } from './awaited-unions.ts';
import {
  type ArgumentSlot,
  argumentSlotsOf,
  type Binder,
  type BindingFailure,
  bindingInputs,
  isBinding,
} from './binding.ts';
import {
  type ArgumentMatching,
  type CallArgument,
  expectedNow,
  type Inapplicability,
  type Misfit,
  passedViewsOf,
  type SignatureSlot,
  type Takes,
} from './call-arguments.ts';
import { packInapplicability, packItems } from './packs.ts';
import { readContext } from './signature-contexts.ts';

/**
 * A call's arguments as choosing takes them: as passed, with any type arguments, bound by `binder`.
 */
export interface Given {
  readonly callArguments: readonly CallArgument[];
  /** Whether the last of `callArguments` is the call's trailing lambda (§6.5). */
  readonly endsInTrailing?: boolean | undefined;
  readonly written: readonly Type[] | undefined;
  readonly binder: Binder;
  /**
   * How the body making the call reads contexts (choosing/binding/signature-contexts.ts), which
   * decides whether a struct spread fills one; as declared unless given, alike for a call spreading
   * none.
   */
  readonly contextReading?: ContextReading | undefined;
  /** The call's own site, which its variables stand at (types/inference/variables.ts). */
  readonly site?: NodeOf<string> | undefined;
  /** The constraint scope's inference each candidate's system starts as a copy of. */
  readonly scope?: Inference | undefined;
  /** What the arguments fit by: the checker's, unless a failed choice is asked again. */
  readonly fitting?: Fitting | undefined;
  /** Whether a use a body's local refuses is noted rather than failing (`Inference`). */
  readonly notesConflictingUses?: boolean | undefined;
}

/**
 * How a function takes a call's arguments: what inference found, the binding, and by argument
 * number the slot each argument fills (a pack's arguments fill it together, so have none).
 */
export interface Taken {
  readonly inference: Inference;
  readonly binding: Binding;
  readonly slots: ReadonlyMap<number, ArgumentSlot>;
  /** The arguments, by number, that fit only as a relation not yet decided (`Inference.waits`). */
  readonly waiting: ReadonlySet<number>;
}

/** The arguments that fit only as a relation not yet decided, by number (`Taken.waiting`). */
type Waiting = Pick<Taken, 'waiting'>;

/**
 * How a function taking `takes` takes `callArguments` and any written type arguments: which
 * parameter each argument fills and what inference found matching them, or why it can't. A function
 * value's call (constructs/expressions/calls/value-calls.ts) is judged here too, as a signature
 * with no type parameters.
 */
export function takenBy(
  checker: CheckerContext,
  takes: Takes,
  {
    callArguments,
    endsInTrailing = false,
    written,
    binder,
    contextReading = 'declared',
    fitting = checker.fitting,
    ...at
  }: Given,
): Taken | Inapplicability {
  const counted = typeArgumentsInapplicability(takes, written);
  if (counted !== undefined) {
    return counted;
  }
  const taken = readContext(takes.context, contextReading);
  // One still inferred binds as taken only by a call spreading a struct, which may fill it: every
  // other call binds alike whatever it solves to, so a provisional pass binds as a final one would
  // where it solves to none (constructs/declarations/functions/functions.ts).
  const takesContext =
    taken?.kind === 'inferred'
      ? callArguments.some(({ spreadsStruct }) => spreadsStruct === true)
      : taken !== undefined;
  const bound = boundArguments(takes, binder, callArguments, { endsInTrailing, takesContext });
  if (!('binding' in bound)) {
    return bound;
  }
  const { binding, slots, packed } = bound;
  const inference = new Inference(takes.typeParameters, fitting, writtenFor(takes, written), {
    site: at.site === undefined ? undefined : { kind: 'at', node: at.site },
    copying: at.scope,
    notesConflictingUses: at.notesConflictingUses,
  });
  // A rejected candidate's later arguments explain conflicts with the earlier ones, including
  // a prefix inferred from a mismatching reference. None of those bounds reaches another choice.
  const judged = inference.collectEqualities(
    (equal) => {
      const matching = { inference, equal };
      const matchPacks = () => packInapplicability(takes, binding, callArguments, matching);
      const awaits = awaitsUnion(takes, fitting);
      return judgedArguments(callArguments, { slots, packed, matchPacks, awaits, ...matching });
    },
    (result) => !('kind' in result),
  );
  return 'kind' in judged ? judged : { inference, binding, slots, waiting: judged.waiting };
}

/**
 * How `takes` binds `callArguments` by `binder`, with each argument's slot and the arguments its
 * pack takes together, or why it can't. They depend only on the slots, the binder and the
 * arguments' names and spreads, so a function's own slots, the same at every call, bind each such
 * shape once (`ownBindings`).
 */
function boundArguments(
  takes: Takes,
  binder: Binder,
  callArguments: readonly CallArgument[],
  {
    endsInTrailing,
    takesContext,
  }: { readonly endsInTrailing: boolean; readonly takesContext: boolean },
): ArgumentBinding | BindingFailure {
  const bind = (): ArgumentBinding | BindingFailure => {
    const parameters = { slots: takes.parameters, takesContext };
    const binding = binder(parameters, ...bindingInputs(callArguments, endsInTrailing));
    return isBinding(binding)
      ? {
          binding,
          slots: argumentSlotsOf(takes.parameters, binding),
          packed: packItems(takes, binding),
        }
      : binding;
  };
  const byBinder = memo(ownBindings, takes.parameters, () => new Map());
  const byShape = memo(byBinder, binder, () => new Map());
  const shape = `${argumentShape(callArguments, endsInTrailing)}${takesContext ? '@' : ''}`;
  return memo(byShape, shape, bind);
}

/** A binding of arguments, with each argument's slot and the arguments a pack takes together. */
interface ArgumentBinding {
  readonly binding: Binding;
  readonly slots: ReadonlyMap<number, ArgumentSlot>;
  readonly packed: ReadonlySet<number>;
}

/** Each function's slots' bindings, by binder and by the shape of the arguments bound. */
const ownBindings = new WeakMap<
  readonly SignatureSlot[],
  Map<Binder, Map<string, ArgumentBinding | BindingFailure>>
>();

/** What binding reads of `callArguments`: each one's name or spread, and a trailing lambda. */
function argumentShape(callArguments: readonly CallArgument[], endsInTrailing: boolean): string {
  const shapes = callArguments.map(({ name, isSpread }) =>
    isSpread === true ? '...' : (name ?? ''),
  );
  return `${callArguments.length}:${shapes.join(',')}${endsInTrailing ? ';' : ''}`;
}

/**
 * The type arguments `written` gives `takes`' type parameters, in order (§8.1): those its head
 * writes, an implicit mark taking none.
 */
export function writtenFor(
  takes: Takes,
  written: readonly Type[] | undefined,
): Substitution | undefined {
  if (written === undefined) {
    return undefined;
  }
  const typeParameters = writtenTypeParametersOf(takes.typeParameters);
  return new Map(
    written.flatMap((type, index) => {
      const parameter = typeParameters[index];
      return parameter === undefined ? [] : [[parameter, type] as const];
    }),
  );
}

/**
 * Why the written type arguments don't suit the type parameters `takes`' head writes, if they don't:
 * too few or too many, or one for a pack that isn't a tuple type (§8.1).
 */
export function typeArgumentsInapplicability(
  takes: Takes,
  written: readonly Type[] | undefined,
): Inapplicability | undefined {
  if (written === undefined) {
    return undefined;
  }
  const typeParameters = writtenTypeParametersOf(takes.typeParameters);
  const minimum = typeParameters.filter((parameter) => parameter.defaultType === undefined).length;
  const maximum = typeParameters.length;
  if (maximum === 0 || written.length < minimum || written.length > maximum) {
    return { kind: 'typeArgumentCount', minimum, maximum };
  }
  const misfit = typeParameters.findIndex(
    (each, index) => each.isPack && !fillsPack(written[index] ?? errorType),
  );
  const [pack, type] = [typeParameters[misfit], written[misfit]];
  return pack === undefined || type === undefined
    ? undefined
    : { kind: 'packTypeArgument', parameter: pack, type };
}

/**
 * By argument number, the slot each argument fills, and the arguments a pack takes together, which
 * `matchPacks` matches, saying why they don't fill it.
 */
interface BoundArguments extends ArgumentMatching {
  readonly slots: ReadonlyMap<number, ArgumentSlot>;
  readonly packed: ReadonlySet<number>;
  readonly matchPacks: () => Inapplicability | undefined;
  /** Whether a slot is matched after the others, for what they give (awaited-unions.ts). */
  readonly awaits: (slot: ArgumentSlot | undefined) => boolean;
}

/**
 * Why the arguments don't fit `signature`'s parameters, matching them for inference meanwhile, or
 * the arguments that fit only as a relation not yet decided (`Inference.waits`).
 * Arguments with types of their own are matched first, in any order, so what inference finds
 * doesn't depend on where a placeholder stands; then a pack's, which take what those found; then
 * the placeholders of what the call's scope checks once it knows what is expected of it
 * (wiring/body/scopes/constraint-scope/index.ts), each refusing a parameter it can't be a value of;
 * and last, in the same order, those of the slots awaiting what all of these give (`awaits`).
 */
function judgedArguments(
  callArguments: readonly CallArgument[],
  bound: BoundArguments,
): Inapplicability | Waiting {
  const misfits: Misfit[] = [];
  const waiting = new Set<number>();
  /** Notes how the `index`-th argument fits, where it fits only maybe or not at all. */
  const note = (index: number, judgement: 'fits' | 'waits' | Misfit) => {
    if (judgement === 'waits') {
      waiting.add(index);
    } else if (judgement !== 'fits') {
      misfits.push(judgement);
    }
  };
  /** Judges the arguments a pack doesn't take that `isJudged` picks, by whether their slots await. */
  const judged = (
    awaiting: boolean,
    isJudged: (argument: CallArgument) => boolean,
  ): Inapplicability | undefined => {
    // Indexed rather than over `entries()`: this runs for every argument of every candidate.
    for (let index = 0; index < callArguments.length; index += 1) {
      const argument = callArguments[index];
      // A struct spread fills the context, which the call judges by name (context-provisions.ts).
      const judgement =
        argument !== undefined &&
        !bound.packed.has(index) &&
        argument.spreadsStruct !== true &&
        isJudged(argument) &&
        bound.awaits(bound.slots.get(index)) === awaiting
          ? judgedArgument(index, argument, bound)
          : 'fits';
      if (typeof judgement === 'object' && 'kind' in judgement) {
        return judgement;
      }
      note(index, judgement);
    }
    return undefined;
  };
  const hasPlaceholder = (argument: CallArgument) => isPlaceholder(argument.type);
  const isTyped = (argument: CallArgument) => !hasPlaceholder(argument);
  const refused =
    judged(false, isTyped) ??
    bound.matchPacks() ??
    judged(false, hasPlaceholder) ??
    judged(true, isTyped) ??
    judged(true, hasPlaceholder);
  if (refused !== undefined) {
    return refused;
  }
  return misfits.length === 0 ? { waiting } : { kind: 'arguments', misfits };
}

/**
 * How the `index`-th argument fits its slot: it fits, it fits only as a relation not yet decided
 * (`waits`), it doesn't, or the call can't take it.
 */
function judgedArgument(
  index: number,
  argument: CallArgument,
  matching: BoundArguments,
): 'fits' | 'waits' | Misfit | Inapplicability {
  const slot = matching.slots.get(index);
  if (slot === undefined) {
    unreachable(`Argument ${index} was bound to no parameter.`);
  }
  const byReference = slot.passing.kind === 'reference';
  if (argument.passing !== 'receiver' && byReference !== (argument.passing === 'reference')) {
    return { kind: 'reference', index, reference: byReference };
  }
  const { inference } = matching;
  const conflicts = inference.conflicts.size;
  const severalMembers = inference.severalMembers.size;
  const { waits } = inference;
  const fits = matchArgumentType(slot, argument, matching);
  const conflict = addedBy(inference.conflicts, conflicts);
  if (conflict?.kind === 'TypeBinder' && !isStructLiteral(argument.type, inference)) {
    return { kind: 'conflict', parameter: conflict };
  }
  const several = addedBy(inference.severalMembers, severalMembers);
  if (several !== undefined && several[0].kind === 'TypeBinder') {
    return { kind: 'severalMembers', index, parameter: several[0], found: several[1] };
  }
  if (!fits) {
    return {
      index,
      ...expectedNow(inference, slot.type),
      memberOf: inference.unionStoodForNow(slot.type),
    };
  }
  return inference.waits > waits ? 'waits' : 'fits';
}

/** Whether `type` is a `struct{…}`'s placeholder, bounded by the literal's shape. */
function isStructLiteral(type: Type | undefined, inference: Inference): boolean {
  return isPlaceholder(type) && hasShape(inference.reading.boundsOf(type.variable));
}

/**
 * Whether an argument with a type fits `slot`, matching it for inference. A reference's type is
 * its parameter's exactly, as an exact argument's is: no wrap into `T?` reaches the caller's place.
 * A method's receiver gives the type parameters it meets as they are, by reference exactly where
 * `&self` takes it (types/inference/infer.ts `matchReceiver`). A written literal, a receiver by value
 * too, is matched as one, its literal type fresh (§4.3); a literal of items fits a parameter its type
 * converts into (§8.1).
 */
export function matchArgumentType(
  slot: ArgumentSlot,
  argument: CallArgument,
  { inference, equal }: ArgumentMatching,
): boolean {
  const { type } = argument;
  if (type === undefined) {
    return true;
  }
  const exact = slot.passing.kind === 'reference' || argument.exact === true;
  if (
    slot.isReceiver &&
    (exact || (argument.literal === undefined && argument.numeric === undefined))
  ) {
    return inference.matchReceiver(slot.type, type, exact, equal);
  }
  if (exact) {
    return passedViewsOf(slot.type, { type, stored: argument.stored }).some((view) =>
      equal(slot.type, view),
    );
  }
  return inference.matchArgument(slot.type, { ...argument, type });
}

/**
 * The first item `collection` gained past its first `size`, as matching one argument added it;
 * collections keep insertion order. Most matches add none, so that case reads no item.
 */
function addedBy<Item>(
  collection: Iterable<Item> & { readonly size: number },
  size: number,
): Item | undefined {
  return collection.size > size ? [...collection][size] : undefined;
}
