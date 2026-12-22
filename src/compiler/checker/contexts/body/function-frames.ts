/**
 * The functions a body is checked in, as the body contract names them (body-context.ts): the stack
 * of frames, innermost current, each with its result, its loops, what it captures, and for a block
 * lambda what its position made of it (§6.4, §6.5). constructs/closures/ implements them.
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { Return } from '../../../syntax/statements/index.ts';
import type { Loop } from '../../../syntax/statements/loops.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CheckedFunction, NestedFunction } from '../../surface/body/checked-function.ts';
import type { PropagationExit } from '../../surface/body/propagation.ts';
import type { Type } from '../../types/type/index.ts';
import type { BodyContext } from './body-context.ts';

/** The functions a body is checked in, innermost current (constructs/closures/functions.ts). */
export interface Functions {
  readonly current: FunctionFrame;
  /** The functions being checked, outermost first, as `within` takes them back. */
  readonly frames: readonly FunctionFrame[];
  /**
   * Runs `check` inside `frames` again, as a constraint scope checks what it postponed inside the
   * functions it was written in (wiring/body/scopes/constraint-scope/index.ts).
   */
  readonly within: <Result>(frames: readonly FunctionFrame[], check: () => Result) => Result;
  /** Runs `check` inside `scope`; while its type isn't known, using its own name is reported. */
  readonly inside: <Result>(scope: FunctionFrame, check: () => Result) => Result;
  /** Notes that `entity` is used where `name` is written, capturing it where it must be. */
  readonly noteUse: (context: BodyContext, name: Identifier, entity: VariableEntity) => void;
  /** The type of a local function or named lambda used by `name`, or the error after a report. */
  readonly typeOfFunction: (context: BodyContext, name: Identifier, entity: VariableEntity) => Type;
  readonly record: (node: NestedFunction, checked: CheckedFunction) => void;
  readonly checkedOf: (node: NestedFunction) => CheckedFunction | undefined;
}

/**
 * What `pick` finds in the nearest frame it finds anything in, innermost first, with the frames
 * around that one: a name lexical scoping resolves, nearest wins, such as a block's `it` (§6.5).
 */
export function nearestFrame<Found>(
  frames: readonly FunctionFrame[],
  pick: (frame: FunctionFrame) => Found | undefined,
): { readonly found: Found; readonly outer: readonly FunctionFrame[] } | undefined {
  for (const [index, frame] of [...frames.entries()].reverse()) {
    const found = pick(frame);
    if (found !== undefined) {
      return { found, outer: frames.slice(0, index) };
    }
  }
  return undefined;
}

/**
 * The frames of `frames` whose contexts a call in the innermost may take (§6.1): from the nearest
 * named function around it inward, a module's or a local one, whose context is the whole of what
 * its calls take; the lambdas inside that one read it past their own. All of them, outside any.
 */
export function providingFrames(frames: readonly FunctionFrame[]): readonly FunctionFrame[] {
  const named = frames.findLastIndex((frame) => frame.function?.kind === 'FunctionDeclaration');
  return frames.slice(Math.max(named, 0));
}

/** A variable a function captures, and where it first uses it. */
export interface CapturedUse {
  readonly entity: VariableEntity;
  readonly site: Identifier;
}

/**
 * One function being checked: the body's own, or a nested one
 * (constructs/closures/function-scope.ts).
 */
export interface FunctionFrame {
  /** The function checked: the body's own declaration, or a nested one; none for a value's body. */
  readonly function: NestedFunction | undefined;
  /**
   * What a nested function's text covers, header and body: the names declared there are its own.
   * None for the body's own function, every local name of which is its own.
   */
  readonly reach: AnchoredSpan | undefined;
  readonly isAsync: boolean;
  /** The mark of its code, which every function it calls must allow (proposal 8, Rule 2). */
  readonly codeMark: Type;
  /**
   * Whether its code depended on its mark: called or waited on something of a kind, or fixed a
   * function's mark by it. A plain lambda that didn't is of either kind (proposal 8, Rule 2).
   */
  readonly reliesOnMark: boolean;
  /** Notes that its code depends on its mark. */
  readonly relyOnMark: () => void;
  readonly returns: Returns;
  readonly enclosing: Enclosing;
  /** For a block lambda (§6.5), its `it` and how many parameters it takes; else none. */
  readonly block: BlockFrame | undefined;
  /** What its context provides the calls in it (§6.1); none where it provides nothing. */
  readonly provides: ProvidedContext | undefined;
  /** The variables the function captures, by the name each declares, in the order first used. */
  readonly captures: ReadonlyMap<Identifier, CapturedUse>;
  /** Notes that the function captures `entity`, used where `site` is written. */
  readonly capture: (entity: VariableEntity, site: Identifier) => void;
}

/**
 * One function's result: declared, or gathered from its `return`s (constructs/closures/returns.ts).
 */
export interface Returns {
  readonly declared: Type | undefined;
  /** Checks a `return` and what it returns: its value, or `Unit` for a bare one. */
  readonly check: (context: BodyContext, node: Return) => void;
  /** Checks the selected early exit of a postfix `?` against the function’s result (§12). */
  readonly propagate: (context: BodyContext, exit: PropagationExit, span: AnchoredSpan) => void;
}

/**
 * The loops around what one function checks
 * (constructs/closures/enclosing-scopes.ts).
 */
export interface Enclosing {
  /** Runs `check` inside the body of `scope`. */
  readonly inside: <Result>(scope: Loop, check: () => Result) => Result;
  /** The innermost loop around: what a `break` or `continue` with no label leaves. */
  readonly innermostLoop: Loop | undefined;
  /** The innermost scope around labelled `name`. */
  readonly labelled: (name: Identifier) => Loop | undefined;
}

/**
 * What a function's context provides the calls written in it (§6.1): the variable holding it, and
 * its type, which a block's position may still be inferring; each field it holds but `__caller`, a
 * hidden entry, which never provides (resolution/applying/context-provisions.ts). A function whose
 * context is inferred, in its provisional pass, has it `open`: any field nothing nearer provides is
 * one it needs, recorded with the calls in it to functions whose contexts are inferred too
 * (context-records.ts).
 */
export type ProvidedContext =
  | { readonly kind: 'known'; readonly holder: VariableEntity; readonly type: Type }
  | { readonly kind: 'open' };

/** What a block's position made of it: its `it`, where it takes one, and how many it takes. */
export interface BlockFrame {
  readonly implicit: VariableEntity | undefined;
  readonly arity: number;
}
