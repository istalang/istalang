/**
 * The annotation model (§5.5): an annotation as checked, where an annotated item stands, and what
 * later phases may ask of annotations. Checking them is rules/annotations/'s; the checker's
 * surface (check.ts) and lowering depend on this model without depending on how they are checked.
 */

import {
  type WellKnownDeclaration,
  wellKnown,
} from '../../../../../foundation/language/well-known/index.ts';
import type { TypeEntity } from '../../../../binder/entities/types.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { GenericDeclaration } from '../../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type {
  ConstantDeclaration,
  ContextConstantDeclaration,
  ExternConstantDeclaration,
} from '../../../../syntax/declarations/index.ts';
import type { Annotatable, Annotation } from '../../../../syntax/items.ts';
import type { Statement } from '../../../../syntax/statements/index.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import { bodyChildrenOf } from '../../../../syntax/tree/traversal.ts';
import type { FieldMember, NominalType } from '../../../types/type/index.ts';
import type { CheckedBody } from '../../body/checked-body.ts';
import type { ConstantForm } from '../constants/constant-form.ts';

/** Where an annotated item stands, which decides which annotations mean anything on it (§5.5). */
export type AnnotationPlace =
  /**
   * A field: of a struct, a variant or a trait, whose declared type its annotations' check reads.
   */
  | { readonly kind: 'field' }
  | { readonly kind: 'function'; readonly isExtern: boolean }
  /** A top-level constant, a context constant, or an extern constant. */
  | { readonly kind: 'constant'; readonly isExtern: boolean }
  /** A struct declaration, shared or not, or an extern struct. */
  | { readonly kind: 'struct'; readonly isExtern: boolean }
  | { readonly kind: 'enum' }
  | { readonly kind: 'trait' }
  | { readonly kind: 'shape' }
  | { readonly kind: 'alias' }
  | { readonly kind: 'statement'; readonly waits: boolean }
  /** Anything else, named as a diagnostic says it: `an enum variant`, `a struct declaration`. */
  | { readonly kind: 'other'; readonly description: string };

/** An annotation as checked: its struct type and its value, computed at compile time. */
export interface CheckedAnnotation {
  readonly node: Annotation;
  readonly type: NominalType;
  readonly form: ConstantForm;
}

/** Whether what `entity` declares may annotate (§5.5): a struct, not a shared or an extern one. */
export function canAnnotate(entity: TypeEntity): boolean {
  return entity.declaration.kind === 'StructDeclaration';
}

/** Where a declaration taking type parameters stands: each kind is a place of its own. */
export function declarationPlace(
  declaration: GenericDeclaration,
): Exclude<AnnotationPlace, { readonly kind: 'field' | 'statement' | 'other' }> {
  switch (declaration.kind) {
    case 'FunctionDeclaration':
      return functionPlace(declaration);
    case 'StructDeclaration':
    case 'SharedStructDeclaration':
      return { kind: 'struct', isExtern: false };
    case 'ExternStructDeclaration':
      return { kind: 'struct', isExtern: true };
    case 'EnumDeclaration':
      return { kind: 'enum' };
    case 'TraitDeclaration':
      return { kind: 'trait' };
    case 'ShapeDeclaration':
      return { kind: 'shape' };
    case 'TypeAliasDeclaration':
      return { kind: 'alias' };
    default: {
      const unhandled: never = declaration;
      return unhandled;
    }
  }
}

/** Where a function stands, extern or not, at the top level, in a trait or in a body. */
export function functionPlace(
  declaration: FunctionDeclaration,
): Extract<AnnotationPlace, { kind: 'function' }> {
  return { kind: 'function', isExtern: declaration.isExtern };
}

/** A constant of any kind, as its annotations' place reads it. */
type AnnotatedConstant =
  | ConstantDeclaration
  | ContextConstantDeclaration
  | ExternConstantDeclaration;

/** Where a constant stands: a top-level or context one, or an extern one, which a host gives. */
export function constantPlace(
  declaration: AnnotatedConstant,
): Extract<AnnotationPlace, { kind: 'constant' }> {
  return { kind: 'constant', isExtern: declaration.kind === 'ExternConstantDeclaration' };
}

/**
 * Where a statement of a body stands: a local function's annotations mean what a function's do,
 * and any other statement's whether it waits, at an `await` or `select` of its own rather than in
 * a function it nests.
 */
export function statementPlace(statement: Statement): AnnotationPlace {
  return statement.kind === 'FunctionDeclaration'
    ? functionPlace(statement)
    : { kind: 'statement', waits: waits(statement) };
}

function waits(node: SyntaxNode): boolean {
  return (
    node.kind === 'Await' ||
    (node.kind === 'Select' && node.awaits) ||
    bodyChildrenOf(node).some(waits)
  );
}

/** What later phases ask of annotations: an item's, a field's, a type's, and a statement's waypoint. */
export interface AnnotationQueries {
  /** The annotations on `item` of `module`, standing at `place`, checked once. */
  readonly of: (
    module: ModuleId,
    item: Annotatable & NodeOf<string>,
    place: AnnotationPlace,
  ) => readonly CheckedAnnotation[];
  /** The annotations on a struct's or variant's field, checked where it is declared. */
  readonly ofField: (field: FieldMember) => readonly CheckedAnnotation[];
  /**
   * The annotations on the declaration of `type`, a struct, an enum or an extern type, checked
   * where it is declared: as written, its type parameters unsubstituted, whatever instance asks.
   */
  readonly ofDeclarationOf: (type: NominalType) => readonly CheckedAnnotation[];
  /** The name a statement's `@Waypoint` gives where it waits (§18); undefined without one. */
  readonly waypointOf: (module: ModuleId, statement: Statement) => string | undefined;
  /** The title a function's `@Suite` gives its suite (§18); undefined without one. */
  readonly suiteTitleOf: (module: ModuleId, declaration: FunctionDeclaration) => string | undefined;
  /** The checking of `annotation`'s value, on its own in `module`, wherever it stands. */
  readonly bodyOf: (module: ModuleId, annotation: Annotation) => CheckedBody;
}

/** The annotations the toolchain itself reads, by the name its rules key them by. */
export const known = {
  jsonName: wellKnown.jsonName,
  jsonSkip: wellKnown.jsonSkip,
  jsonBigInt: wellKnown.jsonBigInt,
  waypoint: wellKnown.waypoint,
  suite: wellKnown.suite,
  warn: wellKnown.warn,
  blocksRelease: wellKnown.blocksRelease,
  onEmpty: wellKnown.onEmpty,
  onUnmet: wellKnown.onUnmet,
  mustUse: wellKnown.mustUse,
  aliasFor: wellKnown.aliasFor,
  holds: wellKnown.holds,
  keeps: wellKnown.keeps,
  unboundedSize: wellKnown.unboundedSize,
  takes: wellKnown.takes,
  sends: wellKnown.sends,
  typeName: wellKnown.typeName,
} as const satisfies Record<string, WellKnownDeclaration>;

export type Known = keyof typeof known;
