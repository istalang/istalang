/**
 * How a function-table entry's key spells what it names (../entries.ts, ../tables.ts): the same in
 * every program holding it, never by a number one checker gives, so a key is predictable and an
 * entry lowered for one program is found by it in another (docs/arch/definition.md, "Names").
 *
 * - **A declaration** by its module's canonical name and its declared name, kept apart, never
 *   joined as its qualified name: a static `Approval.render` of `/pkg/main` and a function `render`
 *   of `/pkg/main.Approval` share the qualified name `/pkg/main.Approval.render`, yet are two
 *   functions. An overload with its position in the overload set it is among in its own module (a
 *   top-level function's, or a static's on its type; checker's `overloadsOf`), in source order,
 *   since its signature can hold types only an instantiation reduces, which no qualified spelling
 *   has. Two declarations spelling one key is an invariant failure: equal keys would silently make
 *   them one entry.
 * - **A type** by its table key (../keys/names.ts).
 * - **A node**, a lambda, a local function or a field loop's header, by its module's canonical
 *   name and where it starts there.
 *
 * A key spelling only what the std declares means one entry in every program over the same std.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { declaredNameOf } from '../../../checker/surface/qualified-names.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import { programModule } from '../../../program/modules.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type {
  ContextConstantDeclaration,
  ExternConstantDeclaration,
} from '../../../syntax/declarations/index.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import { type AnchoredSpan, spanIn } from '../../../syntax/tree/positions.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import { namesOnlyStd, tableKey } from '../keys/names.ts';
import { type BodyOwner, ownerModule } from './index.ts';

/** A declaration an entry's key names. */
type KeyedDeclaration =
  | FunctionDeclaration
  | VariableDeclaration
  | ExternConstantDeclaration
  | ContextConstantDeclaration;

/** How an entry's key spells what it names (the banner). */
export interface EntryKeys {
  readonly declaration: (declaration: KeyedDeclaration) => string;
  readonly type: (type: Type) => string;
  /** A node standing at `span` in the module declaring `within`. */
  readonly node: (span: AnchoredSpan, within: BodyOwner) => string;
}

/** The entry keys of `checker`'s program. */
export function entryKeysOf(checker: LoweringChecker): EntryKeys {
  return memo(keysByProgram, checker, () => {
    const declarations = new WeakMap<KeyedDeclaration, string>();
    const spelledBy = new Map<string, KeyedDeclaration>();
    return {
      declaration: (declaration) =>
        memo(declarations, declaration, () => {
          const key = declarationKey(checker, declaration);
          const earlier = memo(spelledBy, key, () => declaration);
          return earlier === declaration
            ? key
            : unreachable(`Two declarations are keyed alike as ${key}.`);
        }),
      type: (type) => tableKey(checker, type),
      node: (span, within) => {
        const { tree, id } = programModule(checker.program, ownerModule(checker, within));
        return `${id}@${spanIn(tree, span).start}`;
      },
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
  const inStd = (within: KeyedDeclaration) => {
    onlyStd &&= checker.isStd(checker.moduleOf(within));
  };
  spell({
    declaration: (declaration) => {
      inStd(declaration);
      return keys.declaration(declaration);
    },
    type: (type) => {
      onlyStd &&= namesOnlyStd(checker, type);
      return keys.type(type);
    },
    node: (span, within) => {
      onlyStd &&= checker.isStd(ownerModule(checker, within));
      return keys.node(span, within);
    },
  });
  return onlyStd;
}

function declarationKey(checker: LoweringChecker, declaration: KeyedDeclaration): string {
  const { module, name: declared } = declaredNameOf(checker, declaration);
  const name = JSON.stringify([module, declared]);
  if (declaration.kind !== 'FunctionDeclaration') {
    return name;
  }
  const overloads = checker.overloadsOf(declaration);
  const at = overloads.indexOf(declaration);
  if (at < 0) {
    return unreachable(`${name} is lowered outside its own overload set.`);
  }
  return overloads.length > 1 ? `${name}/${at}` : name;
}
