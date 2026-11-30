/**
 * A program's enum variants, by name and by enum, as linking resolves a bare name (§5.3) or a
 * qualified one (`Color.Red`) to them.
 */

import { addToGroup } from '../../../foundation/structures/groups.ts';
import type { EnumDeclaration } from '../../syntax/declarations/type-declarations.ts';
import type { VariantEntity } from '../entities/types.ts';
import type { ModuleBindings } from '../module/module-bindings.ts';

export class VariantIndex {
  readonly #byName = new Map<string, VariantEntity[]>();
  readonly #ofEnum = new Map<EnumDeclaration, ReadonlyMap<string, VariantEntity>>();

  constructor(locals: Iterable<ModuleBindings>) {
    for (const local of locals) {
      for (const [declaration, variants] of local.variants) {
        this.#ofEnum.set(declaration, variants);
        for (const [name, variant] of variants) {
          addToGroup(this.#byName, name, variant);
        }
      }
    }
  }

  /** The variants named `name`, of every enum the program declares. */
  named(name: string): readonly VariantEntity[] {
    return this.#byName.get(name) ?? [];
  }

  /** The names some variant has. */
  names(): Iterable<string> {
    return this.#byName.keys();
  }

  /** The variant `name` of `declaration`. */
  of(declaration: EnumDeclaration, name: string): VariantEntity | undefined {
    return this.#ofEnum.get(declaration)?.get(name);
  }
}
