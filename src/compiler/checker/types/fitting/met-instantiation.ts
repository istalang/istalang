/**
 * The instantiation of a trait a type meets where an `any` type's trait bound asks for another
 * (§8.3), as the program's one search finds it
 * (resolution/conformance/met-instantiations/index.ts), kept per type and trait bound, so fitting,
 * dispatch and the reports of a misfit read one answer.
 *
 * An instantiation proposed may leave a trait parameter to whoever asks (`every`): a witness generic
 * in it (`fn draw<E>(self: Stat) -> Array<E>` for `Component<E>`) meets every instantiation there,
 * so it is no type, and relating through it binds nothing at that position (§8.1). Its own variant,
 * neither a type standing in for "anything" nor a missing proposal, which would say "none".
 */

import { sameItems } from '../../../../foundation/structures/equality.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { type Substitution, substitute } from '../parts/substitution.ts';
import type { TraitBound, Type } from '../type/index.ts';
import type { Trait } from '../type/traits/trait.ts';
import type { TypeRules } from '../type/type-rules.ts';

/**
 * The instantiation of a trait bound's trait a type meets in its place: one, none, or several that
 * fit, none closer than the others.
 */
export type MetInstantiation =
  | { readonly kind: 'met'; readonly traitBound: TraitBound }
  | { readonly kind: 'none' }
  | { readonly kind: 'several'; readonly fitting: readonly TraitBound[] };

/**
 * An instantiation of a trait a type may meet, and the type that meets it so: the type itself, or
 * the instantiation of it a witness is declared for (`Box<Scope>` for `fn draw(self: Box<Scope>,
 * s: Scope)`), which a type holding variables must then be.
 */
export interface ProposedInstantiation {
  readonly self: Type;
  readonly traitBound: ProposedTraitBound;
}

/** A trait at the arguments proposed for it, each a type or every one (`every`). */
export interface ProposedTraitBound {
  readonly trait: Trait;
  readonly arguments: readonly ProposedArgument[];
}

/** A trait parameter's argument proposed: a type, or every type, a witness generic in it. */
export type ProposedArgument = Type | EveryArgument;

/** Every type stands at a trait parameter: a witness generic in it meets each instantiation. */
export interface EveryArgument {
  readonly kind: 'every';
}

/** The one `EveryArgument`. */
export const everyArgument: EveryArgument = { kind: 'every' };

/** `proposed` where `asked` asks: each position it meets at every type is `asked`'s own there. */
export function proposedAt(proposed: ProposedTraitBound, asked: TraitBound): TraitBound {
  return {
    trait: proposed.trait,
    arguments: proposed.arguments.map((argument, index) =>
      argument.kind === 'every'
        ? (asked.arguments[index] ?? unreachable('A trait bound asks at each parameter.'))
        : argument,
    ),
  };
}

/** `proposed` with `substitution` applied to each type it proposes; every type stays every type. */
export function substituteProposed(
  proposed: ProposedInstantiation,
  substitution: Substitution,
  rules: TypeRules,
): ProposedInstantiation {
  const { self, traitBound } = proposed;
  return {
    self: substitute(self, substitution, rules),
    traitBound: {
      trait: traitBound.trait,
      arguments: traitBound.arguments.map((argument) =>
        argument.kind === 'every' ? argument : substitute(argument, substitution, rules),
      ),
    },
  };
}

/** Whether two instantiations proposed are one. */
export function sameProposedInstantiation(
  first: ProposedInstantiation,
  second: ProposedInstantiation,
): boolean {
  return (
    sameNormalForm(first.self, second.self) &&
    first.traitBound.trait === second.traitBound.trait &&
    sameItems(sameArgument)(first.traitBound.arguments, second.traitBound.arguments)
  );
}

function sameArgument(first: ProposedArgument, second: ProposedArgument): boolean {
  return first.kind === 'every' || second.kind === 'every'
    ? first.kind === second.kind
    : sameNormalForm(first, second);
}
