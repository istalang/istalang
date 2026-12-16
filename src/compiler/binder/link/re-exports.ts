/**
 * Publish an original binding once per (module, public name, spelling). Re-forwarding a binding
 * preserves its identity, and an explicit alias starts a new spelling. The finite worklist thus
 * settles diamonds and cycles alike. Keep conflicting contributors: dropping their name would
 * hide the conflict from a module that forwards them around a cycle.
 */
import { isPrivate } from '../../../foundation/language/names/naming.ts';
import { compareOrdered } from '../../../foundation/language/values/order.ts';
import { addToGroup } from '../../../foundation/structures/collections/groups.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { Program } from '../../program/program.ts';
import { boundName, type ImportItem } from '../../syntax/declarations/module-directives.ts';
import type { Bindings, NameBinding, Publication } from '../bindings.ts';
import { type FunctionsEntity, functionsEntity } from '../entities/functions.ts';
import type { Entity } from '../entities/index.ts';
import type { ModuleBindings } from '../module/module-bindings.ts';

interface Edge {
  readonly target: ModuleId;
  readonly item: ImportItem;
  readonly order: number;
  readonly forward: (binding: NameBinding) => NameBinding;
}
interface Arrival {
  readonly module: ModuleId;
  readonly name: string;
  readonly binding: NameBinding;
  readonly via?: Edge;
  readonly distance: number;
}

interface Reached {
  readonly bindings: Set<NameBinding>;
  readonly routes: Map<Entity, Pick<Arrival, 'distance' | 'via'>>;
}

type Names = Map<string, Reached>;

export function linkExports(
  program: Program,
  locals: ReadonlyMap<ModuleId, ModuleBindings>,
): Pick<Bindings, 'exportsOf' | 'publicationsOf'> {
  const edges = exportEdges(program);
  const reached = new Map<ModuleId, Names>();
  const queue: Arrival[] = [...locals].flatMap(([module, local]) =>
    [...local.exports].map(([name, entity]) => ({
      module,
      name,
      distance: 0,
      binding: { entity, spelling: 'declaration' as const },
    })),
  );
  for (const arrival of queue) {
    const { module, name, binding, distance } = arrival;
    const names = memo(reached, module, () => new Map<string, Reached>());
    const group = memo(
      names,
      name,
      (): Reached => ({ bindings: new Set<NameBinding>(), routes: new Map() }),
    );
    recordRoute(group, arrival);
    if (!group.bindings.has(binding)) {
      group.bindings.add(binding);
      for (const edge of edges.get(module) ?? []) {
        const exported = reexportedAs(edge.item, name);
        if (exported !== undefined) {
          queue.push({
            module: edge.target,
            name: exported,
            binding: edge.forward(binding),
            via: edge,
            distance: distance + 1,
          });
        }
      }
    }
  }
  const published = new Map([...reached].map(([module, names]) => [module, publications(names)]));
  return {
    exportsOf: (module) => published.get(module)?.entities ?? empty,
    publicationsOf: (module) => published.get(module)?.names ?? empty,
  };
}

const empty: ReadonlyMap<string, never> = new Map<string, never>();

/** A shorter path identifies the contributor independently of an edge cycling back to it.
 * Equal shortest routes choose the earlier directive. */
function recordRoute(group: Reached, arrival: Arrival): void {
  const earlier = group.routes.get(arrival.binding.entity);
  if (
    earlier === undefined ||
    arrival.distance < earlier.distance ||
    (arrival.distance === earlier.distance &&
      arrival.via !== undefined &&
      earlier.via !== undefined &&
      arrival.via.order < earlier.via.order)
  ) {
    group.routes.set(arrival.binding.entity, arrival);
  }
}

function introductionSites(routes: Reached['routes']) {
  const grouped = new Map<ImportItem | undefined, Entity[]>();
  // A direct declaration is already in scope when the module composes its public interface.
  for (const [entity, { via }] of [...routes].toSorted(
    ([, a], [, b]) => (a.via?.order ?? -1) - (b.via?.order ?? -1),
  )) {
    addToGroup(grouped, via?.item, entity);
  }
  return grouped;
}

function publications(reached: Names) {
  const names = new Map<string, Publication>();
  const entities = new Map<string, Entity>();
  for (const [name, { routes, bindings }] of reached) {
    const contributors = [...bindings];
    const entity = mergeOrigins([...new Set(contributors.map((b) => b.entity))]);
    names.set(name, { entity, bindings: contributors, routes: introductionSites(routes) });
    if (entity !== undefined) {
      entities.set(name, entity);
    }
  }
  return { names, entities };
}

/** Every source set here is a module's own declaration, ordered by its original public name. */
function mergeOrigins(origins: readonly Entity[]): Entity | undefined {
  if (origins.length === 1) {
    return origins[0];
  }
  if (
    !origins.every(
      (entity): entity is FunctionsEntity & { origin: NonNullable<FunctionsEntity['origin']> } =>
        entity.kind === 'functions' && entity.origin !== undefined,
    )
  ) {
    return undefined;
  }
  const ordered = origins.toSorted(
    (a, b) =>
      compareOrdered(a.origin.module, b.origin.module) ||
      compareOrdered(a.origin.name, b.origin.name),
  );
  return functionsEntity(
    undefined,
    ordered.flatMap((set) => set.overloads),
  );
}

function exportEdges(program: Program): ReadonlyMap<ModuleId, Edge[]> {
  const edges = new Map<ModuleId, Edge[]>();
  for (const [target, mod] of program.modules) {
    let order = 0;
    for (const [directive, source] of mod.directiveTargets) {
      if (directive.kind === 'ExportDeclaration') {
        for (const item of directive.items) {
          if (item.kind !== 'Invalid') {
            order += 1;
            addToGroup(edges, source, {
              target,
              item,
              order,
              forward: forwarder(target, item),
            });
          }
        }
      }
    }
  }
  return edges;
}

function forwarder(module: ModuleId, item: ImportItem): (binding: NameBinding) => NameBinding {
  if (item.kind !== 'ImportedName' || item.alias === undefined) {
    return (binding) => binding;
  }
  const spelling = { module, name: item.alias };
  const bindings = new Map<Entity, NameBinding>();
  return ({ entity }) => memo(bindings, entity, () => ({ entity, spelling }));
}

/** The public spelling a re-export gives a name offered by its source module. */
function reexportedAs(item: ImportItem, name: string): string | undefined {
  if (item.kind === 'ImportedAll') {
    return name;
  }
  if (item.kind !== 'ImportedName' || item.name.text !== name) {
    return undefined;
  }
  const exported = boundName(item).text;
  return isPrivate(exported) ? undefined : exported;
}
