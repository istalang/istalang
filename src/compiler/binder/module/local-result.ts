/**
 * Names binding can settle inside a single tree and sites left for linking, where the imports,
 * star imports and prelude are known.
 */

import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { Lambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { Identifier, QualifiedName } from '../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { VariantsEntity } from '../entities/types.ts';
import type { VariableEntity } from '../entities/variables.ts';
import type { LocalEntity, Miss } from './scope.ts';
import type { Visibility } from './visibility.ts';

/**
 * How a name is used: read as a value, named as a type, assigned to, or called. A called name that
 * no scope defines may still name functions argument-dependent lookup finds (§13.1), which only the
 * checker can tell, so it is no diagnostic here.
 */
export type Role = 'value' | 'type' | 'assignment' | 'callee';

/** A name no scope of its tree defines, resolved when the program is linked. */
export interface FreeName {
  readonly name: Identifier;
  readonly role: Role;
  readonly miss: Miss | undefined;
  /**
   * For a value or a callee, what it denotes if some enum of the program has a variant by its
   * name: a variant is a value, and one with fields a function too (§5.3).
   */
  readonly variants: VariantsEntity | undefined;
  /**
   * Whether it is `it` inside a block lambda, which may name the block's parameter (§6.5): the
   * checker decides, so linking leaves it unresolved where nothing outside declares it.
   */
  readonly mayBeImplicit: boolean;
}

/**
 * A qualified name whose head may be a module or an enum, and where it is written (`PathRole`). In
 * an expression, a part after an enum may also be a static function (`Color.default()`), which
 * only the checker can tell.
 */
export interface QualifiedPath {
  readonly parts: QualifiedName;
  readonly role: PathRole;
}

/**
 * Where a path is written, which says what may follow a part nothing qualifies: in an expression a
 * value's member, in a type an associated type (§5.2), naming a pattern's or literal's type
 * nothing.
 */
export type PathRole = 'expression' | 'type' | 'named';

/** What binding one tree produced. */
export interface LocalResult {
  readonly entities: ReadonlyMap<Identifier, LocalEntity>;
  /**
   * The variable each async function holds its own call in, when its name before a `.` reads it.
   */
  readonly ownCalls: ReadonlyMap<FunctionDeclaration | Lambda, VariableEntity>;
  /**
   * Names before a `.` that only linking can tell name functions, imported or the prelude's, which
   * then denote no call (`useBeforeMember`).
   */
  readonly linkedHeads: readonly Identifier[];
  readonly free: readonly FreeName[];
  /** Bare testing-pattern bindings with no intervening local declaration. */
  readonly patternBindings: readonly Identifier[];
  /** The names `is not` patterns bind, which they may not (../link/testing-patterns.ts). */
  readonly negatedBindings: readonly Identifier[];
  /**
   * Uses of what the module's top level declares or imports, which a `*` import's name of theirs
   * makes ambiguous (../link/top-level/star-imports.ts).
   */
  readonly topLevelUses: readonly Identifier[];
  readonly paths: readonly QualifiedPath[];
  readonly diagnostics: readonly Diagnostic<AnchoredSpan>[];
  readonly visibility: Visibility;
  /**
   * What a bare name denotes when it may be any variant so named: one entity per name per module.
   */
  readonly variantsNamed: (name: string) => VariantsEntity;
  /** Every entity the tree's scopes defined. */
  readonly defined: ReadonlySet<LocalEntity>;
}
