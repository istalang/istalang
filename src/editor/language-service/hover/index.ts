/**
 * What an editor shows for the spot under a pointer: for a name, what it denotes there, each
 * declaration as code with its type, and what documents what it names (the comments right above it,
 * then its docstring, reading/documentation.ts); for any other expression or written type, its
 * type; and for both, the declared types the code names, to link to (type-links.ts). A type written
 * through a spelling, an alias, an associated type or a struct's keys, shows what it names beside
 * it (`writtenAndNamedText`). A type parameter or an associated type shows, on a line of its own,
 * the condition it is known by as its binder writes it, `T.Data: Encodable` (`typedCode`); a type
 * computed from one, `T & Int` or `S[K]`, shows none, since no source binds it.
 *
 * A name is answered through the identifier query (checker denotation.ts), as going to its
 * definition is, so the two never disagree; a String literal naming a field as its key (§5.2),
 * through the key query, as the field it names, after its literal type where it is written as one.
 * A shorthand, `Pair{first}`, names a field and a variable, and shows both. A function shows its
 * signature, which spells its type with its parameters' names, and so does a variant with fields,
 * its constructor's (§5.3), before its enum; a struct, an enum or a trait shows its declaration,
 * then how the type reads where it is named, unless the declaration's header reads so
 * (hover-code.ts lays both out). A call pattern's argument written by position shows the field it
 * gives, as checking recorded it and as a named one's name does, before what its own text shows;
 * inside a pattern taking a value apart, itself included, only that pattern's parts show what they
 * give.
 */

import { declarationOrigins } from '../../../compiler/binder/function-names.ts';
import type { Checker } from '../../../compiler/checker/check.ts';
import type { Denotation } from '../../../compiler/checker/surface/denotation.ts';
import { writtenAndNamedText } from '../../../compiler/checker/types/text/type-text.ts';
import type { Type } from '../../../compiler/checker/types/type/index.ts';
import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import type { Program } from '../../../compiler/program/program.ts';
import { fieldsFunctionOf } from '../../../compiler/syntax/declarations/field-defaults.ts';
import type { Expression } from '../../../compiler/syntax/expressions/index.ts';
import type { StringLiteral } from '../../../compiler/syntax/expressions/literals/literals.ts';
import type {
  PatternArgument,
  VariantCallPattern,
} from '../../../compiler/syntax/patterns/structs.ts';
import type { SyntaxNode, SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import type { Identifier } from '../../../compiler/syntax/tree/node.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { nodesAt, parentOf } from '../../../compiler/syntax/tree/traversal.ts';
import type { LiteralType, TypeNode } from '../../../compiler/syntax/types/index.ts';
import type { Span } from '../../../foundation/text/span.ts';
import { type CheckedModule, checkedModule } from '../reading/checked-module.ts';
import { documentationOf } from '../reading/documentation.ts';
import { identifierAt } from '../reading/identifier-at.ts';
import { importedModule } from '../reading/namespaces.ts';
import { signatureCode, typeDeclarationCode } from './hover-code.ts';
import { type TypeLink, typeLinks } from './type-links.ts';

interface Hover {
  /** The name or expression hovered over. */
  readonly span: Span;
  /** Each declaration the name denotes, or the expression's type, as code. */
  readonly code: readonly string[];
  /** The declared types the code names, each once, where each is declared (type-links.ts). */
  readonly links: readonly TypeLink[];
  readonly doc: string | undefined;
}

/** A hover as found, before the types it shows link to their declarations. */
interface Found extends Omit<Hover, 'links'> {
  /** The types the code shows. */
  readonly types: readonly Type[];
}

/**
 * What hovering at `offset` of `module` shows: the innermost node holding it that has a name or a
 * type, so a construct's own keywords and punctuation (`if`, `else`, a block's braces, a
 * template's text) show the construct's type; else the name ending there, as under a cursor right
 * after it. Undefined where nothing there has a type.
 *
 * Some nodes show as another (`showsAs`): `x->f` is written as a field of the dereference `x->`
 * (syntax: `Dereference`), but `->` reads a member as `.` does, so it shows the member read, never
 * the value behind the shared struct; a short form's block none, its call showing (§6.5).
 */
export function hoverAt(program: Program, module: ModuleId, offset: number): Hover | undefined {
  const checked = checkedModule(program, module);
  if (checked === undefined) {
    return undefined;
  }
  const chain = nodesAt(checked.tree, offset);
  const ending = identifierAt(checked.tree, offset);
  // Right after a name, the name is the one under the cursor, as `nameHover` reads it below.
  const around = ending === undefined ? chain : nodesAt(checked.tree, offset - 1);
  const position = positionalArgumentOf(chain) ?? positionalArgumentOf(around);
  const found =
    position === undefined
      ? (innermostHover(checked, chain) ?? (ending && nameHover(checked, ending)))
      : argumentHover(checked, position);
  if (found === undefined) {
    return undefined;
  }
  const { types, ...shown } = found;
  return { ...shown, links: typeLinks(checked.checker, types) };
}

/** The hover of the innermost of `nodes`, root to innermost, that has a name or a type. */
function innermostHover(checked: CheckedModule, nodes: readonly SyntaxNode[]): Found | undefined {
  for (const node of nodes.toReversed()) {
    const found = nodeHover(checked, node);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/**
 * A call pattern's argument written by position (§11.3), its call pattern, and the nodes from it
 * to the one under the cursor.
 */
interface PositionalArgument {
  readonly call: VariantCallPattern;
  readonly argument: PatternArgument;
  readonly inside: readonly SyntaxNode[];
}

/**
 * The argument by position of the innermost call pattern in `chain` that the chain ends in, short
 * of a pattern taking a value apart in it, itself included, whose own parts say what they give;
 * undefined elsewhere.
 */
function positionalArgumentOf(chain: readonly SyntaxNode[]): PositionalArgument | undefined {
  const depth = chain.findLastIndex(({ kind }) => kind === 'VariantCallPattern') + 1;
  const call = chain[depth - 1];
  const argument = chain[depth];
  if (call?.kind !== 'VariantCallPattern' || argument === undefined) {
    return undefined;
  }
  const given: readonly SyntaxNode[] = call.arguments;
  const written = given.includes(argument) ? (argument as PatternArgument) : undefined;
  const inside = chain.slice(depth);
  const takesApart = inside.some(({ kind }) => takingApart.has(kind));
  return written === undefined || !byPosition(written) || takesApart
    ? undefined
    : { call, argument: written, inside };
}

/** Patterns taking a value apart, each of whose parts gives what it matches its own way. */
const takingApart: ReadonlySet<SyntaxNode['kind']> = new Set([
  'StructPattern',
  'VariantCallPattern',
  'TuplePattern',
  'ArrayPattern',
]);

function byPosition({ kind }: PatternArgument): boolean {
  return kind !== 'NamedPatternArgument' && kind !== 'OtherFieldsPattern';
}

/**
 * A call pattern's argument by position: the field it gives as checking recorded it (§11.3), as a
 * named one's name shows it, then what the text under the cursor shows, inside the argument.
 */
function argumentHover(
  checked: CheckedModule,
  { call, argument, inside }: PositionalArgument,
): Found | undefined {
  const { checker, module, tree } = checked;
  const found = innermostHover(checked, inside);
  const field = checker.lookup.bodyHolding(module, call)?.fieldGivenBy(argument);
  if (field === undefined) {
    return found;
  }
  const denotation: Denotation = {
    declared: { kind: 'field', field },
    origins: declarationOrigins,
    type: field.type,
  };
  const given: Found = {
    span: spanIn(tree, argument.span),
    code: denotationLines(checker, field.name, denotation),
    types: shownTypes(checker, denotation),
    doc: undefined,
  };
  return joined(given, found);
}

/**
 * `before` and `after` shown as one hover, in that order, over `after`'s span where there is one,
 * with the first doc either gives.
 */
function joined(before: Found, after: Found | undefined): Found {
  return after === undefined
    ? before
    : {
        span: after.span,
        code: [...before.code, ...after.code],
        types: [...before.types, ...after.types],
        doc: before.doc ?? after.doc,
      };
}

/**
 * The code for something of `type`, `line` showing it: below, where `type` is a type parameter or
 * an associated type, the condition it is known by on a line of its own, as its binder writes it.
 */
function typedCode(checker: Checker, line: string, type: Type | undefined): readonly string[] {
  const bound = type === undefined ? undefined : checker.lookup.boundTextOf(type);
  return bound === undefined ? [line] : [line, bound];
}

/**
 * Per kind, what a node shows as, where not as itself: another node, or, undefined, nothing of its
 * own, so the node holding it shows.
 */
const showsAs: {
  readonly [Kind in SyntaxNode['kind']]?: (
    node: Extract<SyntaxNode, { readonly kind: Kind }>,
  ) => SyntaxNode | undefined;
} = {
  // biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
  Dereference: (node) => (node.operator === '->' ? undefined : node),
  // The short form's block covers its one call's text, which shows instead (§6.5).
  Lambda: (node) => (node.form === 'short' ? undefined : node),
  // biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.
};

/**
 * The node `node` of `tree` shows as: itself, another (`showsAs`), or none, so the node holding it
 * shows. A literal type's literal, whatever its kind, shows as the literal type, which shows the
 * field it names too (`literalTypeHover`).
 */
export function shownAs(tree: SyntaxTree, node: SyntaxNode): SyntaxNode | undefined {
  const holder = parentOf(tree, node);
  if (holder?.kind === 'LiteralType') {
    return holder;
  }
  const showing = showsAs[node.kind] as ((node: SyntaxNode) => SyntaxNode | undefined) | undefined;
  return showing === undefined ? node : showing(node);
}

function nodeHover(checked: CheckedModule, node: SyntaxNode): Found | undefined {
  const shown = shownAs(checked.tree, node);
  if (shown?.kind === 'LiteralType') {
    return literalTypeHover(checked, shown);
  }
  return (
    shown && ((isName(shown) ? nameHover(checked, shown) : undefined) ?? typeHover(checked, shown))
  );
}

/** The type checking gave `node`, as code; undefined where it gave none. */
function typeHover(checked: CheckedModule, node: SyntaxNode): Found | undefined {
  const type = typeAt(checked, node);
  return (
    type && {
      span: spanIn(checked.tree, node.span),
      code: typedCode(checked.checker, writtenAndNamedText(type), type),
      types: [type],
      doc: undefined,
    }
  );
}

/**
 * A literal type, `"a"`: its type, then, where its literal is a key (`Marker<S, "a">`, §5.2), the
 * field the key names, as a key written as a value shows it.
 */
function literalTypeHover(checked: CheckedModule, node: LiteralType): Found | undefined {
  const typed = typeHover(checked, node);
  const named = node.value.kind === 'StringLiteral' ? nameHover(checked, node.value) : undefined;
  return typed === undefined ? named : joined(typed, named);
}

/**
 * Whether `node` may name a declaration: an identifier, or a String literal naming a field as its
 * key.
 */
function isName(node: SyntaxNode): node is Identifier | StringLiteral {
  return node.kind === 'Identifier' || node.kind === 'StringLiteral';
}

/** What `name` denotes, as code: an identifier's denotations, or the field a key names (§5.2). */
function nameHover(
  { checker, module, tree }: CheckedModule,
  name: Identifier | StringLiteral,
): Found | undefined {
  const denotations =
    name.kind === 'Identifier'
      ? checker.lookup.denotationsOf(module, name)
      : checker.lookup.keyDenotationsOf(module, name);
  if (denotations.length === 0) {
    return undefined;
  }
  const text = name.kind === 'Identifier' ? name.text : name.value;
  return {
    span: spanIn(tree, name.span),
    code: denotations.flatMap((denotation) => denotationLines(checker, text, denotation)),
    types: denotations.flatMap((denotation) => shownTypes(checker, denotation)),
    doc: denotations
      .map(({ declared }) => documentationOf(checker, declared))
      .find((doc) => doc !== undefined),
  };
}

/**
 * The type checking gave `node`: an expression's in the body holding it, a written type's as it
 * resolved. Both are keyed by their nodes themselves, so a node of any other kind is simply not
 * among them.
 */
function typeAt({ checker, module }: CheckedModule, node: SyntaxNode): Type | undefined {
  const { lookup } = checker;
  return (
    lookup.bodyHolding(module, node)?.typeOf(node as Expression) ??
    lookup.typeOfNode(module, node as TypeNode)
  );
}

/**
 * A denotation as code: a function by its signature, followed, where the name is used as a value,
 * by that value's type, which says what its signature can't (`sendable`, its type arguments).
 */
function denotationLines(
  checker: Checker,
  name: string,
  { declared, type }: Denotation,
): readonly string[] {
  const suffix =
    declared.kind === 'variable' && declared.exactFraction !== undefined
      ? ` = ${declared.exactFraction}`
      : '';
  const typed = (kind: string) =>
    typedCode(
      checker,
      `(${kind}) ${name}${type === undefined ? '' : `: ${writtenAndNamedText(type)}`}${suffix}`,
      type,
    );
  switch (declared.kind) {
    case 'function': {
      const signature = signatureCode(checker, declared.declaration);
      return type === undefined
        ? [signature]
        : [signature, ...typedCode(checker, writtenAndNamedText(type), type)];
    }
    case 'type':
      return typeLines(checker, name, declared, type);
    case 'namespace':
      return [`(module) ${importedModule(checker, declared.entity)?.id ?? name}`];
    case 'variant': {
      const constructs = fieldsFunctionOf(declared.entity.enum, declared.entity.variant);
      const signature = constructs && signatureCode(checker, constructs);
      return signature === undefined ? typed('variant') : [signature, ...typed('variant')];
    }
    default:
      return typed(declared.kind);
  }
}

function typeLines(
  checker: Checker,
  name: string,
  declared: Extract<Denotation['declared'], { kind: 'type' }>,
  type: Type | undefined,
): readonly string[] {
  const text = type === undefined ? name : writtenAndNamedText(type);
  const { entity } = declared;
  const declaration = entity.kind === 'type' ? typeDeclarationCode(checker, entity) : undefined;
  // A type read with its arguments, or through another name, shows how it reads here too.
  const readsAsDeclared = declaration?.split('\n')[0]?.includes(text) === true;
  return [
    ...(declaration === undefined ? [] : [declaration]),
    ...(readsAsDeclared ? [] : typedCode(checker, `(type) ${text}`, type)),
  ];
}

/**
 * The types a denotation's code shows: a function's parameters' and result's, a type's fields',
 * and any denotation's own.
 */
function shownTypes(checker: Checker, { declared, type }: Denotation): readonly Type[] {
  const own = type === undefined ? [] : [type];
  switch (declared.kind) {
    case 'function': {
      const { declaration } = declared;
      const parameters = checker.parametersOf(declaration).map((parameter) => parameter.type);
      return [...parameters, checker.resultOf(declaration), ...own];
    }
    case 'type':
      return [
        ...own,
        ...(type === undefined ? [] : (checker.fieldsOf(type) ?? []).map((field) => field.type)),
      ];
    default:
      return own;
  }
}
