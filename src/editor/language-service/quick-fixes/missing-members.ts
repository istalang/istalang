/**
 * "Declare missing members" (§8.2): where an `implements` clause is unmet, the fix asks the checker
 * what the type lacks, every requirement of the clause (`missingMembersOf`), never a diagnostic's
 * text, and declares all of it at once, so each diagnostic the clause raises offers the one fix.
 *
 * - Each function or getter is a stub after the type's declaration, `todo()` its body, written as
 *   hover writes a signature (signatures.ts), in the order the clause lists its traits.
 * - What the text names is what its printer reports naming, so the imports follow the text.
 * - Each field a shape names one type for goes after the struct's last field, on its line in a
 *   one-line body and on a line of its own in an indented one; in a body of associated types
 *   alone, before the first; a struct with no body gets braces.
 * - The types they name that the module doesn't see are imported (import-edits.ts); where one's
 *   name means something else in the module, the fix is refused, saying which.
 */

import type { NamedDeclaration } from '../../../compiler/checker/types/text/naming.ts';
import { typeTextAt } from '../../../compiler/checker/types/text/type-text.ts';
import { checkerOf } from '../../../compiler/compile.ts';
import {
  isNominalDeclaration,
  type NominalDeclaration,
} from '../../../compiler/syntax/declarations/associated-types.ts';
import type { SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { extentIn, nodesAt } from '../../../compiler/syntax/tree/traversal.ts';
import { type Edit, insertion } from '../../../foundation/text/edits.ts';
import {
  indentationAt,
  lineEndAt,
  lineStartAt,
  startsLine,
} from '../../../foundation/text/line-map.ts';
import { encloses, type Span } from '../../../foundation/text/span.ts';
import { getterSignatureFor, signatureFor } from '../signatures/signatures.ts';
import { importsFor } from './import-edits.ts';
import type { Fix, FixSite } from './quick-fix.ts';

/** Empty braces ending a text: a struct body with no members. */
const emptyBraces = /\{\s*\}$/u;

/** Declares what the `implements` clause the diagnostic stands in lacks (the banner). */
export const declareMissingMembers: Fix<readonly unknown[]> = (_, { span }, site) => {
  const { program, module, tree } = site;
  const declaration = claimingAt(tree, span);
  const checker = checkerOf(program);
  const missing =
    declaration === undefined ? undefined : checker.lookup.missingMembersOf(module, declaration);
  if (declaration === undefined || missing === undefined) {
    return [];
  }
  const named: NamedDeclaration[] = [];
  const naming = (each: NamedDeclaration) => {
    named.push(each);
  };
  const stubs: string[] = [];
  const fields: string[] = [];
  const { self, members } = missing;
  for (const member of members) {
    switch (member.kind) {
      case 'function': {
        const { declaration: required, substitution } = member;
        const { label } = signatureFor(checker, required, { self, substitution }, { naming });
        stubs.push(`${label}: todo()`);
        break;
      }
      case 'getter':
        stubs.push(`${getterSignatureFor(checker, self, member, { naming })}: todo()`);
        break;
      case 'field':
        fields.push(`${member.name}: ${typeTextAt('type', member.type, { naming })}`);
        break;
      default: {
        const unhandled: never = member;
        return unhandled;
      }
    }
  }
  if (members.length === 0) {
    return [];
  }
  const title = 'Declare missing members';
  const imports = importsFor(checker, module, named);
  const [clash] = imports.unnameable;
  if (clash !== undefined) {
    return [{ kind: 'refused', title, reason: `'${clash}' names something else in this module.` }];
  }
  // After a comment closing the declaration's last line, which stays its own.
  const end = lineEndAt(tree.source.text, extentIn(tree, declaration).end);
  const edits: Edit[] = [
    ...(fields.length === 0 ? [] : fieldEdits(site, declaration, fields)),
    ...(stubs.length === 0 ? [] : [insertion(end, `\n\n${stubs.join('\n')}`)]),
    ...imports.edits,
  ];
  return [{ kind: 'edits', title, edits }];
};

/** The type declaration whose `implements` clause holds `span`. */
function claimingAt(tree: SyntaxTree, span: Span): NominalDeclaration | undefined {
  return nodesAt(tree, span.start).find(
    (node): node is NominalDeclaration =>
      isNominalDeclaration(node) &&
      node.implements !== undefined &&
      encloses(spanIn(tree, node.implements.span), span),
  );
}

/** The edit adding `fields` to `declaration`'s struct body (the banner). */
function fieldEdits(
  { tree }: FixSite,
  declaration: NominalDeclaration,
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
  const [associated] = declaration.associatedTypes;
  if (associated !== undefined) {
    // A body of associated types alone: the fields go before them, as fields are listed first.
    const { start } = spanIn(tree, associated.span);
    const before = text.slice(lineStartAt(text, start), start);
    return [
      startsLine(text, start)
        ? insertion(start, fields.map((field) => `${field}\n${before}`).join(''))
        : insertion(start, fields.map((field) => `${field}, `).join('')),
    ];
  }
  const { end } = extentIn(tree, declaration);
  const listed = fields.join(', ');
  return emptyBraces.test(text.slice(0, end))
    ? [insertion(end - 1, ` ${listed} `)]
    : [insertion(end, ` { ${listed} }`)];
}
