/**
 * How nominal types that one message spells together read when two of them share a name
 * (type-text.ts, `typeTextsTogether`): each by its module's path, `/lib/forms/form.Form`, so the
 * message never reads `Form` against `Form`. Where the types sharing the name lie in more than one
 * package copy, which two copies of one package do (proposal 18, Identity), each also names its
 * package's name and version, which the program's packages give.
 */

import { type ModuleId, packageOfModule } from '../../../program/module-ids.ts';
import type { NominalEntity } from '../type/index.ts';

/** The name and version of the package holding a module, as a message tells copies apart. */
export type PackageLabels = (module: ModuleId) => string | undefined;

/** How a nominal type whose name another shares reads instead of its name alone. */
export interface SharedNameReading {
  readonly name: string;
  readonly label?: string;
}

/** How the nominal types of each name two of `byName` share read. */
export function qualifiedSharing(
  byName: ReadonlyMap<string, ReadonlySet<NominalEntity>>,
  labelOf: PackageLabels,
): ReadonlyMap<NominalEntity, SharedNameReading> {
  const reads = new Map<NominalEntity, SharedNameReading>();
  for (const [name, entities] of byName) {
    const sharing = [...entities];
    if (sharing.length > 1) {
      const copies = new Set(sharing.map(({ module }) => packageOfModule(module)));
      for (const entity of sharing) {
        const label = copies.size > 1 ? labelOf(entity.module) : undefined;
        reads.set(entity, {
          name: `${entity.module}.${name}`,
          ...(label === undefined ? {} : { label }),
        });
      }
    }
  }
  return reads;
}
