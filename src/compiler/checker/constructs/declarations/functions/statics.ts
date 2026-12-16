/**
 * Static functions by the type they are declared on (§6.2): `fn Duration.zero()` belongs to
 * `Duration`, not to an overload set of `zero`. Each module's are indexed once, by what their owner
 * names where it is written, as types/written/names/named-types.ts keys it: an alias's owner is the
 * type it stands for, an anonymous struct among them (§4.6).
 */

import { addToGroup } from '../../../../../foundation/structures/collections/groups.ts';
import { sameEntries, sameItems } from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import {
  declaredFunctions,
  type FunctionDeclaration,
} from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { declaredOwnerOf, type StaticOwner } from '../../../types/written/names/static-owners.ts';

export class StaticFunctions {
  readonly #checker: CheckerContext;
  readonly #byModule: EntryTable<
    CheckerNote,
    ModuleId,
    ReadonlyMap<StaticOwner, readonly FunctionDeclaration[]>
  >;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#byModule = checker.entries.table({
      name: 'statics',
      compute: (module) => this.#index(module),
      equal: sameEntries(sameItems()),
    });
  }

  /** The static functions declared on `owner` in `module`. */
  in(module: ModuleId, owner: StaticOwner): readonly FunctionDeclaration[] {
    return this.#byModule.get(module).get(owner) ?? [];
  }

  #index(module: ModuleId): ReadonlyMap<StaticOwner, readonly FunctionDeclaration[]> {
    const index = new Map<StaticOwner, FunctionDeclaration[]>();
    const items = this.#checker.inputs.itemsOf(module);
    const statics = declaredFunctions({ items }).filter((declared) => declared.owner !== undefined);
    for (const item of statics) {
      const owner = declaredOwnerOf(this.#checker, module, item);
      if (owner !== undefined) {
        addToGroup(index, owner, item);
      }
    }
    return index;
  }
}
