/**
 * A kit schema as ista text (generate.ts writes modules with it; an extern's key is spelled with it,
 * externs.ts): where a component or a kit type is generated, its ista type, a default's ista value.
 * No Node built-in, so the page spells extern keys with it too.
 *
 * - A type is imported by its path in the package (`/pkg/…`); `qualified` spells it with that path,
 *   as the runtime keys an extern's parameters.
 * - A type parameter (ista-types.ts `TypeParam`) is written by its name, and a kit struct holding
 *   one, at any depth, is applied to it (`Option<V>`).
 */

import type { z } from 'zod';
import { TYPES } from '../../components.ts';
import { type IstaName, istaNames, type TypeParam } from '../ista-types.ts';

/** `TextField` as its folder and file stem, `text-field`. */
const folderOf = (name: string) =>
  name.replace(/(?<=.)(?<upper>[A-Z])/gu, '-$<upper>').toLowerCase();

/** A generated module's path below uikit/ and its import path, from its stem (no extension). */
const placed = (stem: string) => ({ path: `${stem}.ista`, module: `/pkg/${stem}` });

/** Where component `name`, of the catalog's `group`, is generated: `<group>/<folder>/<folder>`. */
export const componentPlace = (group: string, name: string) =>
  placed(`${group}/${folderOf(name)}/${folderOf(name)}`);

/** Where kit type `name`, listed under `folder`, is generated: `<folder>/<name's file>`. */
export const typePlace = (folder: string, name: string) => placed(`${folder}/${folderOf(name)}`);

/** The folder group the catalog places each kit type in, by its schema. */
const typeGroups = new Map<z.ZodType, string>(
  Object.entries(TYPES).flatMap(([group, types]) =>
    types.map((schema): [z.ZodType, string] => [schema, group]),
  ),
);

/** The type parameters `schemas` hold, at any depth, each once in the order met: what holds one is
 * generic in it. */
export function paramsOf(...schemas: readonly z.ZodType[]): readonly TypeParam[] {
  const found = new Map<string, TypeParam>();
  const visit = (each: z.ZodType) => {
    const named = istaNames.get(each);
    if (named?.kind === 'param') {
      found.set(named.name, named);
      return;
    }
    const d = def(each);
    switch (d.type) {
      case 'object':
        Object.values(d.shape as Record<string, z.ZodType>).forEach(visit);
        return;
      case 'union':
        (d.options as z.ZodType[]).forEach(visit);
        return;
      case 'array':
        visit(d.element as z.ZodType);
        return;
      case 'default':
      case 'nullable':
        visit(d.innerType as z.ZodType);
        return;
      default:
        return;
    }
  };
  schemas.forEach(visit);
  return [...found.values()];
}

/** `name` applied to `params`' names, bare where it takes none. */
const applied = (name: string, params: readonly TypeParam[]) =>
  params.length === 0 ? name : `${name}<${params.map((param) => param.name).join(', ')}>`;

/** Each of `params` declared, its bound and the type a caller leaves it to, recording the traits
 * its bound imports. */
export const declaredParams = (params: readonly TypeParam[], imports: Imports) =>
  params.map(({ name, bound, fallback }) => {
    for (const trait of bound) {
      if (trait.module !== undefined) {
        use(imports, trait.module, trait.name);
      }
    }
    return `${name}: ${bound.map((trait) => trait.name).join(' & ')} = ${fallback}`;
  });

/** The module declaring the ista type `named`, which `schema` registered. */
function moduleOf(schema: z.ZodType, named: Exclude<IstaName, { kind: 'param' }>): string {
  if (named.kind === 'foreign') {
    return named.module;
  }
  const group = typeGroups.get(schema);
  if (group === undefined) {
    throw new Error(`${named.name} is in no catalog's TYPES`);
  }
  return typePlace(group, named.name).module;
}

export const def = (schema: z.ZodType) =>
  schema._zod.def as z.core.$ZodTypeDef & Record<string, unknown>;

/** What a module imports, by module path. */
export type Imports = Map<string, Set<string>>;

export const use = (imports: Imports, module: string, name: string) =>
  imports.set(module, (imports.get(module) ?? new Set()).add(name));

/** `schema` as an ista type, recording what it imports: a default peeled, a nullable optional
 * (`String?`, as a bind of one is: a reactive prop or a struct field peels its own first). */
export function istaTypeOf(schema: z.ZodType, imports: Imports, qualified = false): string {
  const named = istaNames.get(schema);
  if (named?.kind === 'param') {
    return named.name;
  }
  if (named !== undefined) {
    const module = moduleOf(schema, named);
    use(imports, module, named.name);
    const name = qualified ? `${module}.${named.name}` : named.name;
    return applied(name, paramsOf(schema));
  }
  const d = def(schema);
  switch (d.type) {
    case 'string':
      return 'String';
    case 'bigint':
      return 'Int';
    case 'boolean':
      return 'Bool';
    case 'array':
      return `Array<${istaTypeOf(d.element as z.ZodType, imports, qualified)}>`;
    case 'default':
      return istaTypeOf(d.innerType as z.ZodType, imports, qualified);
    case 'nullable':
      return `${istaTypeOf(d.innerType as z.ZodType, imports, qualified)}?`;
    default:
      throw new Error(`a prop of type ${d.type} has no ista type: use int(), enumOf or istaType`);
  }
}

/** `value`, a prop's default as JSON gives it, as ista text of `schema`'s type. */
export function istaValueOf(schema: z.ZodType, value: unknown): string {
  if (value === null) {
    return 'none';
  }
  const named = istaNames.get(schema);
  if (named !== undefined && typeof value === 'object' && '_type' in value) {
    return `${named.name}.${String(value._type)}`;
  }
  if (named?.kind === 'struct' && typeof value === 'object') {
    const shape = def(schema).shape as Record<string, z.ZodType>;
    const fields = Object.entries(value as Record<string, unknown>).map(
      ([key, each]) => `${key}: ${istaValueOf(peeled(shape[key] as z.ZodType).inner, each)}`,
    );
    return `${named.name}{${fields.join(', ')}}`;
  }
  if (Array.isArray(value)) {
    const element = def(schema).element as z.ZodType;
    return `[${value.map((each) => istaValueOf(element, each)).join(', ')}]`;
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'bigint' || typeof value === 'boolean') {
    return String(value);
  }
  throw new Error(`a default of ${typeof value} has no ista text`);
}

/** A reactive prop's schema, its default and optional wrappers peeled. */
export function peeled(schema: z.ZodType): {
  readonly inner: z.ZodType;
  readonly optional: boolean;
  readonly fallback: unknown;
} {
  const d = def(schema);
  if (d.type === 'default') {
    return { ...peeled(d.innerType as z.ZodType), fallback: d.defaultValue };
  }
  if (d.type === 'nullable') {
    return { ...peeled(d.innerType as z.ZodType), optional: true, fallback: null };
  }
  return { inner: schema, optional: false, fallback: undefined };
}
