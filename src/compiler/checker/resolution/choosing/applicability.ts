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
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { Binding } from '../../surface/resolved-call.ts';
import type { Fit, Fitting } from '../../types/fitting/fit/index.ts';
import { reshapes } from '../../types/fitting/fit/reshaping.ts';
import { Inference } from '../../types/inference/infer.ts';
import type { LowerBound } from '../../types/inference/variable-bounds.ts';
import { isPlaceholder } from '../../types/inference/variables.ts';
import type { Substitution } from '../../types/parts/substitution.ts';
import { widened } from '../../types/parts/widening.ts';
import { fillsPack } from '../../types/type/function-types.ts';
import type { ParameterSlot, Type } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';
import { argumentSlotsOf, type Binder, isBinding } from './binding.ts';
import type {
  ArgumentMatching,
  CallArgument,
  Inapplicability,
  Misfit,
  Takes,
} from './call-arguments.ts';
import { packInapplicability, packItems } from './packs.ts';

/**
 * A call's arguments as choosing takes them: as passed, with any type arguments, bound by `binder`.
 */
export interface Given {
  readonly callArguments: readonly CallArgument[];
  readonly written: readonly Type[] | undefined;
  readonly binder: Binder;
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
  readonly slots: ReadonlyMap<number, ParameterSlot>;
  /** The arguments, by number, that fit only as a relation not yet decided (`Inference.waits`). */
  readonly waiting: ReadonlySet<number>;
}

/** The arguments that fit only as a relation not yet decided, by number (`Taken.waiting`). */
type Waiting = Pick<Taken, 'waiting'>;

/**
 * How a function taking `takes` takes `callArguments` and any written type arguments: which
 * parameter each argument fills and what inference found matching them, or why it can't. A function
 * value's call (constructs/closures/value-calls.ts) is judged here too, as a signature with no type
 * parameters.
 */
export function takenBy(
  checker: CheckerContext,
  takes: Takes,
  { callArguments, written, binder, fitting = checker.fitting, ...at }: Given,
): Taken | Inapplicability {
  const counted = typeArgumentsInapplicability(takes, written);
  if (counted !== undefined) {
    return counted;
  }
  const binding = binder(takes.parameters, callArguments);
  if (!isBinding(binding)) {
    return binding;
  }
  const inference = new Inference(takes.typeParameters, fitting, writtenFor(takes, written), {
    site: at.site,
    copying: at.scope,
    notesConflictingUses: at.notesConflictingUses,
  });
  const slots = argumentSlotsOf(takes.parameters, binding);
  const packed = packItems(takes, binding);
  // A rejected candidate's later arguments explain conflicts with the earlier ones, including
  // a prefix inferred from a mismatching reference. None of those bounds reaches another choice.
  const judged = inference.collectEqualities(
    (equal) => {
      const matching = { inference, equal };
      const matchPacks = () => packInapplicability(takes, binding, callArguments, matching);
      return judgedArguments(callArguments, { slots, packed, matchPacks, ...matching });
    },
    (result) => !('kind' in result),
  );
  return 'kind' in judged ? judged : { inference, binding, slots, waiting: judged.waiting };
}

/** Prefer an applicable signature that keeps all the same numeric bases and at least one more. */
export function preferringNumericBases<T extends Taken>(
  checker: Pick<CheckerContext, 'fitOf' | 'fitValue'>,
  choices: T[],
  args: readonly CallArgument[],
): T[] {
  if (choices.length < 2) {
    return choices;
  }
  const ranked = choices.map((choice) => {
    const argumentsBuilt = new Set<number>();
    const leavesBuilt = new Set<LowerBound>();
    for (const [index, argument] of args.entries()) {
      if (argument.type !== undefined) {
        for (const leaf of choice.inference.numericLeaves(argument.type).converted) {
          leavesBuilt.add(leaf);
        }
      }
      if (
        argument.type !== undefined &&
        instantiatedFitOf(checker, choice, args, index)?.fit?.conversion.kind === 'numeric'
      ) {
        argumentsBuilt.add(index);
      }
    }
    return { choice, argumentsBuilt, leavesBuilt };
  });
  return ranked
    .filter(
      (ours) =>
        !ranked.some(
          (other) =>
            (other.argumentsBuilt.size < ours.argumentsBuilt.size ||
              other.leavesBuilt.size < ours.leavesBuilt.size) &&
            subsetOf(other.argumentsBuilt, ours.argumentsBuilt) &&
            subsetOf(other.leavesBuilt, ours.leavesBuilt),
        ),
    )
    .map(({ choice }) => choice);
}

function subsetOf<Position>(some: ReadonlySet<Position>, all: ReadonlySet<Position>): boolean {
  return some.size <= all.size && [...some].every((position) => all.has(position));
}

/**
 * Whether `taken` takes an argument only reshaped: a plain function made async (§6.4), a lambda
 * the call decides by the type its written parameters make it among them, converted between a
 * one-element tuple and its element (§4.5) or part by part (§8.1), or a `struct{…}` built as a
 * struct rather than its own shape (§5.2). Choosing asks it only to break a tie, so it isn't part
 * of `Taken`.
 */
export function reshapesArguments(
  checker: Pick<CheckerContext, 'fitOf' | 'fitValue' | 'typeRules'>,
  taken: Taken,
  callArguments: readonly CallArgument[],
): boolean {
  return callArguments.some((argument, index) => {
    if (
      argument.type !== undefined &&
      taken.inference.numericLeaves(argument.type).converted.length > 0
    ) {
      return true;
    }
    const instantiated = instantiatedFitOf(checker, taken, callArguments, index);
    if (instantiated === undefined) {
      return false;
    }
    // Its literals read as their bases, as a written literal argument's type is (§4.3): taking them
    // as the literals they are reshapes nothing at run time, where a literal is its base's value.
    if (instantiated.fit?.conversion.kind === 'numeric') {
      return true;
    }
    const base = widened(instantiated.type, 'built', checker.typeRules);
    const fit =
      base === instantiated.type ? instantiated.fit : checker.fitOf(base, instantiated.expected);
    // A `struct{…}`'s shape fitting no parameter builds the struct it is passed as (§5.2).
    return fit === undefined ? base.kind === 'anonymous' : reshapes(fit);
  });
}

/**
 * Why `taken` takes an argument it fits only as a relation not yet decided (`Taken.waiting`): one
 * not fitting its parameter as the call instantiates it so far, a type parameter left unknown held
 * as it is. Undefined where each fits.
 */
export function unsettledMisfit(
  checker: Pick<CheckerContext, 'fitOf' | 'fitValue'>,
  taken: Taken,
  callArguments: readonly CallArgument[],
): Inapplicability | undefined {
  const misfits = [...taken.waiting].flatMap((index) => {
    const instantiated = instantiatedFitOf(checker, taken, callArguments, index);
    return instantiated === undefined || instantiated.fit !== undefined
      ? []
      : [{ index, expected: instantiated.expected }];
  });
  return misfits.length === 0 ? undefined : { kind: 'arguments', misfits };
}

/**
 * How the `index`-th argument fits its parameter as the call instantiates it so far: its type as
 * its value keeps it, a written literal's its literal (§4.3), and what the scope still infers as its
 * bounds tell, as a lambda's written parameters; the parameter's type, read alike; and the fit, if
 * any. Undefined for an argument of no type yet.
 */
function instantiatedFitOf(
  checker: Pick<CheckerContext, 'fitOf' | 'fitValue'>,
  { inference, slots }: Taken,
  callArguments: readonly CallArgument[],
  index: number,
): { readonly type: Type; readonly expected: Type; readonly fit: Fit | undefined } | undefined {
  const argument = callArguments[index];
  const given = argument?.literal ?? argument?.type;
  const type = given === undefined ? undefined : inference.tentativeIn(given);
  const slot = slots.get(index);
  if (type === undefined || slot === undefined) {
    return undefined;
  }
  const declared = inference.substituted(slot.type);
  const expected = inference.tentativeIn(declared) ?? declared;
  return { type, expected, fit: checker.fitValue({ type, numeric: argument?.numeric }, expected) };
}

/** The type arguments `written` gives `takes`' type parameters, in order (§8.1). */
export function writtenFor(
  { typeParameters }: Takes,
  written: readonly Type[] | undefined,
): Substitution | undefined {
  if (written === undefined) {
    return undefined;
  }
  return new Map(
    written.flatMap((type, index) => {
      const parameter = typeParameters[index];
      return parameter === undefined ? [] : [[parameter, type] as const];
    }),
  );
}

/**
 * Why the written type arguments don't suit `typeParameters`, if they don't: too few or too many,
 * or one for a pack that isn't a tuple type (§8.1).
 */
export function typeArgumentsInapplicability(
  { typeParameters }: Takes,
  written: readonly Type[] | undefined,
): Inapplicability | undefined {
  if (written === undefined) {
    return undefined;
  }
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
  readonly slots: ReadonlyMap<number, ParameterSlot>;
  readonly packed: ReadonlySet<number>;
  readonly matchPacks: () => Inapplicability | undefined;
}

/**
 * Why the arguments don't fit `signature`'s parameters, matching them for inference meanwhile, or
 * the arguments that fit only as a relation not yet decided (`Inference.waits`).
 * Arguments with types of their own are matched first, in any order, so what inference finds
 * doesn't depend on where a placeholder stands; then a pack's, which take what those found; and
 * last the placeholders of what the call's scope checks once it knows what is expected of it
 * (wiring/body/constraint-scope.ts), each refusing a parameter it can't be a value of.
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
  /** Judges the arguments a pack doesn't take that `isJudged` picks. */
  const judged = (isJudged: (argument: CallArgument) => boolean): Inapplicability | undefined => {
    // Indexed rather than over `entries()`: this runs for every argument of every candidate.
    for (let index = 0; index < callArguments.length; index += 1) {
      const argument = callArguments[index];
      const judgement =
        argument !== undefined && !bound.packed.has(index) && isJudged(argument)
          ? judgedArgument(index, argument, bound)
          : 'fits';
      if (typeof judgement === 'object' && 'kind' in judgement) {
        return judgement;
      }
      note(index, judgement);
    }
    return undefined;
  };
  const refused =
    judged((argument) => !isPlaceholder(argument.type)) ??
    bound.matchPacks() ??
    judged((argument) => isPlaceholder(argument.type));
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
  if (argument.passing !== 'receiver' && slot.reference !== (argument.passing === 'reference')) {
    return { kind: 'reference', index, reference: slot.reference };
  }
  const { inference } = matching;
  const conflicts = inference.conflicts.size;
  const severalMembers = inference.severalMembers.size;
  const { waits } = inference;
  const fits = typedFits(slot, argument, matching);
  const conflict = addedBy(inference.conflicts, conflicts);
  if (conflict?.kind === 'TypeParameter') {
    return { kind: 'conflict', parameter: conflict };
  }
  const several = addedBy(inference.severalMembers, severalMembers);
  if (several !== undefined && several[0].kind === 'TypeParameter') {
    return { kind: 'severalMembers', index, parameter: several[0], found: several[1] };
  }
  if (!fits) {
    return { index, expected: inference.substituted(slot.type) };
  }
  return inference.waits > waits ? 'waits' : 'fits';
}

/**
 * Whether an argument with a type fits `slot`, matching it for inference. A reference's type is
 * its parameter's exactly, as an exact argument's is: no wrap into `T?` reaches the caller's place.
 * A method's receiver gives the type parameters it meets as they are, by reference exactly where
 * `&self` takes it (types/inference/infer.ts `matchReceiver`). A written literal, a receiver by value
 * too, is matched as one, its literal type fresh (§4.3); a literal of items fits a parameter its type
 * converts into (§8.1).
 */
function typedFits(
  slot: ParameterSlot,
  argument: CallArgument,
  { inference, equal }: ArgumentMatching,
): boolean {
  const { type } = argument;
  if (type === undefined) {
    return true;
  }
  if (
    argument.passing === 'receiver' &&
    (slot.reference || (argument.literal === undefined && argument.numeric === undefined))
  ) {
    return inference.matchReceiver(slot.type, type, slot.reference, equal);
  }
  if (argument.exact === true || argument.passing === 'reference') {
    return equal(slot.type, type);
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
