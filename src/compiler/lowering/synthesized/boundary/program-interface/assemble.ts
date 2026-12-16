/**
 * A program's interface assembled (definition/formats/interface.ts) from what lowering described of
 * it (description.ts) and what only the finished build has: the optimized Definition, whose
 * identity names the module and whose calls each start's are, the packages the program mounts, and
 * the text the leaves' program's run wrote (constant-leaves.ts), read exactly, so an `Int` beyond a
 * double's range keeps every digit.
 *
 * - An extern is listed when the optimized Definition holds it (`held`, which describing read off
 *   the same Definition), which is when some start reaches it; a start's calls are the host externs
 *   a run of it may call, at any depth (definition/analysis/reach/calls.ts).
 * - A hole is filled by its leaf, which the run wrote in the order the leaves were given.
 * - An object's keys need no sorting here: the format's codec writes every object canonically.
 */

import { calledHostExterns } from '../../../../../definition/analysis/reach/calls.ts';
import { decodeJson } from '../../../../../definition/formats/codec.ts';
import type {
  InterfaceAnnotation,
  JsonValue,
  ProgramInterface,
} from '../../../../../definition/formats/interface.ts';
import type { Definition } from '../../../../../definition/tables/index.ts';
import { keyedTablesOf } from '../../../../../definition/tables/run-tables.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { PackageIdentity } from '../../../../program/program.ts';
import type { ConstantLeaf, ExportedJson } from './constant-export.ts';
import type { DescribedAnnotation, DescribedInterface, DescribedProblem } from './description.ts';

/** A program's interface, or the problems that keep the build from writing one. */
export type InterfaceOutcome =
  | { readonly kind: 'written'; readonly value: ProgramInterface }
  | { readonly kind: 'problems'; readonly problems: readonly DescribedProblem[] };

/** What the build gives of itself to assemble an interface. */
interface BuiltProgram {
  /** The optimized Definition, the module described. */
  readonly definition: Definition;
  /** The keys of the host externs it holds, which `described` lists. */
  readonly held: ReadonlySet<string>;
  readonly packages: ReadonlyMap<string, PackageIdentity>;
  /** The leaves the leaves' program wrote, in order. */
  readonly leaves: readonly ConstantLeaf[];
  /** The text of that program's outcome, the leaves' JSON as an array; none without leaves. */
  readonly written: string | undefined;
}

/** The interface `described` and `built` make. */
export function assembledInterface(
  described: DescribedInterface,
  { definition, held, packages, leaves, written }: BuiltProgram,
): InterfaceOutcome {
  if (described.problems.length > 0) {
    return { kind: 'problems', problems: described.problems };
  }
  const values = written === undefined ? [] : (decodeJson(written) as readonly JsonValue[]);
  const byLeaf = new Map(leaves.map((leaf, index) => [leaf, values[index]]));
  const fill = (json: ExportedJson) => filled(json, byLeaf);
  const annotated = (annotations: readonly DescribedAnnotation[]): InterfaceAnnotation[] =>
    annotations.map(({ type, json }) => ({ type, value: fill(json) }));
  return {
    kind: 'written',
    value: {
      program: keyedTablesOf({ definition }).hash,
      packages: Object.fromEntries(packages),
      types: described.types,
      starts: described.starts.map((start) => ({
        ...start,
        calls: calledHostExterns(definition, start.key, held),
      })),
      externs: described.externs.map((extern) => ({
        ...extern,
        annotations: annotated(extern.annotations),
      })),
      constants: Object.fromEntries(
        described.constants.map(({ key, json, annotations, locations }) => [
          key,
          { value: fill(json), annotations: annotated(annotations), locations },
        ]),
      ),
    },
  };
}

/** The keys of the host's externs `definition` holds. */
export function heldHostExterns(definition: Definition): ReadonlySet<string> {
  return new Set(
    definition.functions.flatMap((entry) =>
      entry.kind === 'extern' && entry.host !== undefined ? [entry.key] : [],
    ),
  );
}

/** `json` with each leaf's hole filled by what its codec wrote. */
function filled(
  json: ExportedJson,
  leaves: ReadonlyMap<ConstantLeaf, JsonValue | undefined>,
): JsonValue {
  switch (json.kind) {
    case 'leaf':
      return leaves.get(json.leaf) ?? unreachable("The leaves' program wrote every leaf.");
    case 'key':
      return json.key;
    case 'text':
      return json.text;
    case 'null':
      return null;
    case 'array':
      return json.items.map((item) => filled(item, leaves));
    case 'object':
      return Object.fromEntries(json.entries.map(([key, value]) => [key, filled(value, leaves)]));
    default: {
      const unhandled: never = json;
      return unhandled;
    }
  }
}
