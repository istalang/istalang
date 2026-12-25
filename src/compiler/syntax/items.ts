/**
 * Items (§5.1): where each may stand, and the annotations it carries (§5.5).
 *
 * An item stands at the top level of a module, in a block, or both (spec §5.1, §7.1, §17.2, §6.2,
 * §13.1). The parser rejects an item in the wrong place, and the binder relies on the same answer,
 * so it is one function of the item. A module holds declarations and a block holds statements.
 * Functions and `const` values are both, with two exceptions:
 * - an extern, static (`fn Duration.zero()`) or getter (`fn get full(…)`, §5.2) function declares
 *   something the whole program sees, so it stays at the top level
 * - a mutable variable lives in a function, so it stays in blocks.
 *
 * The same rule, read by the word an item starts with, says what a module's item may start with:
 * a declaration's word, or a statement's whose items a module holds too (`statementWordPlaces`).
 *
 * An annotation is a struct value after `@`. The parser keeps it as an expression of a restricted
 * shape (a name or a struct literal). Whether that names an annotation struct, and whether the
 * annotation means anything where it stands, is the checker's call.
 *
 * An item's annotations are one list in source order, all written before it, on lines above it or
 * on its own line (`@Suite{…}` over a function, `@JsonName{"user_id"} userId: Int`): the parser
 * takes none after an item (§5.5). The field is absent when there are none, which keeps every
 * unannotated item free of annotation noise.
 */

import type { ContextConstantDeclaration, Declaration } from './declarations/index.ts';
import type { Expression } from './expressions/index.ts';
import type { Statement, VariableDeclaration } from './statements/index.ts';
import {
  type DeclarationWord,
  declarationWords,
  type StatementWord,
  statementWords,
} from './tokens/words/grammar-words.ts';
import type { NodeOf } from './tree/node.ts';

export type Item = Declaration | Statement;

type Place = 'module' | 'block' | 'both';

/** Where the items each statement word starts may stand: a function and a `const` in both. */
const statementWordPlaces = {
  let: 'block',
  const: 'both',
  fn: 'both',
  live: 'both',
  ista: 'both',
  async: 'both',
  confined: 'both',
  return: 'block',
  break: 'block',
  continue: 'block',
  for: 'block',
  while: 'block',
  drop: 'block',
  transient: 'block',
} as const satisfies Record<StatementWord, Exclude<Place, 'module'>>;

/** What a module's item may start with (§5.1, §13.1). */
export const moduleItemWords: readonly (DeclarationWord | StatementWord)[] = [
  ...declarationWords,
  ...statementWords.filter((word) => statementWordPlaces[word] === 'both'),
];

export function allowedInModule(item: Item): item is Declaration {
  return placeOf(item) !== 'block';
}

export function allowedInBlock(item: Item): item is Statement {
  return placeOf(item) !== 'module';
}

function placeOf(item: Item): Place {
  switch (item.kind) {
    case 'ExportDeclaration':
    case 'ImportDeclaration':
    case 'StructDeclaration':
    case 'SharedStructDeclaration':
    case 'ExternStructDeclaration':
    case 'ExternConstantDeclaration':
    case 'ContextConstantDeclaration':
    case 'EnumDeclaration':
    case 'TraitDeclaration':
    case 'ShapeDeclaration':
    case 'TypeAliasDeclaration':
      return 'module';
    case 'FunctionDeclaration':
      return item.isExtern || item.isGetter || item.owner !== undefined ? 'module' : 'both';
    case 'VariableDeclaration':
      return item.isMutable ? 'block' : 'both';
    case 'ExpressionStatement':
    case 'Assignment':
    case 'Return':
    case 'Break':
    case 'Continue':
    case 'For':
    case 'FieldLoop':
    case 'While':
    case 'Drop':
      return 'block';
    default: {
      const unhandled: never = item;
      return unhandled;
    }
  }
}

export interface Annotation extends NodeOf<'Annotation'> {
  readonly value: Expression;
}

/** What every declaration, statement, field and enum variant may carry. */
export interface Annotatable {
  readonly annotations?: readonly Annotation[];
}

/**
 * A top-level constant with an initializer of its own, a `const` or a context's (§7.1): code a
 * program runs though nothing calls it, so the rules reading what code does read both alike.
 */
export type TopConstant = VariableDeclaration | ContextConstantDeclaration;
