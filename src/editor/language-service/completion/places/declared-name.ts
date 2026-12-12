/**
 * What a `declaredName` place offers: nothing for a name being declared, which is new, save where
 * the grammar lets something else stand first.
 *
 * - A top-level function's name may first name the type a static is declared on (`fn Duration.
 *   zero()`, §6.2): whatever the checker's static functions may be declared on
 *   (types/written/names/named-types.ts), an alias of an anonymous struct among them (§4.6); a
 *   trait's function, `Self` (§8.2). A module's own function may be a getter instead, `fn get
 *   full(…)` (§5.2).
 * - `extern` is followed by what an extern's head may go on with
 *   (syntax/tokens/words/modifiers.ts), or by the constant's name; a handle's word by `struct`
 *   (§17.2).
 * - A method's first parameter may be the receiver, `self`: a top-level or a trait's function,
 *   never a static or a local one (§6.2).
 * - A struct's, an enum's or a trait's member may be an associated type instead, `type Data = T`
 *   (§5.2, §8.2), and a trait's a function; a variant's field, one of its parameters (§5.3), may
 *   not.
 */

import { entityType } from '../../../../compiler/checker/types/written/names/named-types.ts';
import { staticOwnerOf } from '../../../../compiler/checker/types/written/names/static-owners.ts';
import type { DeclaredField } from '../../../../compiler/syntax/declarations/fields.ts';
import type { FunctionDeclaration } from '../../../../compiler/syntax/declarations/functions.ts';
import type { Variant } from '../../../../compiler/syntax/declarations/type-declarations.ts';
import type { Parameter } from '../../../../compiler/syntax/expressions/closures/parameters.ts';
import type { Word } from '../../../../compiler/syntax/tokens/words/grammar-words.ts';
import {
  followersIn,
  headForms,
  startsOf,
} from '../../../../compiler/syntax/tokens/words/head-forms.ts';
import { isModifierWord } from '../../../../compiler/syntax/tokens/words/modifiers.ts';
import {
  isParameterWord,
  parameterWords,
} from '../../../../compiler/syntax/tokens/words/parameter-words.ts';
import type { SyntaxNode } from '../../../../compiler/syntax/tree/index.ts';
import type { FieldDeclaration } from '../../../../compiler/syntax/types/structs.ts';
import { receiverParameter } from '../../../../foundation/language/well-known/index.ts';
import { textOf } from '../../../../foundation/text/span.ts';
import type { Candidate } from '../candidate.ts';
import type { Cursor } from '../cursor.ts';
import type { ParsedPlace } from '../placeholder/index.ts';
import { visibleNames } from '../visible.ts';
import { holderIn } from './grammar/chain.ts';
import { wordCandidates } from './grammar/words.ts';

export function offerDeclaredName(
  cursor: Cursor,
  { parsed }: Extract<ParsedPlace, { readonly kind: 'declaredName' }>,
): readonly Candidate[] {
  const { chain } = parsed;
  const name = chain.at(-1);
  const declaring = chain.at(-2);
  const holder = declaring === undefined ? undefined : holderIn(chain, declaring);
  const afterModifier = headWordsAfter(cursor);
  switch (declaring?.kind) {
    case 'FunctionDeclaration':
      if (afterModifier !== undefined) {
        return wordCandidates(afterModifier);
      }
      return namesOwner(declaring, name) && !declaring.isGetter
        ? [...getterWord(declaring, holder), ...staticOwners(cursor, holder)]
        : [];
    case 'ExternConstantDeclaration':
    case 'ExternStructDeclaration':
      return wordCandidates(afterModifier ?? []);
    case 'DeclaredField':
    case 'Variant':
    case 'FieldDeclaration':
      return declaring.name === name ? wordCandidates(memberWords(declaring, holder)) : [];
    case 'Parameter':
      return [
        ...(holder?.kind === 'FunctionDeclaration' &&
        holder.parameters[0] === declaring &&
        !declaring.isRest &&
        mayTakeSelf(holder, holderIn(chain, holder))
          ? [receiver]
          : []),
        ...wordCandidates(wordsBefore(cursor, declaring)),
      ];
    default:
      return [];
  }
}

/**
 * The parameter words `parameter` may still take where the cursor writes its name: those it doesn't
 * write, only where a word may stand, first in a parameter list's item or after another word, never
 * after `...` nor in a bare lambda's one parameter (`fn x: …`).
 */
function wordsBefore({ tree, before }: Cursor, parameter: Parameter): readonly Word[] {
  const previous = before === undefined ? undefined : textOf(tree.source, before.span);
  const atItemStart =
    previous === '(' || previous === ',' || (previous !== undefined && isParameterWord(previous));
  return atItemStart ? parameterWords.filter((word) => parameter.words?.[word] !== true) : [];
}

/**
 * Whether `name` may name the type `declaration` is a static of: its owner, or its name while no
 * owner is written (`fn Pair. ‸` declares the static's own name).
 */
function namesOwner(declaration: FunctionDeclaration, name: SyntaxNode | undefined): boolean {
  return (
    declaration.owner === name || (declaration.owner === undefined && declaration.name === name)
  );
}

/** `get`, which may stand first instead of a module's own function's name, making it a getter. */
function getterWord(declaration: FunctionDeclaration, holder: SyntaxNode | undefined) {
  return holder?.kind === 'Module' && !declaration.isExtern && declaration.owner === undefined
    ? wordCandidates(['get'])
    : [];
}

/**
 * What may follow the modifier before the cursor, `extern live ‸`, in a function's or an extern
 * struct's head, whichever takes it, where the parser read the name begun for a declaration's;
 * undefined where no modifier stands before it.
 */
function headWordsAfter({ tree, before }: Cursor): readonly Word[] | undefined {
  const word = before === undefined ? undefined : textOf(tree.source, before.span);
  return word === undefined || !isModifierWord(word)
    ? undefined
    : [
        ...new Set(
          [headForms.function, headForms.externStruct].flatMap((form) => followersIn(form, word)),
        ),
      ];
}

/**
 * Whether `declaration`, held by `holder`, may be a method: a top-level or a trait's function, no
 * static.
 */
function mayTakeSelf(declaration: FunctionDeclaration, holder: SyntaxNode | undefined): boolean {
  return (
    declaration.owner === undefined &&
    (holder?.kind === 'Module' || holder?.kind === 'TraitDeclaration')
  );
}

/**
 * What may stand first instead of a member's name in `holder`'s list: a struct's or an enum's
 * associated type, and a trait's function too, whose fields are its only FieldDeclarations;
 * nothing in a variant's parameters.
 */
function memberWords(
  member: DeclaredField | Variant | FieldDeclaration,
  holder: SyntaxNode | undefined,
): readonly Word[] {
  if (member.kind === 'FieldDeclaration') {
    return ['type', ...startsOf(headForms.requirement)];
  }
  return holder?.kind === 'Variant' ? [] : ['type'];
}

/**
 * A method's receiver is the parameter named `self`, a name the language gives a role, like a word.
 */
const receiver: Candidate = { name: receiverParameter, subject: { kind: 'keyword' } };

/** The types a function declared in `holder` may be a static of. */
function staticOwners(cursor: Cursor, holder: SyntaxNode | undefined): readonly Candidate[] {
  if (holder?.kind === 'Module') {
    return visibleNames(
      cursor,
      (entity) => staticOwnerOf(entityType(cursor.checker, entity)) !== undefined,
    );
  }
  return holder?.kind === 'TraitDeclaration'
    ? visibleNames(cursor, (entity) => entity.kind === 'self')
    : [];
}
