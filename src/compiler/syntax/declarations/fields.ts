/**
 * Declared field nodes: a field, its default, and a rest field.
 */

import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Parameter } from '../expressions/closures/parameters.ts';
import type { Expression } from '../expressions/index.ts';
import type { Annotatable } from '../items.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { FieldEntry } from '../types/conditions.ts';
import type { TypeNode } from '../types/index.ts';
import type { FieldDeclaration } from '../types/structs.ts';
import type { FunctionDeclaration } from './functions.ts';

/**
 * A field of a struct's or a variant's declaration: `name: Type`, `name: Type = default`, or
 * `name = default`, whose type its default gives (§5.2). Only these fields have defaults, so they
 * are a kind of their own beside a type's or a trait's `FieldDeclaration`.
 */
export interface DeclaredField extends NodeOf<'DeclaredField'>, Annotatable {
  /**
   * `...children: Array<Node>`: a variant's rest, collecting a call's further arguments (§5.3).
   */
  readonly isRest: boolean;
  readonly name: Identifier;
  /** Undefined only beside a default, which gives the type. */
  readonly type: TypeNode | undefined;
  readonly defaultValue: Expression | undefined;
}

/** A declared field: of a struct's or a variant's declaration, or a trait's. */
export type Field = DeclaredField | FieldDeclaration;

/**
 * What declares a field: a declared field, a struct type's named entry, or a trait's getter
 * requirement (proposal 22, Rule 1), which declares the read `.name`.
 */
export type DeclaringField = Field | FieldEntry | FunctionDeclaration;

/**
 * The name `node` declares: a struct type's entry's is its field, whatever its condition (a type,
 * or a nested condition inside a condition).
 */
export function declaredFieldName(node: DeclaringField): Identifier {
  if (node.kind !== 'FieldEntry') {
    return node.name;
  }
  return node.field.kind === 'Identifier'
    ? node.field
    : unreachable("A field's entry names its field.");
}

/** Whether `field` has a default: only a struct's or a variant's field may (§5.2). */
export function hasDefault(field: DeclaringField | Invalid): boolean {
  return field.kind === 'DeclaredField' && field.defaultValue !== undefined;
}

/**
 * Whether `value` is the default of `holder`, a parameter or a struct's or variant's field (§5.2,
 * §6.1): code the callee, or what builds the value, computes before its body.
 */
export function isDefaultOf(holder: NodeOf<string> | undefined, value: unknown): boolean {
  return (
    (holder?.kind === 'Parameter' || holder?.kind === 'DeclaredField') &&
    value !== undefined &&
    value === (holder as Parameter | DeclaredField).defaultValue
  );
}

/** Whether `field` is a variant's rest, `...children: Array<Node>` (§5.3). */
export function isRestField(field: DeclaringField | Invalid): boolean {
  return field.kind === 'DeclaredField' && field.isRest;
}

/** The fields among `fields` the parser made whole, in declaration order. */
export function validFields<Written extends Field>(
  fields: readonly (Written | Invalid)[],
): readonly Written[] {
  return fields.filter((field): field is Written => field.kind !== 'Invalid');
}
