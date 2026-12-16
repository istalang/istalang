/**
 * The overload sets a module declares (§6.2, §6.3): its top-level functions by name, and its static
 * functions by the type they are declared on, then by name. `fn Duration.zero()` belongs to
 * `Duration`, not to an overload set of `zero`. A static's owner is what it names where it is
 * written, as types/written/names/named-types.ts keys it: an alias's owner is the type it stands
 * for, an anonymous struct among them (§4.6). A static whose owner names no type is in no set.
 *
 * Only the module's own declarations: never the prelude's or an import's, so what a set holds (and
 * an overload's place in it, which lowering's entry keys spell) never depends on another module.
 * Resolution, clash checks and entry keys all read these sets.
 */

import { addToGroup } from '../../../../../foundation/structures/collections/groups.ts';
import { sameEntries, sameItems } from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { isFieldsFunction } from '../../../../syntax/declarations/field-defaults.ts';
import {
  declaredFunctions,
  type FunctionDeclaration,
} from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import type { DeclaredOverloadSets } from '../../../contexts/overload-sets.ts';
import { declaredOwnerOf, type StaticOwner } from '../../../types/written/names/static-owners.ts';

export class DeclaredOverloads {
  readonly #checker: CheckerContext;
  readonly #byModule: EntryTable<CheckerNote, ModuleId, DeclaredOverloadSets>;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    const sameByName = sameEntries<string, readonly FunctionDeclaration[]>(sameItems());
    this.#byModule = checker.entries.table({
      name: 'declared overloads',
      compute: (module) => this.#index(module),
      equal: (left, right) =>
        sameByName(left.topLevel, right.topLevel) &&
        sameEntries(sameByName)(left.statics, right.statics),
    });
  }

  /** The overload sets `module` declares. */
  in(module: ModuleId): DeclaredOverloadSets {
    return this.#byModule.get(module);
  }

  /** The functions of `name` `module` declares at its top level. */
  topLevel(module: ModuleId, name: string): readonly FunctionDeclaration[] {
    return this.in(module).topLevel.get(name) ?? [];
  }

  /**
   * The overload set `declaration`, declared in `module`, is among: a fields function overloads
   * nothing, so it is alone in its own; empty for a static of no type.
   */
  overloadsOf(module: ModuleId, declaration: FunctionDeclaration): readonly FunctionDeclaration[] {
    if (isFieldsFunction(declaration)) {
      return [declaration];
    }
    const name = declaration.name.text;
    if (declaration.owner === undefined) {
      return this.topLevel(module, name);
    }
    const owner = declaredOwnerOf(this.#checker, module, declaration);
    return (owner === undefined ? undefined : this.in(module).statics.get(owner)?.get(name)) ?? [];
  }

  #index(module: ModuleId): DeclaredOverloadSets {
    const topLevel = new Map<string, FunctionDeclaration[]>();
    const statics = new Map<StaticOwner, Map<string, FunctionDeclaration[]>>();
    for (const item of declaredFunctions({ items: this.#checker.inputs.itemsOf(module) })) {
      const owner = item.owner && declaredOwnerOf(this.#checker, module, item);
      if (item.owner === undefined) {
        addToGroup(topLevel, item.name.text, item);
      } else if (owner !== undefined) {
        addToGroup(
          memo(statics, owner, () => new Map()),
          item.name.text,
          item,
        );
      }
    }
    return { topLevel, statics };
  }
}
