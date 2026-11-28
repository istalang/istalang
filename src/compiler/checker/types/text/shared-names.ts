/**
 * How nominal types that one message spells together read when two of them share a name
 * (type-text.ts, `typeTextsTogether`): each by its module's path, `/lib/forms/form.Form`, so the
 * message never reads `Form` against `Form`. Where two of them lie in two copies of one package
 * (proposal 18, Identity), each such type also names its package's name and version, which the
 * program's packages give, as the paths alone don't tell which version each copy is.
 *
 * The types are found by the one walk over a type's parts (`nominalsIn`), before anything prints,
 * so printing reads the answer and records nothing.
 */

import { type ModuleId, packageOfModule } from '../../../program/module-ids.ts';
import type { PackageIdentity } from '../../../program/program.ts';
import type { NominalEntity, Type } from '../type/index.ts';
import { nominalsIn } from '../type/type-children.ts';

/** The package the copy holding a module is a copy of, as a message tells copies apart. */
export type PackagesOf = (module: ModuleId) => PackageIdentity | undefined;

/** How a nominal type whose name another shares reads instead of its name alone. */
export interface SharedNameReading {
  readonly name: string;
  readonly label?: string;
}

/** How each nominal type among `types` reads where another of them shares its name. */
export function sharedNameReadings(
  types: readonly Type[],
  packageOf: PackagesOf,
): ReadonlyMap<NominalEntity, SharedNameReading> {
  const byName = new Map<string, Set<NominalEntity>>();
  for (const { entity } of types.flatMap(nominalsIn)) {
    const name = entity.declaration.name.text;
    byName.set(name, (byName.get(name) ?? new Set()).add(entity));
  }
  const reads = new Map<NominalEntity, SharedNameReading>();
  for (const [name, entities] of byName) {
    const sharing = [...entities];
    for (const entity of sharing.length > 1 ? sharing : []) {
      const identity = packageOf(entity.module);
      const copyOfOther =
        identity !== undefined &&
        sharing.some(
          (other) =>
            packageOfModule(other.module) !== packageOfModule(entity.module) &&
            packageOf(other.module)?.name === identity.name,
        );
      reads.set(entity, {
        name: `${entity.module}.${name}`,
        ...(copyOfOther ? { label: `${identity.name} ${identity.version}` } : {}),
      });
    }
  }
  return reads;
}
