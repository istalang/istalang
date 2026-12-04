/**
 * An or-pattern's alternatives, a value pattern's `A | B` (§11.3) and a type case's `A or B`
 * (proposal 22, decision 33) alike: each binds into a scope of its own; the first's names are then
 * declared where the pattern binds, and a later one's name is the first's entity of that name, so
 * whichever alternative matched, what follows reads one. A name only a later alternative binds is
 * declared too, so it resolves where it is read; the checker reports that the alternatives differ.
 */

import type { Identifier } from '../../syntax/tree/node.ts';
import type { LocalBinder } from '../module/local-binder.ts';
import { type LocalEntity, Scope } from '../module/scope.ts';

/** Binds `alternatives` (the banner), each by `bindIn` into a scope of its own under `into`. */
export function bindAlternatives<Alternative>(
  binder: LocalBinder,
  into: Scope,
  alternatives: readonly Alternative[],
  bindIn: (alternative: Alternative, own: Scope) => void,
): void {
  const adopting: Adopting = { into, first: new Map() };
  for (const alternative of alternatives) {
    const own = Scope.nested(into);
    bindIn(alternative, own);
    for (const name of own.definedSince(into)) {
      const entity = own.lookup(name);
      if (entity !== undefined) {
        adopt(binder, adopting, entity);
      }
    }
  }
}

/** Where the alternatives' names are declared, and the first entity of each. */
interface Adopting {
  readonly into: Scope;
  readonly first: Map<string, LocalEntity>;
}

/**
 * Makes an alternative's `entity` the first alternative's of its name, or, binding a name no
 * earlier alternative did, declares it where all bind.
 */
function adopt(binder: LocalBinder, { into, first }: Adopting, entity: LocalEntity): void {
  const name = bindingNameOf(entity);
  if (name === undefined) {
    return;
  }
  const earlier = first.get(name.text);
  if (earlier !== undefined) {
    binder.record(name, earlier);
  } else if (binder.declare(into, name, entity)) {
    first.set(name.text, entity);
  }
}

/** The name a pattern binds `entity` by: a value pattern's variable, or a case's `infer`. */
function bindingNameOf(entity: LocalEntity): Identifier | undefined {
  if (entity.kind === 'variable') {
    return entity.name;
  }
  return entity.kind === 'type' && entity.declaration.kind === 'TypeBinder'
    ? entity.declaration.name
    : undefined;
}
