/**
 * What later phases ask of durable keys (docs/arch/architecture.md, "Persisted indexes have
 * durable keys"), which the checker owns (rules/durable-keys/): one spelling of what a program
 * keeps across builds, read by callers' keys (§6.1), lowering's entry keys and its table keys.
 */

import type { ModuleId } from '../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type {
  ContextConstantDeclaration,
  ExternConstantDeclaration,
} from '../../syntax/declarations/index.ts';
import type { Lambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { FieldLoopHeader } from '../../syntax/expressions/collections.ts';
import type { Annotation } from '../../syntax/items.ts';
import type { VariableDeclaration } from '../../syntax/statements/index.ts';
import type { SyntaxNode } from '../../syntax/tree/index.ts';
import type { NodeOf } from '../../syntax/tree/node.ts';
import type { IdentitySpelling } from '../types/identity/type-keys/structure.ts';
import type { Type } from '../types/type/index.ts';
import type { CheckedBody } from './body/checked-body.ts';

/** A declaration an entry's key names. */
export type KeyedDeclaration =
  | FunctionDeclaration
  | VariableDeclaration
  | ExternConstantDeclaration
  | ContextConstantDeclaration;

/** A function's written code, as one of its instances runs it. */
export interface WrittenCode {
  readonly module: ModuleId;
  /** What it runs: a function, a lambda, or a context constant, whose initializer it is. */
  readonly node: FunctionDeclaration | Lambda | ContextConstantDeclaration;
  /** The bodies its code was checked in, as the instance reads them: its own, and its defaults'. */
  readonly bodies: readonly CheckedBody[];
  readonly typeArguments: readonly Type[];
}

export interface DurableKeyQueries {
  /**
   * What `code`'s fingerprint covers, spelled part by part: its own code, the types it reaches and
   * the functions it calls (rules/durable-keys/fingerprinted-code.ts). Equal for unchanged code.
   */
  readonly fingerprinted: (code: WrittenCode) => readonly string[];
  /**
   * The key, spelled, of the caller a call at `site` of `module` passes, the function holding it;
   * none where nothing keys that caller, as where siblings tie (§6.1).
   */
  readonly callerAt: (module: ModuleId, site: NodeOf<string>) => string | undefined;
  /**
   * A declaration's key: its module's canonical name and its own, kept apart, and a function's
   * parameters' types; an overload tied with another on them, its ordinal among the tied.
   */
  readonly declaration: (declaration: KeyedDeclaration) => string;
  /**
   * A lambda's or local function's key: its parent's, then its type, or its code where a sibling
   * shares the type, or its ordinal among the siblings tied on both.
   */
  readonly nested: (module: ModuleId, nested: Lambda | FunctionDeclaration) => string;
  /** An annotation's key: what it annotates, then its code, or its ordinal among those alike. */
  readonly annotation: (module: ModuleId, annotation: Annotation) => string;
  /**
   * A field loop's ordinal among the field loops under `owner`, the declaration or annotation
   * whose body holds it, in source order.
   */
  readonly fieldLoop: (module: ModuleId, owner: SyntaxNode, header: FieldLoopHeader) => number;
  /**
   * The written node `node` stands for, which a position is spelled from: itself where written, or,
   * for a node a desugaring built, the written node with its span under its sugar, else the sugar,
   * and its part in the sugar's core and kind, which tell apart nodes built for one written node.
   */
  readonly written: (node: NodeOf<string>) => {
    readonly at: NodeOf<string>;
    readonly part: string | undefined;
  };
  /** A closed type's table key: its structure, each identity spelled by `identities`. */
  readonly type: (type: Type) => string;
  /** How a table key spells each identity, none still open: a declared type by its qualified name. */
  readonly identities: IdentitySpelling;
}
