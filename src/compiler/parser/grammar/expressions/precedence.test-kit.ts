/**
 * Random operator trees and two printers for them, for the precedence property.
 *
 * Both printers read their levels from syntax/expressions/operators/index.ts, the table the parser
 * uses:
 * - The full printer parenthesizes every operator.
 * - The minimal printer parenthesizes only where the grammar requires it: levels, the operands an
 *   operator refuses without parentheses, `**`'s right-associativity and its refusal of a prefix
 *   before it (§10.3), comparisons in a row chaining so a comparison under another is wrapped, and
 *   `name < name > (…)` reading as a generic call (§8.1) so its comparison is wrapped, and `x as T
 *   < y` reading `<` as `T`'s type arguments, so an upcast before `<` is wrapped.
 * A short form, `g f(…)` (§6.5), is an operator at the prefix level whose operand is a call, or
 * another short form, read from the right; the operator tree stands in the call's argument, which
 * holds no call and no `await`, since a short form refuses them. `anonymousStructOf` turns a parsed
 * expression back into a tree, ignoring parentheses, so the printed text can be compared with the
 * tree it came from.
 */

import fc from 'fast-check';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { isChainingOperator } from '../../../syntax/expressions/operators/comparisons.ts';
import {
  type BinaryOperator,
  type BinaryOperatorEntry,
  binaryOperators,
  type UnaryOperator,
  unaryOperators,
} from '../../../syntax/expressions/operators/index.ts';
import {
  bindingPower,
  operatorLevels,
  type PrecedenceLevel,
  tighterLevel,
} from '../../../syntax/expressions/operators/precedence.ts';
import type { Block } from '../../../syntax/statements/index.ts';

type Prefix = UnaryOperator | '*' | 'await';

const prefixes: readonly Prefix[] = [
  ...(Object.keys(unaryOperators) as UnaryOperator[]),
  '*',
  'await',
];

export type OperatorTree =
  | { readonly atom: string }
  | { readonly binary: BinaryOperator; readonly left: OperatorTree; readonly right: OperatorTree }
  | { readonly prefix: Prefix; readonly operand: OperatorTree }
  | { readonly range: boolean; readonly start: OperatorTree; readonly end: OperatorTree }
  | { readonly isSubject: OperatorTree }
  | { readonly upcastOf: OperatorTree }
  | { readonly shortForm: OperatorTree };

const binaryOperatorList = Object.keys(binaryOperators) as BinaryOperator[];

export const operatorTree: fc.Arbitrary<OperatorTree> = fc.letrec<{ tree: OperatorTree }>(
  (tie) => ({
    tree: fc.oneof(
      { depthSize: 'small', withCrossShrink: true },
      fc.constantFrom('a', 'b', 'c', 'd', '1', '2').map((atom) => ({ atom })),
      fc.record({
        binary: fc.constantFrom(...binaryOperatorList),
        left: tie('tree'),
        right: tie('tree'),
      }),
      fc.record({
        prefix: fc.constantFrom(...prefixes),
        operand: tie('tree'),
      }),
      fc.record({ range: fc.boolean(), start: tie('tree'), end: tie('tree') }),
      fc.record({ isSubject: tie('tree') }),
      fc.record({ upcastOf: tie('tree') }),
      fc.record({ shortForm: tie('tree') }).filter(({ shortForm }) => computesNothing(shortForm)),
    ),
  }),
).tree;

/** Whether `shortForm`, a short form's operand, writes no call or `await` in the call's argument. */
function computesNothing(shortForm: OperatorTree): boolean {
  if ('shortForm' in shortForm) {
    return computesNothing(shortForm.shortForm);
  }
  return !writesCall(shortForm);
}

/** Whether `tree` writes a call or an `await`: a short form or the prefix `await`. */
function writesCall(tree: OperatorTree): boolean {
  if ('atom' in tree) {
    return false;
  }
  if ('binary' in tree) {
    return writesCall(tree.left) || writesCall(tree.right);
  }
  if ('prefix' in tree) {
    return tree.prefix === 'await' || writesCall(tree.operand);
  }
  if ('range' in tree) {
    return writesCall(tree.start) || writesCall(tree.end);
  }
  if ('upcastOf' in tree) {
    return writesCall(tree.upcastOf);
  }
  return 'shortForm' in tree || writesCall(tree.isSubject);
}

function levelOf(tree: OperatorTree): PrecedenceLevel {
  if ('binary' in tree) {
    return binaryOperators[tree.binary].level;
  }
  if ('prefix' in tree) {
    return prefixLevel(tree.prefix);
  }
  if ('range' in tree) {
    return operatorLevels.range;
  }
  if ('shortForm' in tree) {
    return operatorLevels.shortForm;
  }
  if ('upcastOf' in tree) {
    return operatorLevels.upcast;
  }
  return 'isSubject' in tree ? operatorLevels.is : 'postfix';
}

function prefixLevel(prefix: Prefix): PrecedenceLevel {
  switch (prefix) {
    case '*':
      return operatorLevels.dereference;
    case 'await':
      return operatorLevels.await;
    default:
      return unaryOperators[prefix].level;
  }
}

const wordOperator = /^\w/u;

function prefixText(prefix: Prefix): string {
  return wordOperator.test(prefix) ? `${prefix} ` : prefix;
}

function rangeText(isInclusive: boolean): string {
  return isInclusive ? ' ..= ' : ' .. ';
}

/** Prints with every operator in parentheses. */
export function printFull(tree: OperatorTree): string {
  if ('atom' in tree) {
    return tree.atom;
  }
  if ('binary' in tree) {
    return `(${printFull(tree.left)} ${tree.binary} ${printFull(tree.right)})`;
  }
  if ('prefix' in tree) {
    return `(${prefixText(tree.prefix)}${printFull(tree.operand)})`;
  }
  if ('range' in tree) {
    return `(${printFull(tree.start)}${rangeText(tree.range)}${printFull(tree.end)})`;
  }
  if ('shortForm' in tree) {
    return `(${shortFormText(tree.shortForm, printFull)})`;
  }
  if ('upcastOf' in tree) {
    return `(${printFull(tree.upcastOf)} as T)`;
  }
  return `(${printFull(tree.isSubject)} is P)`;
}

/**
 * `g` given the call `shortForm` stands for: another short form as it is, without the
 * parentheses that would make it `g`'s argument, or `f` called with the tree.
 */
function shortFormText(shortForm: OperatorTree, print: (tree: OperatorTree) => string): string {
  if ('shortForm' in shortForm) {
    return `g ${shortFormText(shortForm.shortForm, print)}`;
  }
  return `g f(${print(shortForm)})`;
}

/**
 * Prints `child`, in parentheses when it binds looser than `minLevel`, the level its position
 * parses at, or when a grammar rule demands them (`mustGroup`).
 */
function operand(child: OperatorTree, minLevel: PrecedenceLevel, mustGroup = false): string {
  const text = printMinimal(child);
  const looser = bindingPower(levelOf(child)) < bindingPower(minLevel);
  return looser || mustGroup ? `(${text})` : text;
}

const genericLookalike = /[A-Za-z_]\w* < [A-Za-z_]\w*$/u;

function printBinary(tree: Extract<OperatorTree, { binary: BinaryOperator }>): string {
  const entry: BinaryOperatorEntry = binaryOperators[tree.binary];
  const refused = (child: OperatorTree) =>
    'binary' in child && (entry.refusesUnparenthesized ?? []).some((kind) => kind === child.binary);
  // A comparison right after another would extend it into a chain, so the tree's own needs
  // grouping.
  const chains = (child: OperatorTree) =>
    'binary' in child && isChainingOperator(tree.binary) && isChainingOperator(child.binary);
  const isRightAssociative = tree.binary === '**';
  const leftLevel = isRightAssociative ? tighterLevel(entry.level) : entry.level;
  // `**` groups to the right and accepts a prefix on its right (`2 ** -1`, §10.3).
  const rightLevel = isRightAssociative ? 'prefix' : tighterLevel(entry.level);
  const opensTypeArguments = 'upcastOf' in tree.left && tree.binary === '<';
  let left = operand(
    tree.left,
    leftLevel,
    refused(tree.left) || chains(tree.left) || opensTypeArguments,
  );
  const right = operand(tree.right, rightLevel, refused(tree.right));
  if (tree.binary === '>' && right.startsWith('(') && genericLookalike.test(left)) {
    left = `(${left})`;
  }
  return `${left} ${tree.binary} ${right}`;
}

/**
 * Whether `child`, the operand of a prefix at `level`, is `**`, which refuses a prefix before it
 * (§10.3).
 */
function refusesPrefix(child: OperatorTree, level: PrecedenceLevel): boolean {
  return 'binary' in child && child.binary === '**' && level === 'prefix';
}

/** Prints with only the parentheses the grammar requires. */
export function printMinimal(tree: OperatorTree): string {
  if ('atom' in tree) {
    return tree.atom;
  }
  if ('binary' in tree) {
    return printBinary(tree);
  }
  if ('prefix' in tree) {
    const level = levelOf(tree);
    return (
      prefixText(tree.prefix) + operand(tree.operand, level, refusesPrefix(tree.operand, level))
    );
  }
  if ('range' in tree) {
    const start = operand(tree.start, operatorLevels.range);
    return start + rangeText(tree.range) + operand(tree.end, tighterLevel(operatorLevels.range));
  }
  if ('shortForm' in tree) {
    return shortFormText(tree.shortForm, printMinimal);
  }
  if ('upcastOf' in tree) {
    return `${operand(tree.upcastOf, operatorLevels.upcast)} as T`;
  }
  return `${operand(tree.isSubject, operatorLevels.is)} is P`;
}

/** The operator tree an expression denotes, parentheses ignored; other nodes show their kind. */
export function shapeOf(expression: Expression): OperatorTree | { readonly unexpected: string } {
  switch (expression.kind) {
    case 'Parenthesized':
      return shapeOf(expression.expression);
    case 'Identifier':
      return { atom: expression.text };
    case 'IntegerLiteral':
      return { atom: String(expression.value) };
    case 'Binary':
      return {
        binary: expression.operator,
        left: shapeOf(expression.left) as OperatorTree,
        right: shapeOf(expression.right) as OperatorTree,
      };
    case 'Unary':
      return { prefix: expression.operator, operand: shapeOf(expression.operand) as OperatorTree };
    case 'Dereference':
      return { prefix: '*', operand: shapeOf(expression.operand) as OperatorTree };
    case 'Await':
      return { prefix: 'await', operand: shapeOf(expression.operand) as OperatorTree };
    case 'Range':
      return expression.start === undefined || expression.end === undefined
        ? { unexpected: 'open Range' }
        : {
            range: expression.isInclusive,
            start: shapeOf(expression.start) as OperatorTree,
            end: shapeOf(expression.end) as OperatorTree,
          };
    case 'Is':
    case 'IsNot':
      return { isSubject: shapeOf(expression.subject) as OperatorTree };
    case 'Upcast':
      return { upcastOf: shapeOf(expression.expression) as OperatorTree };
    case 'Call':
      return expression.trailing?.form === 'short'
        ? { shortForm: shortFormShape(expression.trailing.body) as OperatorTree }
        : { unexpected: 'Call' };
    default:
      return { unexpected: expression.kind };
  }
}

/** What a short form's block stands for: another short form's shape, or `f`'s argument's. */
function shortFormShape(body: Block): OperatorTree | { readonly unexpected: string } {
  const [statement] = body.statements;
  const call = statement?.kind === 'ExpressionStatement' ? statement.expression : undefined;
  if (call?.kind !== 'Call') {
    return { unexpected: statement?.kind ?? 'Block' };
  }
  if (call.trailing?.form === 'short') {
    return shapeOf(call);
  }
  const [argument] = call.arguments;
  return argument === undefined || argument.kind === 'Spread' || argument.kind === 'NamedArgument'
    ? { unexpected: call.kind }
    : shapeOf(argument);
}
