/**
 * How a function-table entry's key spells what it names (../entries.ts, ../tables.ts): through the
 * checker's durable keys (checker/rules/durable-keys/), the same in every program holding it and
 * across edits elsewhere, never by a number one checker gives or a place in the text, so a key is
 * predictable and an entry lowered for one program is found by it in another
 * (docs/arch/definition.md, "Names").
 *
 * - **A declaration** by its module's canonical name and its own, kept apart, and a function's
 *   parameters' types; overloads tied on those by their ordinal among the tied. Two declarations
 *   spelling one key is an invariant failure: equal keys would silently make them one entry.
 * - **A type** by its table key.
 * - **A lambda or local function** by its parent's key and what tells it from its siblings, an
 *   **annotation** by what it annotates and its code, a **field loop** by its ordinal among its
 *   declaration's: each in the module of the body owner it is lowered within.
 *
 * A key spelling only what the std declares means one entry in every program over the same std.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { KeyedDeclaration } from '../../../checker/surface/durable-keys.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { FieldLoopHeader } from '../../../syntax/expressions/collections.ts';
import type { Annotation } from '../../../syntax/items.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import { namesOnlyStd } from '../keys/names.ts';
import { type BodyOwner, ownerModule } from './index.ts';

/** How an entry's key spells what it names (the banner). */
export interface EntryKeys {
  readonly declaration: (declaration: KeyedDeclaration) => string;
  readonly type: (type: Type) => string;
  /** A lambda or local function, in the module of the body owner it is lowered `within`. */
  readonly nested: (nested: Lambda | FunctionDeclaration, within: BodyOwner) => string;
  readonly annotation: (annotation: Annotation, within: BodyOwner) => string;
  /** A field loop's ordinal among its declaration's. */
  readonly fieldLoop: (header: FieldLoopHeader, within: BodyOwner) => number;
}

/** The entry keys of `checker`'s program. */
export function entryKeysOf(checker: LoweringChecker): EntryKeys {
  return memo(keysByProgram, checker, () => {
    const declarations = new WeakMap<KeyedDeclaration, string>();
    const spelledBy = new Map<string, KeyedDeclaration>();
    const { keys } = checker;
    return {
      declaration: (declaration) =>
        memo(declarations, declaration, () => {
          const key = keys.declaration(declaration);
          const earlier = memo(spelledBy, key, () => declaration);
          return earlier === declaration
            ? key
            : unreachable(`Two declarations are keyed alike as ${key}.`);
        }),
      type: (type) => keys.type(type),
      nested: (nested, within) => keys.nested(ownerModule(checker, within), nested),
      annotation: (annotation, within) => keys.annotation(ownerModule(checker, within), annotation),
      fieldLoop: (header, within) => keys.fieldLoop(ownerModule(checker, within), header),
    };
  });
}

const keysByProgram = new WeakMap<LoweringChecker, EntryKeys>();

/**
 * Whether the key `spell` spells with an entry's keys names only the std's declarations and types
 * (`namesOnlyStd`), and nodes only in its modules.
 */
export function spellsOnlyStd(
  checker: LoweringChecker,
  spell: (keys: EntryKeys) => string,
): boolean {
  const keys = entryKeysOf(checker);
  let onlyStd = true;
  const inStd = (within: BodyOwner) => {
    onlyStd &&= checker.isStd(ownerModule(checker, within));
  };
  spell({
    declaration: (declaration) => {
      onlyStd &&= checker.isStd(checker.moduleOf(declaration));
      return keys.declaration(declaration);
    },
    type: (type) => {
      onlyStd &&= namesOnlyStd(checker, type);
      return keys.type(type);
    },
    nested: (nested, within) => {
      inStd(within);
      return keys.nested(nested, within);
    },
    annotation: (annotation, within) => {
      inStd(within);
      return keys.annotation(annotation, within);
    },
    fieldLoop: (header, within) => {
      inStd(within);
      return keys.fieldLoop(header, within);
    },
  });
  return onlyStd;
}
