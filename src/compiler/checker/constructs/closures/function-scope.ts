/**
 * One function being checked within a body (§6.4): the body's own, or a lambda or local `fn`
 * nested in it. Each tracks its own result, loops, permission to await, code mark (proposal 8,
 * Rule 2), and use of variables from enclosing scopes (functions.ts).
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type {
  BlockFrame,
  CapturedUse,
  FunctionFrame,
} from '../../contexts/body/function-frames.ts';
import type { Capture, NestedFunction } from '../../surface/body/checked-function.ts';
import type { Type } from '../../types/type/index.ts';
import { EnclosingScopes } from './enclosing-scopes.ts';
import type { ReturnScope } from './returns.ts';

/** What is a function's own while checking it, beyond its node. */
interface FunctionOwn {
  readonly isAsync: boolean;
  readonly codeKind: Type;
  readonly returns: ReturnScope;
  /** What a nested function's text covers; none for the body's own function. */
  readonly reach?: AnchoredSpan | undefined;
  /** For a block lambda, what its position made of it (blocks.ts). */
  readonly block?: BlockFrame | undefined;
}

/** What a body's own code is checked as: the function it is, if any, whether it may wait, its kind. */
export interface OwnScope {
  readonly function: FunctionDeclaration | undefined;
  readonly isAsync: boolean;
  readonly codeKind: Type;
}

/** The scope of a body's own code, as `own` says it is checked (wiring/body/body-kinds.ts). */
export function rootScope(own: OwnScope, returns: ReturnScope): FunctionScope {
  const { isAsync, codeKind } = own;
  return new FunctionScope(own.function, { isAsync, codeKind, returns });
}

/** One function being checked: the body's own, or a nested one. */
export class FunctionScope implements FunctionFrame {
  readonly function: NestedFunction | undefined;
  readonly reach: AnchoredSpan | undefined;
  readonly isAsync: boolean;
  readonly codeKind: Type;
  readonly returns: ReturnScope;
  readonly enclosing: EnclosingScopes;
  readonly block: BlockFrame | undefined;
  readonly #captures = new Map<Identifier, CapturedUse>();
  #cleanups = 0;
  #reliesOnKind = false;

  constructor(checked: NestedFunction | undefined, own: FunctionOwn) {
    this.function = checked;
    this.reach = own.reach;
    this.isAsync = own.isAsync;
    this.codeKind = own.codeKind;
    this.returns = own.returns;
    this.enclosing = new EnclosingScopes();
    this.block = own.block;
  }

  get captures(): ReadonlyMap<Identifier, CapturedUse> {
    return this.#captures;
  }

  capture(entity: VariableEntity, site: Identifier): void {
    if (!this.#captures.has(entity.name)) {
      this.#captures.set(entity.name, { entity, site });
    }
  }

  get reliesOnKind(): boolean {
    return this.#reliesOnKind;
  }

  relyOnKind(): void {
    this.#reliesOnKind = true;
  }

  get inCleanup(): boolean {
    return this.#cleanups > 0;
  }

  cleanup<Result>(check: () => Result): Result {
    this.#cleanups += 1;
    try {
      return check();
    } finally {
      this.#cleanups -= 1;
    }
  }
}

/** What `scope` captured, in the order first used. */
export function capturesOf(context: BodyContext, scope: FunctionScope): readonly Capture[] {
  return [...scope.captures.values()].map(({ entity, site }) => ({
    entity,
    site,
    type: context.variables.typeOf(entity),
  }));
}
