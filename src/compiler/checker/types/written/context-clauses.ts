/**
 * A shape named as a function's context, `using Ctx` (§6.1, proposal 24): the struct of its entries,
 * one field per entry, whose type is the type the entry names. A context is a value the function
 * reads, a struct a call builds by name, so an entry asking more than a type (a trait, a nested
 * shape, `[_]`) names no field's type, and is reported. The struct is spelled through the shape, so
 * reports name the context as the clause does.
 *
 * Braces and a type parameter need nothing of their own: a `using` clause is a type site, so braces
 * there are the struct type they write, and a type parameter the type it is (resolve-type.ts).
 */

import type { ShapeDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import type { NamedType, TypeNode } from '../../../syntax/types/index.ts';
import type { UsingClause } from '../../../syntax/types/signatures.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { substitute } from '../parts/substitution.ts';
import { substitutionFor } from '../parts/substitution-building.ts';
import { typeText } from '../text/type-text.ts';
import { aliasedAs, type ShapeUse } from '../type/alias-uses.ts';
import type { Condition } from '../type/conditions/conditions.ts';
import { anonymousStructType } from '../type/fields/anonymous-structs.ts';
import type { FieldMember, Type } from '../type/index.ts';
import { errorType } from '../type/primitives.ts';
import { typeArgumentsFor } from './type-arguments.ts';
import { reportWritten, type Written } from './written.ts';

/**
 * The context `clause` writes, its shape resolved by `resolve`: a struct type, or a type parameter
 * an instantiation gives one; the error type, reported, for any other type.
 */
export function clauseContext(
  where: Written,
  clause: UsingClause,
  resolve: (node: TypeNode) => Type,
): Type {
  const type = resolve(clause.shape);
  if (type.kind === 'anonymous' || type.kind === 'parameter' || type.kind === 'error') {
    return type;
  }
  reportWritten(where, checkerDiagnostics.contextNotStruct(clause.shape.span, typeText(type)));
  return errorType;
}

/** The struct `node`, a `using` clause naming `declaration`, stands for (the banner). */
export function shapeContext(
  where: Written & { readonly resolve: (node: TypeNode) => Type },
  node: NamedType,
  declaration: ShapeDeclaration,
): Type {
  const { checker } = where;
  const shape = checker.declaredShapeOf(declaration);
  const typeArguments = typeArgumentsFor(where, {
    at: node.span,
    declaration,
    types: node.typeArguments.map(where.resolve),
    nodes: node.typeArguments,
  });
  if (typeArguments === undefined) {
    return errorType;
  }
  const substitution = substitutionFor(declaration.typeParameters, typeArguments);
  if (shape.others !== undefined) {
    reportWritten(where, checkerDiagnostics.contextEntryNotType(node.span, '[_]'));
  }
  const fields = shape.entries.map((entry): FieldMember => {
    const type = entryType(entry.condition);
    if (type === undefined) {
      reportWritten(where, checkerDiagnostics.contextEntryNotType(node.span, entry.field));
    }
    const placed =
      type === undefined ? errorType : substitute(type, substitution, checker.typeRules);
    return { name: entry.field, type: placed };
  });
  const shapeUse: ShapeUse = { kind: 'shape', declaration, arguments: typeArguments };
  return aliasedAs(anonymousStructType(declaration.fields, fields), shapeUse);
}

/** The type an entry's `condition` names, `g: Graph` or `g: exactly Graph`; undefined for more. */
function entryType({ alternatives }: Condition): Type | undefined {
  const [only, ...others] = alternatives;
  if (only === undefined || others.length > 0 || 'rest' in only) {
    return undefined;
  }
  const asksMore =
    only.traits.length > 0 ||
    only.shape !== undefined ||
    only.variables.length > 0 ||
    only.memberOf !== undefined;
  return asksMore ? undefined : (only.exactly ?? only.within);
}
