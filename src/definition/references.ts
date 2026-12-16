/**
 * A Definition's references into its own tables, functions, types, constants, modules and
 * dictionaries, and an instruction's into its code entry, registers and labels, found by walking
 * its schema, where each kind has a schema of its own (table-ids.ts, operands.ts), never by
 * knowing its shapes: an instruction or a table field that comes to refer
 * to an entry is walked as it is declared. An instance reference (tables/instance-reference.ts)
 * and a closure value (values/on-disk.ts) are found by their schemas, so renaming an instance
 * renames both.
 *
 * - **Compiled once per schema** and kept: a part whose schema holds no reference is passed on as it
 *   is, never visited. A recursive schema is taken to hold one.
 * - **Unchanged parts are shared:** an object or array is copied only where a reference inside it
 *   changes, and an absent optional field stays absent.
 * - **A union's value picks its branch** as Avro's does (formats/avro/branches.ts), so a union the
 *   codec can write is one this walks.
 * - **A reference may only name** what a function value runs, a closure value's and a start's
 *   target, by a schema of its own (`namedFunctionId`, `namedDictionaryId`): holding or reading it
 *   runs nothing, so what a run may call (analysis/reach/calls.ts) tells them apart; a renumbering
 *   renumbers them as any other unless it says how (`naming`).
 */

import type { z } from 'zod';
import { branchChooser, discriminatorOf, unionBranches } from './formats/avro/branches.ts';
import { label, register } from './operands.ts';
import {
  constantId,
  dictionaryId,
  functionId,
  moduleId,
  namedDictionaryId,
  namedFunctionId,
  typeId,
} from './table-ids.ts';
import {
  type InstanceReference,
  instanceReference,
  namedInstanceReference,
} from './tables/instance-reference.ts';
import { closure } from './values/on-disk.ts';
import type { ClosureOf } from './values/values.ts';

/** A zod schema of any kind, as the walk reads it. */
type ZodSchema = z.core.$ZodType;

/** A kind of table a Definition refers into. */
export type ReferenceKind = 'function' | 'type' | 'constant' | 'module' | 'dictionary';

/** A kind of reference an instruction makes into its own code entry: a register, or a label. */
export type CodeReferenceKind = 'register' | 'label';

/** What a closure value runs: its entry, and its instance's dictionary where the entry is shared. */
export type ClosureTarget = Pick<ClosureOf<unknown>, 'function' | 'dictionary'>;

/**
 * The new number of each kind of reference, by its old one; a kind left out keeps its numbers. An
 * instance is renamed by `instance`, once its own references are renumbered: a table's reference,
 * and what a closure value runs, which carries the entry beside the dictionary.
 */
export type Renumbering = {
  readonly [Kind in ReferenceKind | CodeReferenceKind]?: (id: number) => number;
} & {
  readonly instance?: {
    readonly reference: (reference: InstanceReference) => InstanceReference;
    readonly closure: (target: ClosureTarget) => ClosureTarget;
  };
  /** How references that only name what a function value runs are renumbered; as the rest if left out. */
  readonly naming?: Renumbering;
};

/** `value`, of `schema`, with each reference it holds renumbered by `renumbering`. */
export function renumbered<T>(schema: ZodSchema, value: T, renumbering: Renumbering): T {
  const walk = walkOf(schema);
  return walk === undefined ? value : (walk.visit(value, renumbering) as T);
}

/** A reference of kind `Kind`: into one of a Definition's tables, or into an instruction's entry. */
interface Reference<Kind> {
  readonly kind: Kind;
  readonly id: number;
  /** Whether it only names what a function value runs (the banner). */
  readonly naming: boolean;
}

/** Every kind of table a Definition refers into. */
export const tableKinds: readonly ReferenceKind[] = [
  'function',
  'type',
  'constant',
  'module',
  'dictionary',
];

/**
 * The references of `kinds` `value`, of `schema`, holds, in the order the walk meets them: those
 * into the Definition's tables unless told, or an instruction's into its code entry.
 */
export function referencesIn<Kind extends ReferenceKind | CodeReferenceKind = ReferenceKind>(
  schema: ZodSchema,
  value: unknown,
  kinds: readonly Kind[] = tableKinds as readonly Kind[],
): readonly Reference<Kind>[] {
  const references: Reference<Kind>[] = [];
  const noting = (naming: boolean): Renumbering =>
    Object.fromEntries(
      kinds.map((kind) => [
        kind,
        (id: number) => {
          references.push({ kind, id, naming });
          return id;
        },
      ]),
    );
  renumbered(schema, value, { ...noting(false), naming: noting(true) });
  return references;
}

/** How a part's value is walked, its references renumbered. */
interface Walk {
  visit: (value: unknown, renumbering: Renumbering) => unknown;
}

const referenceKinds = new Map<ZodSchema, ReferenceKind | CodeReferenceKind>([
  [functionId, 'function'],
  [namedFunctionId, 'function'],
  [namedDictionaryId, 'dictionary'],
  [typeId, 'type'],
  [constantId, 'constant'],
  [moduleId, 'module'],
  [dictionaryId, 'dictionary'],
  [register, 'register'],
  [label, 'label'],
]);

/** The references that only name what a function value runs (the banner). */
const namingSchemas = new Set<ZodSchema>([namedFunctionId, namedDictionaryId]);

/** Each schema's walk, undefined where it holds no reference; one being compiled stands for itself. */
const walks = new Map<ZodSchema, Walk | undefined>();

function walkOf(schema: ZodSchema): Walk | undefined {
  if (walks.has(schema)) {
    return walks.get(schema);
  }
  const walk: Walk = { visit: (value) => value };
  walks.set(schema, walk);
  const compiled = compile(schema);
  walks.set(schema, compiled);
  if (compiled !== undefined) {
    walk.visit = compiled.visit;
  }
  return compiled;
}

function compile(schema: ZodSchema): Walk | undefined {
  const kind = referenceKinds.get(schema);
  if (kind !== undefined) {
    const naming = namingSchemas.has(schema);
    return {
      visit: (value, renumbering) =>
        (naming ? (renumbering.naming ?? renumbering) : renumbering)[kind]?.(value as number) ??
        value,
    };
  }
  const { def } = (schema as z.core.$ZodTypes)._zod;
  if (schema === instanceReference || schema === namedInstanceReference) {
    return renamedWalk(unionWalk(schema), (value, { reference }) =>
      reference(value as InstanceReference),
    );
  }
  if (schema === closure) {
    return renamedWalk(objectWalk(closure.shape), closureNamed);
  }
  switch (def.type) {
    case 'object':
      return objectWalk(def.shape);
    case 'array':
      return arrayWalk(walkOf(def.element));
    case 'tuple':
      return tupleWalk(def.items.map(walkOf));
    case 'union':
      return unionWalk(schema);
    case 'optional':
      return optionalWalk(walkOf(def.innerType));
    case 'pipe':
      return walkOf(def.out);
    default:
      return undefined;
  }
}

function objectWalk(shape: Readonly<Record<string, ZodSchema>>): Walk | undefined {
  const fields = Object.entries(shape).flatMap(([name, type]) => {
    const walk = walkOf(type);
    return walk === undefined ? [] : [{ name, walk }];
  });
  if (fields.length === 0) {
    return undefined;
  }
  const visit = (value: unknown, renumbering: Renumbering) => {
    const object = value as Readonly<Record<string, unknown>>;
    let copy: Record<string, unknown> | undefined;
    for (const { name, walk } of fields) {
      const before = object[name];
      const after = before === undefined ? before : walk.visit(before, renumbering);
      if (after !== before) {
        copy ??= { ...object };
        copy[name] = after;
      }
    }
    return copy ?? object;
  };
  return { visit };
}

/** `walk`, then, where an instance is renamed, `named`'s renaming of what it gave. */
function renamedWalk(
  walk: Walk | undefined,
  named: (value: unknown, instance: NonNullable<Renumbering['instance']>) => unknown,
): Walk {
  return {
    visit: (value, renumbering) => {
      const walked = walk?.visit(value, renumbering) ?? value;
      return renumbering.instance === undefined ? walked : named(walked, renumbering.instance);
    },
  };
}

/** `value`, a closure, running what `closure` renames what it runs to. */
function closureNamed(value: unknown, { closure: named }: NonNullable<Renumbering['instance']>) {
  const before = value as ClosureOf<unknown>;
  const after = named({ function: before.function, dictionary: before.dictionary });
  if (after.function === before.function && after.dictionary === before.dictionary) {
    return before;
  }
  const { dictionary: _, ...rest } = before;
  return {
    ...rest,
    function: after.function,
    ...(after.dictionary === undefined ? {} : { dictionary: after.dictionary }),
  };
}

/** An optional's walk: what it holds walked as its own schema, so a reference keeps its identity. */
function optionalWalk(inner: Walk | undefined): Walk | undefined {
  return (
    inner && {
      visit: (value, renumbering) =>
        value === undefined ? value : inner.visit(value, renumbering),
    }
  );
}

function arrayWalk(element: Walk | undefined): Walk | undefined {
  if (element === undefined) {
    return undefined;
  }
  return { visit: (value, renumbering) => sameOr(value as unknown[], element, renumbering) };
}

function tupleWalk(items: readonly (Walk | undefined)[]): Walk | undefined {
  if (items.every((item) => item === undefined)) {
    return undefined;
  }
  return {
    visit: (value, renumbering) => {
      const tuple = value as readonly unknown[];
      const after = tuple.map((each, at) => items[at]?.visit(each, renumbering) ?? each);
      return after.every((each, at) => each === tuple[at]) ? tuple : after;
    },
  };
}

/** `values`, each walked by `walk`, or the same array where none changes. */
function sameOr(values: readonly unknown[], walk: Walk, renumbering: Renumbering): unknown {
  let copy: unknown[] | undefined;
  values.forEach((each, at) => {
    const after = walk.visit(each, renumbering);
    if (after !== each) {
      copy ??= [...values];
      copy[at] = after;
    }
  });
  return copy ?? values;
}

function unionWalk(schema: ZodSchema): Walk | undefined {
  const branches = unionBranches<Walk | undefined>(schema, walkOf, undefined);
  if (branches.every(({ derived }) => derived === undefined)) {
    return undefined;
  }
  const chosen = branchChooser(branches, discriminatorOf(schema));
  return {
    visit: (value, renumbering) =>
      branches[chosen(value)]?.derived?.visit(value, renumbering) ?? value,
  };
}
