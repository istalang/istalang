/**
 * The vocabulary a call's arguments and a candidate's parameters share across resolution
 * (binding.ts, packs.ts, applicability.ts, ../choice.ts).
 *
 * Keeping these types beneath `packs.ts`, `applicability.ts` and `../choice.ts` lets dependencies
 * inside `resolution/` point strictly downward.
 */

import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type { WrittenProducer } from '../../../types/fitting/producer.ts';
import type { ExactMatch, Inference } from '../../../types/inference/infer.ts';
import { mentions, openKeysIn } from '../../../types/parts/type-parts.ts';
import type { RestSlot } from '../../../types/type/functions/function-types.ts';
import type { OpenKey, Type } from '../../../types/type/index.ts';
import type { ArgumentSlot, BindingFailure } from './binding.ts';
import type { SignatureContext } from './signature-contexts.ts';

/**
 * A parameter as choosing sees it: its type and passing, its name unless a method's `self`, which
 * no call names (§6.1), whether it is that `self` receiver (§6.2), whether it has a default, and
 * whether it is a rest parameter, an array's or a pack's.
 */
export interface SignatureSlot extends ArgumentSlot {
  readonly name: string | undefined;
  readonly hasDefault: boolean;
  readonly rest: RestSlot | undefined;
}

/** A candidate's inference and the tentative exact matches that can explain its argument conflicts. */
export interface ArgumentMatching {
  readonly inference: Inference;
  readonly equal: ExactMatch;
}

/**
 * What `takenBy` matches: a signature's type parameters, its written parameters, and the context it
 * takes after them, which no argument reaches but a struct spread (§6.1); none for none.
 */
export interface Takes {
  readonly typeParameters: readonly TypeBinder[];
  readonly parameters: readonly SignatureSlot[];
  readonly context: SignatureContext | undefined;
}

/**
 * How an argument is passed: as a value, by `&`, or as a method's receiver, which its `self`
 * takes either way (§6.2).
 */
export type ArgumentPassing = 'value' | 'reference' | 'receiver';

/**
 * An argument as choosing sees it: its type, a placeholder of the call's constraint scope for one
 * the scope checks once it knows what the call expects of it
 * (wiring/body/scopes/constraint-scope/index.ts); how it is passed; its name when named; for a
 * spread, the type of its items; and for a literal written in place, its literal type, which it has
 * where a parameter expects one (§4.3, types/inference/infer.ts `literalType`), its type being its
 * base's.
 */
export interface CallArgument extends Omit<WrittenProducer, 'type'> {
  readonly type: Type | undefined;
  readonly passing: ArgumentPassing;
  /**
   * Whether it fits only a parameter of its type exactly, with no conversion: a witness's (§8.2),
   * or a spread's items, which are copied or iterated as they are (§6.1).
   */
  readonly exact?: boolean;
  readonly name?: string | undefined;
  readonly isSpread?: boolean | undefined;
  /** For a spread, whether it spreads a struct, which fills a context whole (§6.1). */
  readonly spreadsStruct?: boolean | undefined;
  /**
   * A `&` argument naming a variable narrowing narrowed: its declared type, which a parameter of it
   * takes instead of the narrowed one, the variable then passed whole (proposal 19, Rule 2).
   */
  readonly stored?: Type | undefined;
}

/**
 * The types `argument`, `&` of a variable narrowing narrowed, may be passed as to a parameter of
 * `slot`, in the order tried (proposal 19, Rule 2): a parameter no type parameter decides takes the
 * narrowed view where it is of that type; one a type parameter decides is inferred from the
 * declared view as it was before narrowing (`swap<T>(a: &T, b: &T)`), else from the narrowed one
 * (`add<T>(xs: &Array<T>, …)`). Any other argument is passed as it reads.
 */
export function passedViewsOf(
  slot: Type,
  { type, stored }: { readonly type: Type; readonly stored: Type | undefined },
): readonly Type[] {
  if (stored === undefined) {
    return [type];
  }
  return openKeysIn(slot).length === 0 ? [type, stored] : [stored, type];
}

/** An argument that doesn't fit, by position, with its parameter's type as found so far. */
export interface Misfit {
  readonly index: number;
  readonly expected: Type;
  /** The call's own type parameters `expected` still mentions, found nothing for: they refuse none. */
  readonly unfound: () => ReadonlySet<OpenKey>;
  /** Where `expected` is a member parameter, the union it stands for, as the call settled it. */
  readonly memberOf?: Type | undefined;
}

/**
 * `declared` as `inference` has it so far, and what it hasn't found there: what a misfit there
 * expects. What was found is kept, since the arguments matched after may find more.
 */
export function expectedNow(
  inference: Inference,
  declared: Type,
): Pick<Misfit, 'expected' | 'unfound'> {
  const found = inference.substitution();
  return {
    expected: inference.substituted(declared, found),
    unfound: () => {
      // A key opening leaves is none of the call's own.
      const opened = inference.open(declared);
      return new Set(
        openKeysIn(declared).filter((key) => !(found.has(key) || mentions(opened, key))),
      );
    },
  };
}

/** Why a candidate can't take a call's arguments. */
export type Inapplicability =
  | BindingFailure
  | { readonly kind: 'typeArgumentCount'; readonly minimum: number; readonly maximum: number }
  /** The argument at `index` is passed by value where its parameter takes `&` (`reference`), or the reverse. */
  | { readonly kind: 'reference'; readonly index: number; readonly reference: boolean }
  /** Two arguments gave one type parameter types that don't agree (§8.1). */
  | { readonly kind: 'conflict'; readonly parameter: TypeBinder }
  /**
   * The argument at `index` gave a member parameter (`T in U`) a value of `found`, several members
   * of its union where it takes one (§8.1).
   */
  | {
      readonly kind: 'severalMembers';
      readonly index: number;
      readonly parameter: TypeBinder;
      readonly found: Type;
    }
  /**
   * The arguments a pack's rest parameter collects don't fill it (§8.1): `index` is the first, and
   * `found` the tuple of their types when they are single values, which fill no pack of `expected`.
   */
  | {
      readonly kind: 'pack';
      readonly index: number;
      readonly expected: Type;
      readonly found: Type | undefined;
    }
  /** A written type argument for a pack isn't a tuple type (§8.1). */
  | { readonly kind: 'packTypeArgument'; readonly parameter: TypeBinder; readonly type: Type }
  /** The arguments that don't fit their parameters, by position, with the parameter's type. */
  | {
      readonly kind: 'arguments';
      readonly misfits: readonly Misfit[];
    };
