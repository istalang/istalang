/**
 * "Declare missing members" (§8.2): where an `implements` clause is unmet, the fix asks the checker
 * what the type lacks, every requirement of the clause (`missingMembersOf`), never a diagnostic's
 * text, and declares all of it at once, so each diagnostic the clause raises offers the one fix.
 *
 * - Each function or getter is a stub after the type's declaration, `todo()` its body, written as
 *   hover writes a signature (signatures.ts), in the order the clause lists its traits.
 * - Each field a shape names one type for goes after the struct's last field, on its line in a
 *   one-line body and on a line of its own in an indented one; a struct with none gets braces.
 * - The types they name that the module doesn't see are imported (import-edits.ts).
 */

import type { TypeEntity } from '../../../compiler/binder/entities/types.ts';
import { boundTypeEntity } from '../../../compiler/binder/entities/types.ts';
import { type Checker, checkProgram } from '../../../compiler/checker/check.ts';
import type { MissingMember } from '../../../compiler/checker/surface/denotation.ts';
import { anyTypesIn } from '../../../compiler/checker/types/parts/type-parts.ts';
import { typeText } from '../../../compiler/checker/types/text/type-text.ts';
import {
  isNominalEntity,
  type NominalType,
  ownInstanceOf,
  type Type,
} from '../../../compiler/checker/types/type/index.ts';
import { nominalsIn } from '../../../compiler/checker/types/type/type-children.ts';
import {
  type AssociatingDeclaration,
  isAssociatingDeclaration,
} from '../../../compiler/syntax/declarations/associated-types.ts';
import type { SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { extentIn, nodesAt } from '../../../compiler/syntax/tree/traversal.ts';
import { type Edit, insertion } from '../../../foundation/text/edits.ts';
import { indentationAt, lineEndAt } from '../../../foundation/text/line-map.ts';
import { encloses, type Span } from '../../../foundation/text/span.ts';
import { getterSignatureFor, signatureOf, typesDeclared } from '../signatures/signatures.ts';
import { importEditsFor } from './import-edits.ts';
import type { Fix, FixSite } from './quick-fix.ts';

/** Empty braces ending a text: a struct body with no members. */
const emptyBraces = /\{\s*\}$/u;

/** Declares what the `implements` clause the diagnostic stands in lacks (the banner). */
export const declareMissingMembers: Fix<readonly unknown[]> = (_, { span }, site) => {
  const { program, module, tree } = site;
  const declaration = claimingAt(tree, span);
  const checker = checkProgram(program);
  const entity =
    declaration === undefined ? undefined : checker.bindings.entityOf(module, declaration.name);
  if (declaration === undefined || entity?.kind !== 'type' || !isNominalEntity(entity)) {
    return [];
  }
  const missing = checker.lookup.missingMembersOf(module, declaration);
  if (missing.length === 0) {
    return [];
  }
  const self = ownInstanceOf(entity);
  const written = missing.map((member) => memberWritten(checker, self, member));
  const stubs = written.flatMap(({ stub }) => (stub === undefined ? [] : [stub]));
  const fields = written.flatMap(({ field }) => (field === undefined ? [] : [field]));
  const { end } = extentIn(tree, declaration);
  const edits: Edit[] = [
    ...(fields.length === 0 ? [] : fieldEdits(site, declaration, fields)),
    ...(stubs.length === 0 ? [] : [insertion(end, `\n\n${stubs.join('\n')}`)]),
    ...importEditsFor(
      checker,
      module,
      written.flatMap(({ types }) => types.flatMap(typesNamedIn)),
    ),
  ];
  return [{ kind: 'edits', title: 'Declare missing members', edits }];
};

/** The type declaration whose `implements` clause holds `span`. */
function claimingAt(tree: SyntaxTree, span: Span): AssociatingDeclaration | undefined {
  return nodesAt(tree, span.start).find(
    (node): node is AssociatingDeclaration =>
      isAssociatingDeclaration(node) &&
      node.implements !== undefined &&
      encloses(spanIn(tree, node.implements.span), span),
  );
}

/** How `member` is written for `self`'s type: a stub, or a field, and the types it names. */
function memberWritten(
  checker: Checker,
  self: NominalType,
  member: MissingMember,
): { readonly stub?: string; readonly field?: string; readonly types: readonly Type[] } {
  switch (member.kind) {
    case 'function': {
      const { declaration, substitution } = member;
      const { parameters, result } = typesDeclared(checker, declaration, substitution);
      return {
        stub: `${signatureOf(checker, declaration, { self, substitution }).label}: todo()`,
        types: [...parameters.map(({ type }) => type), result],
      };
    }
    case 'getter':
      return {
        stub: `${getterSignatureFor(checker, self, member)}: todo()`,
        types: [member.result],
      };
    case 'field':
      return { field: `${member.name}: ${typeText(member.type)}`, types: [member.type] };
    default: {
      const unhandled: never = member;
      return unhandled;
    }
  }
}

/** The declared types `type` names, its traits' included: those an import may have to bring. */
function typesNamedIn(type: Type): readonly TypeEntity[] {
  const traits = anyTypesIn(type).flatMap(({ traitBounds }) =>
    traitBounds.flatMap(({ trait }) =>
      trait.kind === 'TraitDeclaration' ? [boundTypeEntity(trait)] : [],
    ),
  );
  return [...nominalsIn(type).map(({ entity }) => entity), ...traits];
}

/**
 * The edit adding `fields` to `declaration`'s struct body (the banner); none for a body holding
 * associated types but no field, where no place is the fields' own.
 */
function fieldEdits(
  { tree }: FixSite,
  declaration: AssociatingDeclaration,
  fields: readonly string[],
): readonly Edit[] {
  const { text } = tree.source;
  const last = declaration.kind === 'EnumDeclaration' ? undefined : declaration.fields.at(-1);
  if (last !== undefined) {
    const { end } = spanIn(tree, last.span);
    const lineEnd = lineEndAt(text, end);
    const rest = text.slice(end, lineEnd).trim();
    if (rest === '' || rest.startsWith('#')) {
      const indent = ' '.repeat(indentationAt(text, spanIn(tree, last.span).start));
      return [insertion(lineEnd, fields.map((field) => `\n${indent}${field}`).join(''))];
    }
    return [insertion(end, fields.map((field) => `, ${field}`).join(''))];
  }
  if (declaration.associatedTypes.length > 0) {
    return [];
  }
  const { end } = extentIn(tree, declaration);
  const listed = fields.join(', ');
  return emptyBraces.test(text.slice(0, end))
    ? [insertion(end - 1, ` ${listed} `)]
    : [insertion(end, ` { ${listed} }`)];
}
