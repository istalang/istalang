/**
 * The frames lowering lays an entry's code out in (docs/arch/definition.md, "Frames"): what an
 * entry is lowered from, and what it is called, takes, captures and produces, for a function
 * instance's entry and for a nested function's.
 *
 * - An instance's entry reads its own body through the instance's substitution, and its prologue
 *   its defaults' body, checked apart (§5.2, §6.1); a nested function reads its owner's, or a
 *   constant's, the defaults' when its owner is them. These are the only rules of which body an
 *   entry reads.
 * - A function with no body of its own, a struct's or a variant's fields, a host extern or an
 *   extern called with defaults left out, has an entry built from its parameters once its prologue
 *   has computed them (built-entries.ts): giving what its function gives, a host extern's wrapper
 *   awaiting it first when its host fills a future.
 */

import type { CodeMode } from '../../../foundation/language/well-known/marks.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { NestedParameter } from '../../checker/check.ts';
import type { CheckedBody } from '../../checker/surface/body/checked-body.ts';
import type { Capture, NestedFunction } from '../../checker/surface/body/checked-function.ts';
import {
  type FunctionInstance,
  substitutionOf,
} from '../../checker/surface/calls/witness-closing/index.ts';
import { markOfFunction } from '../../checker/types/marks/function-marks.ts';
import type { Type } from '../../checker/types/type/index.ts';
import type { ContextConstantDeclaration } from '../../syntax/declarations/index.ts';
import { awaits } from '../../syntax/tokens/words/qualifiers.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import type { Lowering } from '../context.ts';
import type { DeclaredTypes } from '../declared-types.ts';
import type { BodyOwner, FieldPassStep, NestedInstance } from '../tables/instances/index.ts';
import type { EntryHeader } from '../tables/tables.ts';
import { entryModeOf } from './modes.ts';

/** What lowering an entry starts from: what owns its body, the body read through it, the tables. */
interface LoweredFunction extends Lowering {
  readonly owner: BodyOwner;
  readonly body: CheckedBody;
}

/** A body as lowering reads it: what owns it, and the body, which an entry built has none of. */
export interface BodyReading {
  readonly owner: BodyOwner;
  readonly body: CheckedBody | undefined;
}

/**
 * The frame an entry's code runs in: what it is called, what it takes, what it captures and what
 * it produces.
 */
export interface Frame {
  readonly header: EntryHeader;
  /** How its code waits: in its function's mark, or never (modes.ts). */
  readonly mode: CodeMode;
  /** Its written parameters, in the checker's order. */
  readonly parameters: readonly NestedParameter[];
  /** Its `__context` (§6.1), which its entry takes first (tables/entry-parameters.ts). */
  readonly context: NestedParameter | undefined;
  readonly captures: readonly Capture[];
  /**
   * What the entry runs: a top-level declaration, a nested function, or a context constant's
   * initializer (§7.1).
   */
  readonly function: NestedFunction | ContextConstantDeclaration;
  /** `T` for an async entry returning `Future<T>`. */
  readonly result: Type;
  /** The name a nested function calls itself by. */
  readonly self: Identifier | undefined;
}

/** The kind of `instance`'s code: its function's, as the instance's type arguments make it. */
function instanceKind({ checker, tables }: Lowering, instance: FunctionInstance): Type {
  return tables.declared.concreteIn(
    substitutionOf(instance),
    markOfFunction(checker, instance.declaration),
  );
}

/** What `instance`'s entry is lowered from; undefined for an instance with no body, an extern. */
export function loweredInstance(
  lowering: Lowering,
  instance: FunctionInstance,
): LoweredFunction | undefined {
  const owner = { kind: 'function', instance } as const;
  const body = lowering.tables.declared.bodyOf(owner);
  return body === undefined ? undefined : { ...lowering, owner, body };
}

/** What `instance`'s defaults are read as: by its prologue, through its substitution (§6.1). */
export function defaultsReading(declared: DeclaredTypes, instance: FunctionInstance): BodyReading {
  const owner = { kind: 'defaults', instance } as const;
  return { owner, body: declared.bodyOf(owner) };
}

/**
 * What a nested function of `owner` is lowered from: its owner's body, as the passes of the field
 * loops the owner is lowered in read it (§11.2).
 */
export function loweredNested(lowering: Lowering, owner: BodyOwner): LoweredFunction {
  const body = lowering.tables.declared.bodyOf(owner);
  if (body === undefined) {
    unreachable('A nested function has no checked body holding it.');
  }
  return { ...lowering, owner, body: passedBody(body, owner.passes ?? []) };
}

/** `body` as the passes `steps` name read it, outermost first (§11.2). */
export function passedBody(body: CheckedBody, steps: readonly FieldPassStep[]): CheckedBody {
  return steps.reduce(passBody, body);
}

/**
 * `body` as the pass `step` names reads it (§11.2): an instantiated body has one pass per field of the
 * struct it runs over, its own.
 */
function passBody(body: CheckedBody, step: FieldPassStep): CheckedBody {
  const own = body
    .passesOf(step.header)
    .find(({ visits }) => visits.kind === 'field' && visits.name === step.field);
  return own?.body ?? unreachable(`No pass of a field loop reads the field '${step.field}'.`);
}

/** The frame of a top-level function's instance, whose body `lowered` reads: every parameter. */
export function instanceFrame(lowered: LoweredFunction, instance: FunctionInstance): Frame {
  const { tables, body } = lowered;
  const { declaration } = instance;
  return {
    header: tables.entryHeader(instance),
    mode: entryModeOf(awaits(declaration.qualifiers), instanceKind(lowered, instance)),
    parameters: tables.declared.parametersOf(declaration, substitutionOf(instance)),
    context: tables.declared.contextParameterOf(declaration, substitutionOf(instance)),
    captures: [],
    function: declaration,
    result: body.result,
    self: undefined,
  };
}

/**
 * The frame of an entry built from `instance`'s parameters, with no body of its own, taking every
 * parameter: plain, giving what the function gives; or, when it awaits what it gives, `awaited`,
 * async.
 */
export function builtFrame(lowering: Lowering, instance: FunctionInstance, awaited?: Type): Frame {
  const { tables } = lowering;
  const { declaration } = instance;
  const substitution = substitutionOf(instance);
  return {
    header: tables.entryHeader(instance),
    mode: entryModeOf(awaited !== undefined, instanceKind(lowering, instance)),
    parameters: tables.declared.parametersOf(declaration, substitution),
    context: tables.declared.contextParameterOf(declaration, substitution),
    captures: [],
    function: declaration,
    result:
      awaited === undefined
        ? tables.declared.resultOf(declaration, substitution)
        : tables.declared.concreteIn(substitution, awaited),
    self: undefined,
  };
}

/**
 * The frame of a context constant's entry (§7.1): no parameters, giving the constant's value, ista
 * code that never waits (modes.ts).
 */
export function accessorFrame(
  lowering: Lowering,
  declaration: ContextConstantDeclaration,
  result: Type,
): Frame {
  return {
    header: lowering.tables.declarationHeader(declaration),
    mode: 'simple',
    parameters: [],
    context: undefined,
    captures: [],
    function: declaration,
    result,
    self: undefined,
  };
}

/** The frame of a nested function, as `lowered`'s body, its owner's, checked it. */
export function nestedFrame(lowered: LoweredFunction, nested: NestedInstance): Frame {
  const { node } = nested;
  const checked = lowered.body.functionOf(node);
  if (checked === undefined) {
    unreachable(`The function at ${node.span.from} was never checked.`);
  }
  const { result, parameters, context, captures, type } = checked;
  return {
    header: lowered.tables.nestedHeader(nested),
    mode: entryModeOf(awaits(node.qualifiers), type.mark),
    parameters,
    context,
    captures,
    function: node,
    result,
    self: node.name,
  };
}
