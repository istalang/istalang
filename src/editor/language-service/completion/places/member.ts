/**
 * A member's place: after a member's operator (`.`, `?.`, `->`, `?->`), what the value before it
 * has: its fields and getters (§5.2), and the methods and statics a call through it may choose
 * (checker lookup/members.ts); after a namespace, what its module exports; after a type, its
 * statics and variants. Where a body holds the access, the type its target names is the one
 * checking recorded there, `Pair` or `S[K]` alike, each pass of a field loop's apart (§11.2); a
 * name's denotation says so only where no body holds it. A qualified name offers only what its
 * place takes: in a type, or before braces, a namespace's types and a type's associated types;
 * naming what a pattern matches, a namespace's types and a type's variants.
 *
 * Only a member can follow a `.` or `?.`, so where none can stand there, as after a name on a line
 * of its own at the top level, the place is still a member's and nothing is offered: never the
 * visible names. A `->` also starts a function's result type, so it makes a member's place only
 * where the tree reads a member access.
 *
 * A link of an optional chain offers what the value its step works on has, as checking found it
 * (§10.4): the value inside after `?.`, and nothing after a `?.` on a value that isn't optional.
 *
 * A `.` typed right after an integer may start its fraction (`1.5`), so it opens no list; asked
 * for, the integer's members are offered, since `2.toString()` calls one (§3.1).
 */

import type { NamedFunction } from '../../../../compiler/binder/bindings.ts';
import { namesType } from '../../../../compiler/binder/entities/index.ts';
import type { NamespaceEntity } from '../../../../compiler/binder/entities/namespaces.ts';
import { boundTypeEntity } from '../../../../compiler/binder/entities/types.ts';
import { directFunction } from '../../../../compiler/binder/function-names.ts';
import type { Checker } from '../../../../compiler/checker/check.ts';
import type { JoinedBody, TypeMembers } from '../../../../compiler/checker/surface/denotation.ts';
import type { Type } from '../../../../compiler/checker/types/type/index.ts';
import { nameDeclaredBy } from '../../../../compiler/syntax/declarations/index.ts';
import { chainStepOf } from '../../../../compiler/syntax/expressions/access/chains.ts';
import type { MemberAccess } from '../../../../compiler/syntax/expressions/access/index.ts';
import { qualifiedPath } from '../../../../compiler/syntax/expressions/access/index.ts';
import { callOfCallee } from '../../../../compiler/syntax/expressions/calls/readings.ts';
import type { Expression } from '../../../../compiler/syntax/expressions/index.ts';
import type { NamePattern } from '../../../../compiler/syntax/patterns/index.ts';
import type { SyntaxNode, SyntaxTree } from '../../../../compiler/syntax/tree/index.ts';
import type { Identifier } from '../../../../compiler/syntax/tree/node.ts';
import { spanIn } from '../../../../compiler/syntax/tree/positions.ts';
import { ancestorsOf, nodesAt, parentOf } from '../../../../compiler/syntax/tree/traversal.ts';
import type { NamedType, TypeNode } from '../../../../compiler/syntax/types/index.ts';
import { importedModule } from '../../reading/namespaces.ts';
import type { Candidate } from '../candidate.ts';
import { type Cursor, touchingBefore } from '../cursor.ts';

/**
 * Where a member is written: after a namespace or a type, `head` names it, or, after a type written
 * with more than a name (`Field<Int>.Data`), `owner` is that type; after a value, `access` reads
 * it. A qualified name in a type or a pattern has a head alone; after a `.` where no member can
 * stand, none is known. `names` is what the member names: a value or a value's member, a type, or a
 * struct or variant a literal builds or a pattern matches.
 */
export interface MemberPlace {
  readonly kind: 'member';
  readonly head: Identifier | undefined;
  readonly owner?: TypeNode | undefined;
  readonly access: MemberAccess | undefined;
  readonly names: 'value' | 'type' | 'variant';
}

/**
 * What the qualified name `holder` holds names: a variant in a pattern's name or a call pattern's,
 * a type before braces, which build and take apart only structs, a variant being built and taken
 * apart by its call (§5.3).
 */
function namedBy(tree: SyntaxTree, holder: NamedType | NamePattern): 'type' | 'variant' {
  return holder.kind === 'NamePattern' || parentOf(tree, holder)?.kind === 'VariantCallPattern'
    ? 'variant'
    : 'type';
}

/** What a member's name is written right after (§10.4). */
const memberOperators: ReadonlySet<string> = new Set(['.', '?.', '->', '?->']);

/** What only a member can follow. */
const memberOnlyOperators: ReadonlySet<string> = new Set(['.', '?.']);

/**
 * The member place the cursor is in: a member's name, or the spot right after its operator, as a
 * member access has it (`a.b`, `a?.b`, `a->b`, its name missing while unwritten), or a qualified
 * name's later segment. A member spelled as a keyword so far (`xs.in` on the way to `includes`)
 * is no name to the parser, which ends the access at its operator, so the place is looked up
 * there.
 */
export function memberPlaceAt(cursor: Cursor): MemberPlace | undefined {
  const { tree, offset } = cursor;
  const before = touchingBefore(cursor);
  const at = before !== undefined && memberOperators.has(before.kind) ? before.span.end : offset;
  for (const node of nodesAt(tree, at - 1).toReversed()) {
    const place = memberPlaceOf(tree, node, at);
    if (place !== undefined) {
      return place;
    }
  }
  return before !== undefined && memberOnlyOperators.has(before.kind)
    ? { kind: 'member', head: undefined, access: undefined, names: 'value' }
    : undefined;
}

function memberPlaceOf(
  tree: SyntaxTree,
  node: SyntaxNode,
  offset: number,
): MemberPlace | undefined {
  const reaches = (name: Identifier) => {
    const { start, end } = spanIn(tree, name.span);
    return start <= offset && offset <= end;
  };
  const isWritten = ({ span }: SyntaxNode) => span.from < span.to;
  if (node.kind === 'MemberAccess' && isWritten(node.target) && reaches(node.member)) {
    return { kind: 'member', head: qualifiedPath(node)?.at(-2), access: node, names: 'value' };
  }
  if (node.kind === 'NamedType' || node.kind === 'NamePattern') {
    const head = node.path[node.path.findIndex((name, index) => index > 0 && reaches(name)) - 1];
    return head && { kind: 'member', head, access: undefined, names: namedBy(tree, node) };
  }
  if (node.kind === 'MemberType' && reaches(node.name)) {
    return { kind: 'member', head: undefined, owner: node.owner, access: undefined, names: 'type' };
  }
  return undefined;
}

export function offerMembers(
  cursor: Cursor,
  { head, owner, access, names }: MemberPlace,
): readonly Candidate[] {
  const { checker, module, tree } = cursor;
  if (owner !== undefined) {
    const type = checker.lookup.typeOfNode(module, owner);
    return type === undefined ? [] : typeMembers(checker, module, type, names);
  }
  const body = access && checker.lookup.bodyHolding(module, access);
  const typeTargets = access === undefined ? [] : (body?.writtenTypesOf(access.target) ?? []);
  if (typeTargets.length > 0) {
    return offeredByEvery(typeTargets.map((type) => typeMembers(checker, module, type, names)));
  }
  const throughHead = head === undefined ? undefined : headMembers(cursor, head, names, body);
  if (throughHead !== undefined) {
    return throughHead;
  }
  return access === undefined || body === undefined || startsFraction(cursor, access)
    ? []
    : valueMembers(checker, module, { tree, body, access });
}

/**
 * What `head`'s denotation offers through it: a namespace's exports, and a type's members where no
 * body holds the head, in a type or a pattern, with no checked body to say what it names (a
 * namespace names no type); undefined for anything else.
 */
function headMembers(
  { checker, module }: Cursor,
  head: Identifier,
  names: MemberPlace['names'],
  body: JoinedBody | undefined,
): readonly Candidate[] | undefined {
  for (const { declared, type } of checker.lookup.denotationsOf(module, head)) {
    if (declared.kind === 'namespace') {
      return exportsNaming(checker, declared.entity, names);
    }
    if (declared.kind === 'type' && type !== undefined && body === undefined) {
      return typeMembers(checker, module, type, names);
    }
  }
  return undefined;
}

/**
 * Of what each pass of the field loops around an access offers (§11.2), one list per pass, what
 * every one offers: each pass's target has members of its own.
 */
function offeredByEvery([
  first,
  ...others
]: readonly (readonly Candidate[])[]): readonly Candidate[] {
  return (first ?? []).filter(({ name }) =>
    others.every((offered) => offered.some((each) => each.name === name)),
  );
}

/** What `namespace`'s module exports; its types alone where no value is named. */
function exportsNaming(
  checker: Checker,
  namespace: NamespaceEntity,
  names: MemberPlace['names'],
): readonly Candidate[] {
  const exported = importedModule(checker, namespace);
  const exports = exported === undefined ? [] : [...checker.bindings.exportsOf(exported.id)];
  return exports
    .filter(([, entity]) => names === 'value' || namesType(entity))
    .map(([name, entity]) => ({ name, subject: { kind: 'entity', entity } }));
}

/**
 * What a type has through its name: its associated types (§5.2), its variants, and for a value its
 * statics too.
 */
function typeMembers(
  checker: Checker,
  module: Cursor['module'],
  type: Type,
  names: MemberPlace['names'],
): readonly Candidate[] {
  const { statics, variants, associatedTypes } = checker.lookup.accessibleMembersOf(module, type);
  const associated = associatedTypes.map(
    (declaration): Candidate => ({
      name: nameDeclaredBy(declaration).text,
      subject: { kind: 'entity', entity: boundTypeEntity(declaration) },
    }),
  );
  if (names === 'type') {
    return associated;
  }
  return [
    ...associated,
    ...(names === 'value' ? functionsThrough('type', statics.map(directFunction)) : []),
    ...variants.map(
      (variant): Candidate => ({
        name: variant.name,
        subject: { kind: 'variant', variant, enum: type },
      }),
    ),
  ];
}

/** Whether the `.` just typed reads after an integer, which it may be on the way to a float. */
function startsFraction({ trigger }: Cursor, access: MemberAccess): boolean {
  return trigger === '.' && access.target.kind === 'IntegerLiteral';
}

/** Where a value's member is written: the access, its tree and the body holding it. */
interface ValueAccess {
  readonly tree: SyntaxTree;
  readonly body: JoinedBody;
  readonly access: MemberAccess;
}

function valueMembers(
  checker: Checker,
  module: Cursor['module'],
  { tree, body, access }: ValueAccess,
): readonly Candidate[] {
  const base = body.chainOf(linkOf(tree, access))?.base;
  // One source per access: the type its member was looked up on where it recorded one, which a
  // target joining its scope may have settled to an error since; its target's type otherwise.
  const lookedUpOn = body.lookupTypesOf(access);
  let receivers = body.typesOf(access.target);
  if (base !== undefined) {
    receivers = [base];
  } else if (lookedUpOn.length > 0) {
    receivers = lookedUpOn;
  }
  // A value its tests left some variants of its enum has the fields they share (proposal 19).
  const variants = body.variantsOf(access.target);
  return offeredByEvery(
    receivers.map((value) =>
      membersOffered(checker.lookup.accessibleMembersOf(module, value, access, variants)),
    ),
  );
}

/**
 * The fields, reads and methods of a value's `members`, as candidates: none a read, or a call, of
 * finds two meanings, which any use of reports (§5.2).
 */
function membersOffered({
  fields,
  getters,
  keys,
  methods,
  clashing,
}: TypeMembers): readonly Candidate[] {
  const readable = ({ name }: { readonly name: string }) => !clashing.reads.has(name);
  return [
    ...fields
      .filter(readable)
      .map((field): Candidate => ({ name: field.name, subject: { kind: 'field', field } })),
    ...[...new Map([...getters, ...keys].map((read) => [read.name, read])).values()]
      .filter(readable)
      .map((read): Candidate => ({ name: read.name, subject: { kind: 'read', read } })),
    ...functionsThrough(
      'value',
      methods.filter(({ name }) => !clashing.calls.has(name)),
    ),
  ];
}

/**
 * The link of an optional chain `access` is read by, if it is one (§10.4): a method call takes the
 * access's step, so its call is the link, type arguments written after the access or not; any
 * other access is its own.
 */
function linkOf(tree: SyntaxTree, access: MemberAccess): Expression {
  const call = callOfCallee(access, ancestorsOf(tree, access).slice(1));
  return call !== undefined && chainStepOf(call)?.target === access.target ? call : access;
}

/** The methods or statics of `functions`, reached through a value or a type. */
function functionsThrough(
  through: 'value' | 'type',
  functions: readonly NamedFunction[],
): readonly Candidate[] {
  const byName = new Map(functions.map(({ declaration, name }) => [name, declaration]));
  return [...byName].map(([name, declaration]) => ({
    name,
    subject: { kind: 'function', declaration, through },
  }));
}
