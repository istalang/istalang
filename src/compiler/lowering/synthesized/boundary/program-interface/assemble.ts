/**
 * A program's interface assembled (definition/formats/interface.ts) from what lowering described of
 * it (description.ts) and what only the finished build has: the optimized Definition, whose
 * identity names the module, the packages the program mounts, and
 * the text of each leaf its side program's run wrote (constant-leaves.ts), read exactly, so an
 * `Int` beyond a double's range keeps every digit.
 *
 * - An extern is listed when the optimized Definition holds it (`held`, which describing read off
 *   the same Definition), which is when some start reaches it: any start may call any of them, so
 *   the interface lists them once, never per start.
 * - A hole is filled by its leaf, which the run wrote in the order the leaves were given.
 * - An object's keys need no sorting here: the format's codec writes every object canonically.
 */

import { decodeJson } from '../../../../../definition/formats/codec.ts';
import type { JsonValue, ProgramInterface } from '../../../../../definition/formats/interface.ts';
import { keyedTablesOf } from '../../../../../definition/run/program-identity.ts';
import type { Definition } from '../../../../../definition/tables/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { PackageIdentity } from '../../../../program/program.ts';
import type { ConstantLeaf, ExportedJson } from './constant-export.ts';
import { mappedDeclaration } from './declaration-annotations.ts';
import type { DescribedValue } from './described-annotations.ts';
import type { DescribedInterface } from './description.ts';
import type { DescribedProblem } from './locations.ts';

/** A program's interface, or the problems that keep the build from writing one. */
export type InterfaceOutcome =
  | { readonly kind: 'written'; readonly value: ProgramInterface }
  | { readonly kind: 'problems'; readonly problems: readonly DescribedProblem[] };

/** What the build gives of itself to assemble an interface. */
interface BuiltProgram {
  /** The optimized Definition, the module described. */
  readonly definition: Definition;
  readonly packages: ReadonlyMap<string, PackageIdentity>;
  /** The leaves the side program wrote, in order. */
  readonly leaves: readonly ConstantLeaf[];
  /** Each leaf's JSON text, as that program's run wrote it, in order; none without leaves. */
  readonly written: readonly string[] | undefined;
}

/** The interface `described` and `built` make. */
export function assembledInterface(
  described: DescribedInterface,
  { definition, packages, leaves, written }: BuiltProgram,
): InterfaceOutcome {
  if (described.problems.length > 0) {
    return { kind: 'problems', problems: described.problems };
  }
  const values = (written ?? []).map((text) => decodeJson(text) as JsonValue);
  const byLeaf = new Map(leaves.map((leaf, index) => [leaf, values[index]]));
  const fill = (json: ExportedJson) => filled(json, byLeaf);
  const filledValue = ({ type, schema, json }: DescribedValue) => ({
    type,
    schema,
    value: fill(json),
  });
  return {
    kind: 'written',
    value: {
      program: keyedTablesOf({ definition }).hash,
      packages: Object.fromEntries(packages),
      types: described.types,
      starts: [...described.starts],
      externs: described.externs.map((extern) => ({
        ...extern,
        annotations: extern.annotations.map(filledValue),
      })),
      constants: Object.fromEntries(
        described.constants.map(({ key, value, annotations, locations, held }) => [
          key,
          { ...filledValue(value), annotations: annotations.map(filledValue), locations, held },
        ]),
      ),
      annotations: Object.fromEntries(
        Object.entries(described.annotations).map(([name, declaration]) => [
          name,
          mappedDeclaration(declaration, filledValue),
        ]),
      ),
    },
  };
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
