/**
 * The operations on a NamedFunction (bindings.ts): a function as a name finds it, with the
 * published name and the aliases that contributed it.
 *
 * Function lookup keeps the published name and the contributing aliases of each declaration. Calls
 * reached on several routes are one candidate; a listing keeps distinct public names.
 */
import { distinctItems, sameItems } from '../../foundation/structures/equality.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import type { NameBinding, NamedFunction, NameOrigin } from './bindings.ts';

export const declarationOrigins: readonly NameOrigin[] = ['declaration'];

export function directFunction(declaration: FunctionDeclaration): NamedFunction {
  return { declaration, name: declaration.name.text, origins: declarationOrigins };
}

export function namedFunctions(
  name: string,
  bindings: readonly NameBinding[],
): readonly NamedFunction[] {
  const origins = new Map<FunctionDeclaration, Set<NameOrigin>>();
  for (const { entity, spelling } of bindings) {
    if (entity.kind === 'functions') {
      for (const declaration of entity.overloads) {
        memo(origins, declaration, () => new Set()).add(spelling);
      }
    }
  }
  return [...origins].map(([declaration, spellings]) => ({
    declaration,
    name,
    origins: [...spellings],
  }));
}

export function uniqueFunctions(candidates: readonly NamedFunction[]): readonly NamedFunction[] {
  const named = new Map<string, Map<FunctionDeclaration, NamedFunction>>();
  for (const candidate of candidates) {
    const { declaration } = candidate;
    const group = memo(named, candidate.name, () => new Map());
    const earlier = group.get(declaration);
    if (earlier === undefined) {
      group.set(declaration, candidate);
    } else if (!sameNameOrigins(earlier.origins, candidate.origins)) {
      const origins = distinctItems([...earlier.origins, ...candidate.origins], sameOrigin);
      group.set(declaration, { ...candidate, origins });
    }
  }
  return [...named.values()].flatMap((group) => [...group.values()]);
}

export function sameOrigin(left: NameOrigin, right: NameOrigin): boolean {
  return (
    left === right ||
    (left !== 'declaration' &&
      right !== 'declaration' &&
      left.module === right.module &&
      left.name === right.name)
  );
}

export const sameNameOrigins = sameItems<NameOrigin>(sameOrigin);
