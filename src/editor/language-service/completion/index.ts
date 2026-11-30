/**
 * What an editor offers to complete the name a cursor is on, or is about to start. A request is
 * answered in three steps, each with one home:
 * - the place the cursor is in, decided once (place.ts);
 * - what may be written there, by that place's provider, one per kind of place (`offers`);
 * - how each candidate shows, ranks and inserts (presentation/present.ts), replacing the text from
 *   where its place says what is being written starts (`textStarts`) up to the cursor.
 *
 * A request made by typing a trigger character is answered only at the places it opens
 * (triggers.ts). The editor filters by what has been typed, so every candidate is offered whatever
 * the prefix.
 */

import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import type { Program } from '../../../compiler/program/program.ts';
import { type Handlers, handlerOf } from '../../../foundation/structures/kind-table.ts';
import { lineStartAt } from '../../../foundation/text/line-map.ts';
import type { Span } from '../../../foundation/text/span.ts';
import { checkedModule } from '../reading/checked-module.ts';
import type { Candidate } from './candidate.ts';
import { type Cursor, cursorAt, writingStart } from './cursor.ts';
import { type Place, placeAt } from './place.ts';
import { offerAnnotation } from './places/annotation.ts';
import { offerCallArgument } from './places/call-argument.ts';
import { offerDeclaredName } from './places/declared-name.ts';
import { offerGrammar } from './places/grammar/index.ts';
import { importTextStart, offerImport } from './places/imports/import.ts';
import { offerLiteralFields } from './places/literal-field.ts';
import { offerMembers } from './places/member.ts';
import { offerPattern } from './places/patterns/pattern.ts';
import { offerPatternFields } from './places/patterns/pattern-field.ts';
import { offerStringText, stringTextStart } from './places/string-text.ts';
import { offerType } from './places/type.ts';
import type { Completion } from './presentation/item.ts';
import { present } from './presentation/present.ts';
import { placesOpenedAt } from './triggers.ts';

/** What a request says beyond where it stands. */
interface CompletionRequest {
  /** The character whose typing asked; absent when the editor invoked completion. */
  readonly trigger?: string;
  /** The std modules the app ships, which an import may name; none when absent. */
  readonly stdModules?: readonly string[];
}

/** The completions offered at a cursor, and the text before it each, accepted, is written over. */
interface CompletionList {
  readonly items: readonly Completion[];
  /** What the place says is being written, up to the cursor, on its line. */
  readonly replaces: Span;
}

/** The completions for the name at `offset` of `module`. */
export function completionsAt(
  program: Program,
  module: ModuleId,
  offset: number,
  { trigger, stdModules = [] }: CompletionRequest = {},
): CompletionList {
  const none = { items: [], replaces: { start: offset, end: offset } };
  const checked = checkedModule(program, module);
  if (checked === undefined) {
    return none;
  }
  const cursor = cursorAt(checked, offset, trigger, stdModules);
  const opens = placesOpenedAt(cursor);
  if (opens === undefined) {
    return none;
  }
  const place = placeAt(cursor);
  // Typed, as Biome infers a call of the narrowed `opens` as never truthy.
  const opened: boolean = opens(place);
  if (!opened) {
    return none;
  }
  // An editor's completion edits the cursor's line alone, as a raw String's text may span lines.
  const lineStart = lineStartAt(checked.tree.source.text, offset);
  return {
    items: present(cursor, place, handlerOf(offers, place)(cursor, place)),
    replaces: {
      start: Math.max(handlerOf(textStarts, place)(cursor, place), lineStart),
      end: offset,
    },
  };
}

/** What may be written at each kind of place; each kind's provider but `nothing`'s lives in places/. */
const offers: Handlers<Cursor, Place, [], readonly Candidate[]> = {
  member: offerMembers,
  literalField: offerLiteralFields,
  // A comment, or the text of a string or a number, holds no code, so no list opens there.
  nothing: () => [],
  grammar: offerGrammar,
  stringText: offerStringText,
  type: offerType,
  declaredName: offerDeclaredName,
  callArgument: offerCallArgument,
  pattern: offerPattern,
  patternField: offerPatternFields,
  import: offerImport,
  annotation: offerAnnotation,
};

/**
 * Where the text an accepted item replaces starts at each kind of place: the name being written,
 * or, inside a String literal, the part of its text an item writes whole, which the editor's word,
 * stopping at a `-` or a `.`, needn't be.
 */
const textStarts: Handlers<Cursor, Place, [], number> = {
  member: writingStart,
  literalField: writingStart,
  nothing: writingStart,
  grammar: writingStart,
  stringText: stringTextStart,
  type: writingStart,
  declaredName: writingStart,
  callArgument: writingStart,
  pattern: writingStart,
  patternField: writingStart,
  import: importTextStart,
  annotation: writingStart,
};
