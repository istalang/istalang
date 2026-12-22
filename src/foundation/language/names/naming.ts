/**
 * The naming conventions (§4.2, §5.2): PascalCase for types, camelCase for values, functions and
 * fields, with the exact operator spellings also available to functions. A leading `_` for privacy
 * (§13.1) is outside the usual case convention, and a lone `_` is the wildcard. Every
 * scope sees the built-in types, so their names are taken, and `__caller` is the parser's (§6.1).
 *
 * Case also decides what a bare name in a pattern does (§11.3): a camelCase name binds a new
 * variable, a PascalCase one refers to a variant or a type; and whether an expression's `<…>` may
 * hold type arguments (§8.1), whose names are types'. All these questions read the same first
 * letter, so they share this module.
 */

import { primitiveNames } from '../primitives.ts';
import { operatorFunctions } from '../well-known/implicit-calls.ts';
import { callerParameter, contextParameter, selfType } from '../well-known/index.ts';

export type Convention = 'type' | 'value' | 'function';

/** The names of the functions operators call, which no other convention allows. */
export const operatorNames: ReadonlySet<string> = new Set(Object.values(operatorFunctions));

const pascalCase = /^[A-Z][A-Za-z0-9]*$/u;
const valueCase = /^[a-z][A-Za-z0-9]*$/u;
const camelCase = (name: string) => valueCase.test(withoutPrivacy(name));

const conventions: Readonly<Record<Convention, (name: string) => boolean>> = {
  type: (name) => pascalCase.test(withoutPrivacy(name)),
  value: camelCase,
  function: (name) => operatorNames.has(name) || camelCase(name),
};

/** Whether `name` follows `convention`, its privacy aside; the unnamed `_` follows every one. */
export function followsConvention(name: string, convention: Convention): boolean {
  return isUnnamed(name) || conventions[convention](name);
}

const builtInTypeNames: ReadonlySet<string> = new Set([...primitiveNames, selfType]);

/**
 * Whether `name` is a built-in type's, which no declaration takes (§2.2): a primitive's or `Self`.
 */
export function isBuiltInTypeName(name: string): boolean {
  return builtInTypeNames.has(name);
}

/**
 * Whether `name` is reserved for what the parser adds, which no declaration takes: `__caller`
 * (§6.1).
 */
export function isReservedName(name: string): boolean {
  return name === callerParameter || name === contextParameter;
}

/** Whether `name` is the wildcard. */
export function isUnnamed(name: string): boolean {
  return name === '_';
}

/** Whether `name` is cased as a type's: its first letter, past any privacy, is a capital. */
export function casedAsType(name: string): boolean {
  return pascalCase.test(withoutPrivacy(name).charAt(0));
}

/**
 * Whether a bare name in a pattern binds a new variable rather than naming a variant: every name
 * binds but one cased as a type's.
 */
export function bindsInPattern(name: string): boolean {
  return !casedAsType(name);
}

/** Whether a top-level name is private to its module, which never exports it (§13.1). */
export function isPrivate(name: string): boolean {
  return name.startsWith('_');
}

function withoutPrivacy(name: string): string {
  return isPrivate(name) ? name.slice(1) : name;
}
