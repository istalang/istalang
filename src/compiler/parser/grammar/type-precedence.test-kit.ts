/**
 * Random type trees for the type precedence property: unions, meets, differences, literal types,
 * optionals, function types, type arguments, `keyof` and a field's type by key (`S[K]`), the text
 * writing each with only the parentheses the grammar needs, and the tree a parsed type denotes,
 * parentheses ignored.
 *
 * Loosest first, a function type's `->` takes a whole type, then `|`, `&`, `-` grouping to the
 * left, a bare `keyof`, and the postfix `?`, `[K]` and type arguments (§4.2). So the printer wraps
 * an operand where its operator binds looser than the one around it, a function type anywhere but
 * last in a union, where its return type would take what follows, and a union in a union and a
 * meet in a meet, as the tree keeps members and parts as written. `keyof (` starts the call-like
 * `keyof(…)`, so a bare `keyof` whose type starts with a parenthesis is written call-like, which
 * denotes the same keys.
 */

import fc from 'fast-check';
import type { OperatorForm, TypeNode } from '../../syntax/types/index.ts';

type TypeTree =
  | { readonly atom: string }
  | { readonly union: readonly TypeTree[] }
  | { readonly meet: readonly TypeTree[] }
  | { readonly difference: TypeTree; readonly minus: TypeTree }
  | { readonly optional: TypeTree }
  | { readonly returns: TypeTree }
  | { readonly argument: TypeTree }
  | { readonly keys: TypeTree }
  | { readonly indexed: TypeTree; readonly key: TypeTree };

const atoms = ['Int', 'A', 'm.B', '"draft"', '42', '-1', 'true', 'false'];

export const typeTree: fc.Arbitrary<TypeTree> = fc.letrec<{ tree: TypeTree }>((tie) => ({
  tree: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.constantFrom(...atoms).map((atom) => ({ atom })),
    fc.array(tie('tree'), { minLength: 2, maxLength: 3 }).map((union) => ({ union })),
    fc.array(tie('tree'), { minLength: 2, maxLength: 3 }).map((meet) => ({ meet })),
    fc.tuple(tie('tree'), tie('tree')).map(([difference, minus]) => ({ difference, minus })),
    tie('tree').map((optional) => ({ optional })),
    tie('tree').map((returns) => ({ returns })),
    tie('tree').map((argument) => ({ argument })),
    tie('tree').map((keys) => ({ keys })),
    fc.tuple(tie('tree'), tie('tree')).map(([indexed, key]) => ({ indexed, key })),
  ),
})).tree;

function grouped(text: string, needsGroup: boolean): string {
  return needsGroup ? `(${text})` : text;
}

/**
 * The text writing `tree` with only the parentheses its grammar needs, its keys in `keysForm`: bare,
 * which the grammar's levels decide, or call-like, as `ista fmt` writes them.
 */
export function printType(tree: TypeTree, keysForm: OperatorForm = 'bare'): string {
  const print = (inner: TypeTree) => printType(inner, keysForm);
  if ('atom' in tree) {
    return tree.atom;
  }
  if ('union' in tree) {
    const last = tree.union.length - 1;
    return tree.union
      .map((member, index) =>
        grouped(print(member), 'union' in member || ('returns' in member && index < last)),
      )
      .join(' | ');
  }
  if ('meet' in tree) {
    return tree.meet.map((part) => grouped(print(part), bindsLooserThan(part, 'meet'))).join(' & ');
  }
  if ('difference' in tree) {
    const of = grouped(print(tree.difference), bindsLooserThan(tree.difference, 'meet'));
    const minus = grouped(print(tree.minus), bindsLooserThan(tree.minus, 'difference'));
    return `${of} - ${minus}`;
  }
  if ('optional' in tree) {
    return `${grouped(print(tree.optional), bindsLooserThanPostfix(tree.optional))}?`;
  }
  if ('returns' in tree) {
    return `fn() -> ${print(tree.returns)}`;
  }
  if ('keys' in tree) {
    if (keysForm === 'call') {
      return `keyof(${print(tree.keys)})`;
    }
    const owner = grouped(print(tree.keys), bindsLooserThan(tree.keys, 'difference'));
    return owner.startsWith('(') ? `keyof(${owner})` : `keyof ${owner}`;
  }
  if ('indexed' in tree) {
    const owner = grouped(print(tree.indexed), bindsLooserThanPostfix(tree.indexed));
    return `${owner}[${print(tree.key)}]`;
  }
  return `Array<${print(tree.argument)}>`;
}

/** The levels a type's operator binds at, loosest first, as the banner orders them. */
const levels = ['returns', 'union', 'meet', 'difference', 'keys', 'postfix'] as const;

/** The level `tree`'s own operator binds at; an atom's or a named type's binds tightest. */
function levelOf(tree: TypeTree): (typeof levels)[number] {
  return levels.find((level) => level in tree) ?? 'postfix';
}

/** Whether `tree` binds no tighter than `level`, so it needs parentheses there. */
function bindsLooserThan(tree: TypeTree, level: (typeof levels)[number]): boolean {
  return levels.indexOf(levelOf(tree)) <= levels.indexOf(level);
}

/** Whether `tree` needs parentheses before a postfix `?` or `[K]`. */
function bindsLooserThanPostfix(tree: TypeTree): boolean {
  return bindsLooserThan(tree, 'keys');
}

/** The tree `node` denotes, parentheses ignored; other nodes show their kind. */
export function typeShapeOf(node: TypeNode): TypeTree | { readonly unexpected: string } {
  switch (node.kind) {
    case 'ParenthesizedType':
      return typeShapeOf(node.inner);
    case 'NamedType': {
      const [argument] = node.typeArguments;
      return argument === undefined
        ? { atom: node.path.map(({ text }) => text).join('.') }
        : { argument: typeShapeOf(argument) as TypeTree };
    }
    case 'LiteralType':
      return { atom: literalText(node.value) };
    case 'UnionType':
      return { union: node.members.map((member) => typeShapeOf(member) as TypeTree) };
    case 'MeetType':
      return { meet: node.parts.map((part) => typeShapeOf(part) as TypeTree) };
    case 'DifferenceType':
      return {
        difference: typeShapeOf(node.of) as TypeTree,
        minus: typeShapeOf(node.minus) as TypeTree,
      };
    case 'OptionalType':
      return { optional: typeShapeOf(node.inner) as TypeTree };
    case 'FunctionType':
      return node.returnType === undefined
        ? { unexpected: 'unit FunctionType' }
        : { returns: typeShapeOf(node.returnType) as TypeTree };
    case 'KeyofType':
      return { keys: typeShapeOf(node.owner) as TypeTree };
    case 'IndexedType':
      return {
        indexed: typeShapeOf(node.owner) as TypeTree,
        key: typeShapeOf(node.key) as TypeTree,
      };
    default:
      return { unexpected: node.kind };
  }
}

function literalText(value: Extract<TypeNode, { kind: 'LiteralType' }>['value']): string {
  switch (value.kind) {
    case 'StringLiteral':
      return JSON.stringify(value.value);
    case 'IntegerLiteral':
    case 'BooleanLiteral':
      return String(value.value);
    case 'Unary':
      return value.operand.kind === 'IntegerLiteral' ? `-${value.operand.value}` : 'unexpected';
    default:
      return value.kind;
  }
}
