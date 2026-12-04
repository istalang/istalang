/**
 * Renaming a declaration: every name denoting it, in every module, spelled anew, a key naming a
 * field among them (§5.2 Key types).
 *
 * A shorthand names a field and a variable at once (`Pair{first}`, `case Pair{first}:`), so
 * renaming either spells the shorthand out (`first: renamed`, `first as renamed`). What renaming at
 * a name renames is what finding its references finds (declarations.ts `NameAt.targets`).
 *
 * A rename that could change what the program means is refused with its reason:
 * - a declaration of a std module, which the toolchain ships;
 * - a declaration some name denotes together with another of that name, as an import names every
 *   overload of a function: renaming one alone would part them;
 * - a function, field or associated type named like a member of a trait, a field named like an
 *   entry of a struct constraint, or like a function the language calls by name (`main`, the JSON
 *   codecs): a type meets a trait or a struct constraint through such names (§8.1, §8.2), so
 *   renaming one could change which it meets; and a parameter named
 *   `self`, which makes its function a method (§6.2). A new name of that kind is refused for the
 *   same reason;
 * - a field of an anonymous struct, which is one type with every anonymous struct of its fields
 *   wherever written (§5.2), and a field of a struct or shared struct whose field names another
 *   writer of that anonymous struct has, which its value or `*x` may fit (§5.4): renaming one place
 *   would part it from the others;
 * - a new name that isn't one, is the unnamed `_` or a built-in type's (§2.2), or changes the old
 *   name's privacy (§13.1) or case (§4.1), which also decides what a bare name in a pattern does
 *   (§11.3).
 */

import { conventionOf } from '../../../compiler/binder/entities/index.ts';
import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import { isStdModule, programModule } from '../../../compiler/program/modules.ts';
import type { Program } from '../../../compiler/program/program.ts';
import { nameDeclaredBy } from '../../../compiler/syntax/declarations/associated-types.ts';
import type { Field } from '../../../compiler/syntax/declarations/fields.ts';
import { formOf } from '../../../compiler/syntax/expressions/indented-values/forms.ts';
import type { IndentedEntry } from '../../../compiler/syntax/expressions/indented-values/index.ts';
import type { FieldsLiteral } from '../../../compiler/syntax/expressions/structs/index.ts';
import { spellsName } from '../../../compiler/syntax/tokens/lexical/characters.ts';
import type { SyntaxNode, SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import type { Invalid } from '../../../compiler/syntax/tree/node.ts';
import { childrenOf, nodesUnder, parentOf } from '../../../compiler/syntax/tree/traversal.ts';
import { type FieldsNode, fieldsKindOf } from '../../../compiler/syntax/types/conditions.ts';
import { type StructTypeField, structTypeFieldOf } from '../../../compiler/syntax/types/structs.ts';
import {
  bindsInPattern,
  type Convention,
  followsConvention,
  isBuiltInTypeName,
  isPrivate,
  isUnnamed,
} from '../../../foundation/language/names/naming.ts';
import { compareOrdered } from '../../../foundation/language/values/order.ts';
import { codecFunctions } from '../../../foundation/language/well-known/codecs.ts';
import { operatorFunctions } from '../../../foundation/language/well-known/implicit-calls.ts';
import { entryFunction, receiverParameter } from '../../../foundation/language/well-known/index.ts';
import { type Handlers, handlerOf } from '../../../foundation/structures/kind-table.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import type { Span } from '../../../foundation/text/span.ts';
import { aliasRenameRefusal } from './alias-renames.ts';
import {
  type DeclaredAt,
  type NamePlace,
  nameAt,
  spanOfUse,
  spelledName,
  type WrittenName,
} from './declarations.ts';
import { namesDenoting } from './references.ts';

/** What renaming a name renames, or why it can't be renamed. */
type Renaming =
  | { readonly kind: 'renamable'; readonly name: WrittenName; readonly target: DeclaredAt }
  | Refusal;

/** Why a rename can't be made, as the editor's user reads it. */
export interface Refusal {
  readonly kind: 'refused';
  readonly reason: string;
}

/** What a rename changes: names of modules, each spelled anew. */
interface Renamed {
  readonly kind: 'renamed';
  readonly edits: readonly NameEdit[];
}

/** One name of a module, spelled anew. */
export interface NameEdit {
  readonly module: ModuleId;
  readonly span: Span;
  readonly text: string;
}

/** What renaming the name at `offset` of `module` renames; undefined where no name stands. */
export function renamingAt(
  program: Program,
  module: ModuleId,
  offset: number,
): Renaming | undefined {
  const named = nameAt(program, module, offset);
  if (named === undefined) {
    return undefined;
  }
  const {
    name,
    targets: [target, ...others],
  } = named;
  if (target === undefined || others.length > 0) {
    const [first] = named.declarations;
    return refused(
      target === undefined
        ? ((first && aliasRenameRefusal(program, first)) ??
            `\`${spelledName(name)}\` names no declaration that can be renamed.`)
        : `\`${spelledName(name)}\` names several declarations here; rename one where it is declared.`,
    );
  }
  const reason = aliasRenameRefusal(program, target) ?? targetRefusal(program, target);
  return reason === undefined ? { kind: 'renamable', name, target } : refused(reason);
}

/** The edits renaming the name at `offset` of `module` to `newName`, or why they can't be made. */
export function renameEdits(
  program: Program,
  module: ModuleId,
  offset: number,
  newName: string,
): Renamed | Refusal | undefined {
  const renaming = renamingAt(program, module, offset);
  if (renaming?.kind !== 'renamable') {
    return renaming;
  }
  const { target } = renaming;
  const reason = newNameRefusal(program, target, newName);
  if (reason !== undefined) {
    return refused(reason);
  }
  const edits = namesDenoting(program, target.at).map((use) => ({
    module: use.module,
    span: spanOfUse(program, use),
    text: spelledAnew(program, use, target, newName),
  }));
  return { kind: 'renamed', edits };
}

function refused(reason: string): Refusal {
  return { kind: 'refused', reason };
}

function targetRefusal(program: Program, { declared, at }: DeclaredAt): string | undefined {
  const text = spelledName(at.name);
  if (isStdModule(program, at.module)) {
    return `\`${text}\` is declared in \`${at.module}\`, which the toolchain ships.`;
  }
  if (meansMore(program, declared, text)) {
    return meaningRefusal(text);
  }
  if (declared.kind === 'field' && sharesAnonymousStruct(program, at)) {
    return `\`${text}\` names a field of an anonymous struct, which is one type wherever its fields are written (§5.2); renaming it here would part this place from the others.`;
  }
  const isNamedWithOthers = namesDenoting(program, at).some(
    (use) => (nameAt(program, use.module, spanOfUse(program, use).start)?.targets.length ?? 0) > 1,
  );
  return isNamedWithOthers
    ? `\`${text}\` is named together with another declaration of that name, as an import names every overload; renaming one alone would part them.`
    : undefined;
}

function newNameRefusal(
  program: Program,
  { declared, at }: DeclaredAt,
  newName: string,
): string | undefined {
  const old = spelledName(at.name);
  if (!spellsName(newName) || isUnnamed(newName)) {
    return `\`${newName}\` is not a name a declaration can have.`;
  }
  if (isBuiltInTypeName(newName)) {
    return `\`${newName}\` names a built-in type, which no declaration can take (§2.2).`;
  }
  if (meansMore(program, declared, newName)) {
    return meaningRefusal(newName);
  }
  if (isPrivate(old) !== isPrivate(newName)) {
    return `A leading \`_\` makes a name private (§13.1); \`${newName}\` would change whether \`${old}\` is.`;
  }
  const convention = declaredConvention(declared);
  const keepsCase =
    bindsInPattern(old) === bindsInPattern(newName) &&
    (!followsConvention(old, convention) || followsConvention(newName, convention));
  return keepsCase
    ? undefined
    : `\`${newName}\` is cased unlike \`${old}\`, and case decides what a name is (§4.1, §11.3).`;
}

/** Functions and fields denote individual declarations; the other names denote binder entities. */
function declaredConvention(declared: DeclaredAt['declared']): Convention {
  switch (declared.kind) {
    case 'function':
      return 'function';
    case 'field':
      return 'value';
    default:
      return conventionOf(declared.entity);
  }
}

function meaningRefusal(name: string): string {
  return `The language reads \`${name}\` by name: a type may meet a trait or a struct constraint through it (§8.1, §8.2), a function be a method by it (§6.2), or the language call it; renaming could change what the program does.`;
}

/** A name looked up independently of written uses, through a trait, a constraint or an operator. */
const readByName: Handlers<undefined, DeclaredAt['declared'], [], boolean> = {
  variable: (_, { entity }) => conventionOf(entity) === 'function',
  function: () => true,
  field: () => true,
  variant: () => false,
  namespace: () => false,
  type: (_, { entity }) =>
    entity.kind === 'type' &&
    (entity.declaration.kind === 'AssociatedType' ||
      entity.declaration.kind === 'RequiredAssociatedType'),
};

function meansMore(program: Program, declared: DeclaredAt['declared'], name: string): boolean {
  return (
    (declared.kind === 'variable' && name === receiverParameter) ||
    (handlerOf(readByName, declared)(undefined, declared) && namesCalledByName(program).has(name))
  );
}

const calledByName = new WeakMap<Program, ReadonlySet<string>>();

/**
 * What any trait of `program` requires, the fields any struct constraint names (§8.1: a struct
 * meets one by its fields' names, in a type `match` case too), and the functions the language
 * calls by name.
 */
function namesCalledByName(program: Program): ReadonlySet<string> {
  return memo(
    calledByName,
    program,
    () =>
      new Set([
        entryFunction,
        ...Object.values(codecFunctions),
        ...Object.values(operatorFunctions),
        ...[...program.modules.values()].flatMap(({ tree }) => [
          ...tree.root.items.flatMap((item) =>
            item.kind === 'TraitDeclaration'
              ? item.members.flatMap((member) =>
                  member.kind === 'Invalid' ? [] : [nameDeclaredBy(member).text],
                )
              : [],
          ),
          ...nodesUnder(tree, tree.root).flatMap((node) =>
            node.kind === 'Fields' && fieldsKindOf(tree, node) === 'shape'
              ? node.entries.flatMap((entry) =>
                  entry.kind === 'FieldEntry' && entry.field.kind === 'Identifier'
                    ? [entry.field.text]
                    : [],
                )
              : [],
          ),
        ]),
      ]),
  );
}

/**
 * Whether the field declared at `at` belongs to an anonymous struct, or to a declaration whose
 * fields' names another writer of an anonymous struct also has (§5.2, §5.4): a struct, whose value
 * converts into its anonymous struct, against a `{…}` type, a `struct{…}` literal or a shared
 * struct, whose `*x` is one; a shared struct against any of those, or against a struct, whose value
 * may write its `*x`.
 */
function sharesAnonymousStruct(program: Program, at: NamePlace): boolean {
  const { tree } = programModule(program, at.module);
  const field = parentOf(tree, at.name);
  const holder = field === undefined ? undefined : parentOf(tree, field);
  if (holder?.kind === 'Fields' && fieldsKindOf(tree, holder) === 'structType') {
    return true;
  }
  if (holder?.kind !== 'StructDeclaration' && holder?.kind !== 'SharedStructDeclaration') {
    return false;
  }
  const writers = anonymousStructWriters(program).get(fieldsKey(holder.fields));
  return holder.kind === 'StructDeclaration'
    ? (writers?.anonymousStructs ?? 0) > 0
    : (writers?.anonymousStructs ?? 0) > 1 || (writers?.structs ?? 0) > 0;
}

/** How many of a program's writers have one set of field names: anonymous structs, and structs. */
interface Writers {
  anonymousStructs: number;
  structs: number;
}

/** One writer's field names as a key, and which count it adds to. */
interface Writer {
  readonly key: string;
  readonly kind: keyof Writers;
}

const writersByProgram = new WeakMap<Program, ReadonlyMap<string, Writers>>();

/**
 * The writers of each set of field names in a program, by its key: `{…}` types, `struct{…}`
 * literals and indented values of names naming no type (§3.2), and shared structs as anonymous
 * structs, struct declarations apart.
 */
function anonymousStructWriters(program: Program): ReadonlyMap<string, Writers> {
  return memo(writersByProgram, program, () => {
    const writers = new Map<string, Writers>();
    for (const { tree } of program.modules.values()) {
      const pending: SyntaxNode[] = [tree.root];
      for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
        const writer = writerOf(tree, node);
        if (writer !== undefined) {
          memo(writers, writer.key, () => ({ anonymousStructs: 0, structs: 0 }))[writer.kind] += 1;
        }
        pending.push(...childrenOf(tree, node));
      }
    }
    return writers;
  });
}

/** The field names `node` writes an anonymous struct or a struct with, as a key; else undefined. */
function writerOf(tree: SyntaxTree, node: SyntaxNode): Writer | undefined {
  switch (node.kind) {
    case 'Fields': {
      const isMapped = node.entries.some((entry) => entry.kind === 'MappedField');
      return isMapped || fieldsKindOf(tree, node) !== 'structType'
        ? undefined
        : {
            key: namesKey(structTypeFieldsOf(node).map(({ name }) => name.text)),
            kind: 'anonymousStructs',
          };
    }
    case 'SharedStructDeclaration':
      return { key: fieldsKey(node.fields), kind: 'anonymousStructs' };
    case 'StructDeclaration':
      return { key: fieldsKey(node.fields), kind: 'structs' };
    case 'StructLiteral':
      return node.type === undefined ? anonymousStructLiteralWriter(node.items) : undefined;
    case 'IndentedValue':
      return node.type === undefined && formOf(node) === 'struct'
        ? anonymousStructLiteralWriter(node.entries)
        : undefined;
    default:
      return undefined;
  }
}

/** The anonymous struct the items of a `struct{…}` literal, or of an indented value, write. */
function anonymousStructLiteralWriter(
  items: readonly (FieldsLiteral['items'][number] | IndentedEntry)[],
): Writer {
  const named = items.flatMap((item) => (item.kind === 'FieldInitializer' ? [item.name.text] : []));
  return { key: namesKey(named), kind: 'anonymousStructs' };
}

/** The names of written fields as one key, as `namesKey` makes it. */
function fieldsKey(fields: readonly (Field | Invalid)[]): string {
  return namesKey(fields.flatMap((each) => (each.kind === 'Invalid' ? [] : [each.name.text])));
}

/** A set of field names as one key, in the name order an anonymous struct keeps them. */
function namesKey(names: readonly string[]): string {
  return names.toSorted(compareOrdered).join(',');
}

/**
 * How `use` is spelled once its target is renamed to `newName`: a shorthand spelled out, a key
 * naming a field as the String literal of the new name (§5.2 Key types).
 */
function spelledAnew(
  program: Program,
  use: NamePlace,
  { declared }: DeclaredAt,
  newName: string,
): string {
  if (use.name.kind === 'StringLiteral') {
    return JSON.stringify(newName);
  }
  const old = use.name.text;
  const holder = parentOf(programModule(program, use.module).tree, use.name);
  const isField = declared.kind === 'field';
  if (holder?.kind === 'FieldInitializer' && holder.value === undefined) {
    return isField ? `${newName}: ${old}` : `${old}: ${newName}`;
  }
  if (holder?.kind === 'BindFieldPattern' && holder.alias === undefined) {
    return isField ? `${newName} as ${old}` : `${old} as ${newName}`;
  }
  return newName;
}

/** The fields `fields`, a struct type, declares; its mapped entry and shape's entries aside. */
function structTypeFieldsOf(fields: FieldsNode): readonly StructTypeField[] {
  return fields.entries.flatMap((entry) =>
    entry.kind === 'FieldEntry' ? (structTypeFieldOf(entry) ?? []) : [],
  );
}
