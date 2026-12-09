/**
 * A Definition's references into its own tables, functions, types, constants, modules and
 * dictionaries, and an instruction's into its code entry, registers and labels, found by walking
 * its schema, where each kind has a schema of its own (table-ids.ts, operands.ts), never by
 * knowing its shapes: an instruction or a table field that comes to refer
 * to an entry is walked as it is declared. An instance reference is an object holding
 * `instanceReference`'s fields (tables/instance-reference.ts), so it is found the same way.
 *
 * - **Compiled once per schema** and kept: a part whose schema holds no reference is passed on as it
 *   is, never visited. A recursive schema is taken to hold one.
 * - **Unchanged parts are shared:** an object or array is copied only where a reference inside it
 *   changes, and an absent optional field stays absent.
 * - **A union's value picks its branch** as Avro's does (formats/avro/branches.ts), so a union the
 *   codec can write is one this walks.
 */

import type { z } from 'zod';
import { branchChooser, discriminatorOf, unionBranches } from './formats/avro/branches.ts';
import { label, register } from './operands.ts';
import { constantId, dictionaryId, functionId, moduleId, typeId } from './table-ids.ts';
import { type InstanceReference, instanceReference } from './tables/instance-reference.ts';

/** A zod schema of any kind, as the walk reads it. */
type ZodSchema = z.core.$ZodType;

/** A kind of table a Definition refers into. */
export type ReferenceKind = 'function' | 'type' | 'constant' | 'module' | 'dictionary';

/** A kind of reference an instruction makes into its own code entry: a register, or a label. */
type CodeReferenceKind = 'register' | 'label';

/**
 * The new number of each kind of reference, by its old one; a kind left out keeps its numbers. An
 * instance reference is renamed by `instance`, once its own references are renumbered.
 */
export type Renumbering = {
  readonly [Kind in ReferenceKind | CodeReferenceKind]?: (id: number) => number;
} & {
  readonly instance?: (reference: InstanceReference) => InstanceReference;
};

/** A reference into one of a Definition's tables. */
export interface TableReference {
  readonly kind: ReferenceKind;
  readonly id: number;
}

/** `value`, of `schema`, with each reference it holds renumbered by `renumbering`. */
export function renumbered<T>(schema: ZodSchema, value: T, renumbering: Renumbering): T {
  const walk = walkOf(schema);
  return walk === undefined ? value : (walk.visit(value, renumbering) as T);
}

/** The references `value`, of `schema`, holds, in the order the walk meets them. */
export function referencesIn(schema: ZodSchema, value: unknown): readonly TableReference[] {
  const references: TableReference[] = [];
  const noting = (kind: ReferenceKind) => (id: number) => {
    references.push({ kind, id });
    return id;
  };
  renumbered(schema, value, {
    function: noting('function'),
    type: noting('type'),
    constant: noting('constant'),
    module: noting('module'),
    dictionary: noting('dictionary'),
  });
  return references;
}

/** How a part's value is walked, its references renumbered. */
interface Walk {
  visit: (value: unknown, renumbering: Renumbering) => unknown;
}

const referenceKinds = new Map<ZodSchema, ReferenceKind | CodeReferenceKind>([
  [functionId, 'function'],
  [typeId, 'type'],
  [constantId, 'constant'],
  [moduleId, 'module'],
  [dictionaryId, 'dictionary'],
  [register, 'register'],
  [label, 'label'],
]);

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
    return { visit: (value, renumbering) => renumbering[kind]?.(value as number) ?? value };
  }
  const { def } = (schema as z.core.$ZodTypes)._zod;
  switch (def.type) {
    case 'object':
      return objectWalk(def.shape);
    case 'array':
      return arrayWalk(walkOf(def.element));
    case 'tuple':
      return tupleWalk(def.items.map(walkOf));
    case 'union':
    case 'optional':
      return unionWalk(schema);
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
  return shape.dictionary === instanceReference.shape.dictionary
    ? { visit: (value, renumbering) => instanceNamed(visit(value, renumbering), renumbering) }
    : { visit };
}

/** `object`, holding an instance reference's fields, naming the instance `renumbering` renames it. */
function instanceNamed(object: unknown, { instance }: Renumbering): unknown {
  if (instance === undefined) {
    return object;
  }
  const { function: entry, dictionary, ...rest } = object as InstanceReference;
  const named = instance(
    dictionary === undefined ? { function: entry } : { function: entry, dictionary },
  );
  return named.function === entry && named.dictionary === dictionary
    ? object
    : { ...rest, ...named };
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
