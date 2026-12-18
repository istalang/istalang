/**
 * A host's name for a start as it writes it (`ista build --start`, §17.3), read into its parts: the
 * function's name or key, and the type arguments of a generic function's instance.
 *
 * - Its forms: a name, `wrap` or `/pkg/views.Approval.render`; a name with type arguments,
 *   `wrap<Int>`; a key, `/pkg/views.add(Int)`, or a generic instance's, `/pkg/views.wrap<Int>(Int)`,
 *   as a build lists it. A function's name holds neither `<` nor `(`, so the first of them ends
 *   it: type arguments start at a `<`, and the parameters of a key at the `(` ending the text's
 *   last bracketed group. A key a build lists is matched as written before any of this
 *   (start-names.ts), since a lambda's place in a constant may hold both (`byName["f<"]`).
 * - A name's type arguments are source syntax: parsed as the language's (`parseTypeArgumentList`)
 *   and read at the entry module's top level, as that module would write them.
 * - A key's are as `keyTypeText` spells them: every one, a mark's implicit one included, each named
 *   type qualified by its module, `/pkg/views.Approval`, which is no source syntax. Each qualified
 *   type is read as its bare name standing where it stood, the node of that name then given the
 *   module the qualifier names, where the checker binds it to what that module declares
 *   (`StartName.qualified`); the qualifier's module is the longest prefix naming a module of the
 *   program, since a module's path may hold `.` (§13.1). Rejected: a reader of the key grammar
 *   beside `keyTypeText`, resolving its `KeyType`s to checker types through module exports. That
 *   would be a second resolver of types beside `resolveType`'s, and `keyType` is lossy on purpose
 *   (a function type's `&` parameters, packs, a recursive type spelled by its table key), so its
 *   types can't all be resolved back; reading a key as source, its qualifiers aside, keeps one.
 * - A key's parameters are not read: its instance, once closed, gives its key, which the key must be.
 */

import { casedAsType } from '../../../../../foundation/language/names/naming.ts';
import { createSourceText } from '../../../../../foundation/text/source-text.ts';
import type { QualifiedName } from '../../../../checker/surface/calls/start-names.ts';
import { parseTypeArgumentList } from '../../../../parser/parse.ts';
import { type ModuleId, moduleIdOf } from '../../../../program/module-ids.ts';
import type { Program } from '../../../../program/program.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import { spanIn } from '../../../../syntax/tree/positions.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';

/** A host's name for a start, read (the banner); or why its type arguments can't be. */
export type ReadStartName =
  | {
      readonly kind: 'read';
      readonly text: string;
      /** The function's name, qualified or not, before any type arguments or parameters. */
      readonly name: string;
      /** Its type arguments; undefined when it writes none. */
      readonly typeArguments: WrittenTypeArguments | undefined;
      /** Whether it is a key, which names the one start keyed so. */
      readonly isKey: boolean;
    }
  | { readonly kind: 'unread'; readonly text: string; readonly reasons: readonly string[] };

/** Type arguments as parsed, with the names a qualifier gives a module (the banner). */
interface WrittenTypeArguments {
  readonly nodes: readonly TypeNode[];
  readonly qualified: ReadonlyMap<Identifier, QualifiedName>;
}

/** What ends a function's name: its type arguments' `<`, or a key's parameters' `(`. */
const nameEnd = /[<(]/u;

/** `text` read into its parts (the banner), the modules of `program` naming qualifiers. */
export function readStartName(program: Program, text: string): ReadStartName {
  const opened = text.search(nameEnd);
  const isKey = text.endsWith(')');
  if (opened === -1 || text[opened] === '(') {
    return { kind: 'read', text, name: text, typeArguments: undefined, isKey };
  }
  const closed = closingAngle(text, opened);
  const rest = closed === undefined ? '' : text.slice(closed + 1);
  if (closed === undefined || (rest !== '' && !(rest.startsWith('(') && isKey))) {
    return {
      kind: 'unread',
      text,
      reasons: [`'${text}' writes no type arguments a host can read.`],
    };
  }
  const written = text.slice(opened, closed + 1);
  const typeArguments = isKey
    ? typeArgumentsIn(text, withoutQualifiers(program, written))
    : typeArgumentsIn(text, { text: written, qualifiers: new Map() });
  return 'reasons' in typeArguments
    ? { kind: 'unread', text, reasons: typeArguments.reasons }
    : { kind: 'read', text, name: text.slice(0, opened), typeArguments, isKey };
}

/**
 * `bare`, the type arguments `text` writes, its qualifiers read out (`withoutQualifiers`), parsed
 * (the banner); or why they don't parse.
 */
function typeArgumentsIn(
  text: string,
  bare: { readonly text: string; readonly qualifiers: ReadonlyMap<number, QualifiedName> },
): WrittenTypeArguments | { readonly reasons: readonly string[] } {
  const parsed = parseTypeArgumentList(createSourceText(text, bare.text));
  if (parsed.diagnostics.length > 0) {
    return { reasons: parsed.diagnostics.map(({ message }) => message) };
  }
  // A type holds no function body.
  const heads = parsed.typeArguments.flatMap((node) =>
    nodesUnder({ bodies: new Map() }, node).flatMap((named) =>
      named.kind === 'NamedType' ? named.path.slice(0, 1) : [],
    ),
  );
  const qualified = new Map(
    heads.flatMap((head) => {
      const name = bare.qualifiers.get(spanIn(parsed.bases, head.span).start);
      return name === undefined ? [] : [[head, name] as const];
    }),
  );
  return { nodes: parsed.typeArguments, qualified };
}

/** Where the `>` closing the `<` at `opened` stands; a function type's `->` closes nothing. */
function closingAngle(text: string, opened: number): number | undefined {
  let depth = 0;
  for (let at = opened; at < text.length; at += 1) {
    const char = text[at];
    if (char === '<') {
      depth += 1;
    } else if (char === '>' && text[at - 1] !== '-') {
      depth -= 1;
      if (depth === 0) {
        return at;
      }
    }
  }
  return undefined;
}

/** A module path, then `.` and a name: `/pkg/order.gen.Line`, a type's when cased as one. */
const qualifiedType = /\/[\w./-]*\.\w+/gu;

/**
 * `text` with each type a module qualifies read as its bare name (the banner), and, by where each
 * such name starts, the module and name it stands for.
 */
function withoutQualifiers(
  program: Program,
  text: string,
): { readonly text: string; readonly qualifiers: ReadonlyMap<number, QualifiedName> } {
  const qualifiers = new Map<number, QualifiedName>();
  let shift = 0;
  const bare = text.replace(qualifiedType, (spelled: string, at: number) => {
    const split = moduleSplit(program, spelled);
    if (split === undefined) {
      return spelled;
    }
    qualifiers.set(at - shift, { ...split, text: spelled });
    shift += spelled.length - split.name.length;
    return split.name;
  });
  return { text: bare, qualifiers };
}

/** `spelled` as a module of `program` and a name in it: the longest module prefix (the banner). */
function moduleSplit(
  program: Program,
  spelled: string,
): { readonly module: ModuleId; readonly name: string } | undefined {
  for (let dot = spelled.lastIndexOf('.'); dot > 0; dot = spelled.lastIndexOf('.', dot - 1)) {
    const module = moduleIdOf(spelled.slice(0, dot));
    const name = spelled.slice(dot + 1);
    if (
      module !== undefined &&
      program.modules.has(module) &&
      !name.includes('.') &&
      casedAsType(name)
    ) {
      return { module, name };
    }
  }
  return undefined;
}
