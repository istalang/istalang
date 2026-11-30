/**
 * A program's enum variants, by name and by enum, as linking resolves a bare name (§5.3) or a
 * qualified one (`Color.Red`) to them.
 *
 * A bare name may be a variant of an enum its module never imports, the expected type deciding,
 * but only of one its module's own program loads: a module reports what it reports alone, whatever
 * else its project declares.
 */

import { addToGroup } from '../../../foundation/structures/groups.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import { modulesLoadedWith } from '../../program/modules.ts';
import type { Program } from '../../program/program.ts';
import type { EnumDeclaration } from '../../syntax/declarations/type-declarations.ts';
import type { VariantEntity } from '../entities/types.ts';
import type { ModuleBindings } from '../module/module-bindings.ts';

export class VariantIndex {
  readonly #program: Program;
  readonly #byName = new Map<string, VariantEntity[]>();
  readonly #ofEnum = new Map<EnumDeclaration, ReadonlyMap<string, VariantEntity>>();
  readonly #loadedWith = new Map<ModuleId, ReadonlySet<ModuleId>>();
  readonly #namesIn = new Map<ModuleId, readonly string[]>();

  constructor(program: Program, locals: Iterable<ModuleBindings>) {
    this.#program = program;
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

  /** The variants named `name` that a bare name in `module` may be: of enums its program loads. */
  namedIn(module: ModuleId, name: string): readonly VariantEntity[] {
    const loaded = memo(this.#loadedWith, module, () => modulesLoadedWith(this.#program, module));
    return this.named(name).filter((variant) => loaded.has(variant.module));
  }

  /** The names a bare name in `module` may take as a variant. */
  namesIn(module: ModuleId): readonly string[] {
    return memo(this.#namesIn, module, () =>
      [...this.#byName.keys()].filter((name) => this.namedIn(module, name).length > 0),
    );
  }

  /** The variant `name` of `declaration`. */
  of(declaration: EnumDeclaration, name: string): VariantEntity | undefined {
    return this.#ofEnum.get(declaration)?.get(name);
  }
}
