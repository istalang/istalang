/**
 * What a function type's kind slot holds (proposal 8, Rules 1–4), its one representation: the
 * printer and function types sit beneath the marks of code (../../marks/), so the kinds are built
 * and read here alone, and every other module asks these questions of them rather than reading the
 * type. A kind is today a literal of the prelude's `Mark`: `"simple"`, the kind of unmarked code,
 * or one of the two kinds; anything else is a kind variable.
 */

import {
  type CodeMode,
  codeModes,
  type Persistence,
} from '../../../../../foundation/language/well-known/marks.ts';
import type { Type } from '../index.ts';
import { literalType } from '../literals.ts';

/** The kind of unmarked code and function types (proposal 8, Rule 2). */
export const simpleKind: Type = literalType('simple');

/** The kind `persistence`, one of the two, as a type. */
export function kindType(persistence: Persistence): Type {
  return literalType(persistence);
}

/** Whether `kind` is the simple kind, which code of every kind may call. */
export function isSimpleKind(kind: Type): boolean {
  return concreteModeOf(kind) === 'simple';
}

/** Which of the two kinds `kind` is; undefined for the simple kind, or a kind variable. */
export function persistenceOf(kind: Type): Persistence | undefined {
  const mode = concreteModeOf(kind);
  return mode === 'simple' ? undefined : mode;
}

/** Whether `kind` is concrete: simple or one of the two, no kind variable. */
export function isConcreteKind(kind: Type): boolean {
  return concreteModeOf(kind) !== undefined;
}

/** The mode code of kind `kind` runs in; undefined for a kind variable. */
export function concreteModeOf(kind: Type): CodeMode | undefined {
  return codeModes.find((mode) => kind.kind === 'literal' && kind.value === mode);
}
