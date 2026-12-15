/**
 * A program's interface assembled (definition/formats/interface.ts) from what lowering described of
 * it (description.ts) and what only the finished build has: the optimized Definition, whose
 * identity names the module and whose reach each start's is, the packages the program mounts, and
 * the JSON the leaves' program wrote for each leaf (constant-leaves.ts).
 *
 * - An extern is listed when the Definition holds it, which is when some start reaches it; a
 *   start's reach is the host externs its entries reach, at any depth (definition/analysis/reached.ts).
 * - Every object's keys are sorted, as every codec writes them (§17.4).
 */

import { reachedFromStarts } from '../../../../../definition/analysis/reached.ts';
import type {
  InterfaceAnnotation,
  JsonSchema,
  ProgramInterface,
} from '../../../../../definition/formats/interface.ts';
import type { Definition } from '../../../../../definition/tables/index.ts';
import { keyedTablesOf } from '../../../../../definition/tables/run-tables.ts';
import { compareOrdered } from '../../../../../foundation/language/values/order.ts';
import type { PackageIdentity } from '../../../../program/program.ts';
import type { ExportedJson } from './constant-export.ts';
import type { DescribedAnnotation, DescribedInterface, DescribedProblem } from './description.ts';

/** A program's interface, or the problems that keep the build from writing one. */
export type InterfaceOutcome =
  | { readonly kind: 'written'; readonly value: ProgramInterface }
  | { readonly kind: 'problems'; readonly problems: readonly DescribedProblem[] };

/** What the build gives of itself to assemble an interface. */
export interface BuiltProgram {
  readonly definition: Definition;
  readonly packages: ReadonlyMap<string, PackageIdentity>;
  /** The JSON the leaves' program wrote for each leaf, by its hole's number. */
  readonly leaves: readonly JsonSchema[];
}

/** The interface `described` and `built` make. */
export function assembledInterface(
  described: DescribedInterface,
  { definition, packages, leaves }: BuiltProgram,
): InterfaceOutcome {
  if (described.problems.length > 0) {
    return { kind: 'problems', problems: described.problems };
  }
  const fill = (json: ExportedJson) => filled(json, leaves);
  const annotated = (annotations: readonly DescribedAnnotation[]): InterfaceAnnotation[] =>
    annotations.map(({ type, json }) => ({ type, value: fill(json) }));
  const held = hostExternKeys(definition);
  return {
    kind: 'written',
    value: {
      program: keyedTablesOf({ definition }).hash,
      packages: Object.fromEntries(packages),
      types: described.types,
      starts: described.starts.map((start) => ({
        ...start,
        reaches: reachedExterns(definition, start.key),
      })),
      externs: described.externs
        .filter(({ key }) => held.has(key))
        .map((extern) => ({ ...extern, annotations: annotated(extern.annotations) })),
      constants: Object.fromEntries(
        described.constants.map(({ key, json, annotations, locations }) => [
          key,
          { value: fill(json), annotations: annotated(annotations), locations },
        ]),
      ),
    },
  };
}

/** `json` with each leaf's hole filled by what its codec wrote, every object's keys sorted. */
function filled(json: ExportedJson, leaves: readonly JsonSchema[]): JsonSchema {
  switch (json.kind) {
    case 'leaf':
      return leaves[json.leaf] ?? null;
    case 'key':
      return json.key;
    case 'text':
      return json.text;
    case 'null':
      return null;
    case 'array':
      return json.items.map((item) => filled(item, leaves));
    case 'object':
      return Object.fromEntries(
        [...json.entries]
          .sort(([a], [b]) => compareOrdered(a, b))
          .map(([key, value]) => [key, filled(value, leaves)]),
      );
    default: {
      const unhandled: never = json;
      return unhandled;
    }
  }
}

/** The keys of the host externs `definition` holds. */
function hostExternKeys(definition: Definition): ReadonlySet<string> {
  return new Set(
    definition.functions.flatMap((entry) =>
      entry.kind === 'extern' && entry.host !== undefined ? [entry.key] : [],
    ),
  );
}

/** The keys of the host externs the start keyed `key` reaches, sorted. */
function reachedExterns(definition: Definition, key: string): string[] {
  const { functions } = reachedFromStarts(definition, [key]);
  return [...functions]
    .flatMap((index) => {
      const entry = definition.functions[index];
      return entry?.kind === 'extern' && entry.host !== undefined ? [entry.key] : [];
    })
    .sort(compareOrdered);
}
