/**
 * What a host may start, and how (§17.3; docs/arch/boundary.md). Every startable function of the
 * program's own modules gets a start entry, listed in the Definition under the key a host names
 * it by with the codec encoding its outcome; `main` is started through its own, so what a host
 * reads of any outcome is JSON by the function's declared result.
 *
 * - A whole build's starts (`startables`): the program's own non-generic functions, and every
 *   function a constant holds, its lambdas included, found over its value (held-functions.ts),
 *   never by a codec's walk, so a part a codec of its own writes hides none. A start is listed into the tables
 *   (`listStart`), their one list of starts, whatever lists it: a build's names, a constant, or a
 *   `runtime.keyOf` the worklist meets (../../../flow/key-of-starts.ts).
 *
 * - Startable: a top-level function the rule of what a host may start admits
 *   (foundation/language/starts.ts), or a lambda a top-level constant holds, as its whole value or
 *   a part of it, whose parameters can be read from JSON and whose outcome written; the rule reads
 *   both off their types (`shapeOf`), but for what a function declaration is itself. Ista code is
 *   startable too, a host calling it into a context (§17.3); its entry wraps it alike, the future
 *   it gives being ista's. A start's mark and whether it awaits are read off its type alike for
 *   both (`codeOf`), and whether it is ista decides both where it runs and its future's kind
 *   (`futureKindOf`). Anything else simply isn't startable.
 * - A start entry wraps the function (ir-first design, decision 7): it takes each argument as
 *   `Json` and decodes it, so JSON that doesn't fit fails the host's start before the function
 *   runs, and calls the function, giving what it gives: an async one's future, unawaited. The
 *   codec writing its outcome's type, listed beside it, is what the runtime calls the moment the
 *   outcome settles, as it does an instance's outcome encoder: a run ends when its root call
 *   returns, with no wait between that a callback readied meanwhile could run in (§18).
 */

import type { Register } from '../../../../../definition/operands.ts';
import type { FunctionId } from '../../../../../definition/table-ids.ts';
import type { CodeFunction } from '../../../../../definition/tables/functions.ts';
import {
  hostGives,
  isStartable,
  type StartShape,
} from '../../../../../foundation/language/starts.ts';
import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { Persistence } from '../../../../../foundation/language/well-known/marks.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { substitutionOf } from '../../../../checker/surface/calls/witness-closing/index.ts';
import { lambdaRunBy } from '../../../../checker/surface/declared/constants/constant-form.ts';
import { noSubstitution, substitute } from '../../../../checker/types/parts/substitution.ts';
import { mentionsError } from '../../../../checker/types/parts/type-parts.ts';
import { kindType, persistenceOf } from '../../../../checker/types/type/functions/code-marks.ts';
import { awaitedOf, outcomeOf } from '../../../../checker/types/type/functions/futures.ts';
import type { Type } from '../../../../checker/types/type/index.ts';
import { noneType } from '../../../../checker/types/type/primitives.ts';
import { programModule } from '../../../../program/modules.ts';
import type { Program } from '../../../../program/program.ts';
import {
  declaredStartShapeOf,
  declaresTypeParameters,
} from '../../../../syntax/declarations/function-roles.ts';
import type { Declaration } from '../../../../syntax/declarations/index.ts';
import { bodyOf, type SyntaxTree } from '../../../../syntax/tree/index.ts';
import type { Invalid } from '../../../../syntax/tree/node.ts';
import { emitCall } from '../../../calls/call-instructions.ts';
import type { ClosedCall } from '../../../calls/closed-calls.ts';
import { withContext } from '../../../calls/contexts.ts';
import type { Lowering } from '../../../context.ts';
import type { LoweringChecker } from '../../../declared-types.ts';
import { constantValue } from '../../../tables/constants.ts';
import {
  type HeldLambda,
  type InstanceEntry,
  type StartTarget,
  startDeclarationOf,
} from '../../../tables/entries.ts';
import { rootInstance } from '../../../tables/instances/index.ts';
import { keyOf } from '../../../tables/keys/extern-keys.ts';
import { SynthesizedCode } from '../../index.ts';
import { outcomeCodecCall } from '../codec-calls.ts';
import { jsonOf } from '../host-externs.ts';
import { emitInbound, inboundOf } from '../inbound.ts';
import { heldStartsOf, holdsStarts } from './held-functions.ts';

/** A function a host may start: what it is, the key it goes by, and its signature. */
export interface Startable {
  readonly target: StartTarget;
  readonly key: string;
  readonly parameters: readonly Type[];
  /** What it gives: `T` for an async function returning `Future<T>`. */
  readonly outcome: Type;
  /** Whether it is async, giving a future of its outcome. */
  readonly awaits: boolean;
  /** Its mark (§9.1), none when unmarked; ista code's future is ista's, called into a context. */
  readonly mark: Persistence | undefined;
  /** The codec writing its outcome, which the runtime calls the moment it settles. */
  readonly encoder: ClosedCall;
}

/**
 * Every function of the program's own modules a host may start with no type arguments named, in
 * module and source order: each one declaring no type parameter, and each function a constant
 * holds anywhere in its value, a named one at the instance written there (§17.3). A
 * generic function starts at no other instance unless a host names it (`ista build --start`).
 */
export function startables(lowering: Lowering): readonly Startable[] {
  const { checker } = lowering;
  return ownItemsIn(checker.program).flatMap(({ item, tree }) =>
    ownTargetsOf(lowering, item, tree).flatMap((target) => {
      const startable = startableOf(lowering, target);
      return startable === undefined ? [] : [startable];
    }),
  );
}

/** What `item`, of a module whose tree is `tree`, starts as when no type argument is named. */
function ownTargetsOf(
  lowering: Lowering,
  item: Declaration | Invalid,
  tree: SyntaxTree,
): readonly StartTarget[] {
  const { checker } = lowering;
  if (item.kind === 'VariableDeclaration') {
    return heldStartsOf(lowering, item);
  }
  if (item.kind !== 'FunctionDeclaration' || declaresTypeParameters(item)) {
    return [];
  }
  const { hasBody } = declaredStartShapeOf(item, (declaration) => bodyOf(tree, declaration));
  return hasBody ? [{ kind: 'instance', instance: rootInstance(checker, item) }] : [];
}

/** Each top-level item of the program's own modules, with its module's tree, in source order. */
export function ownItemsIn(
  program: Program,
): readonly { readonly item: Declaration | Invalid; readonly tree: SyntaxTree }[] {
  return [...program.modules.values()].flatMap((module) =>
    holdsStarts(module) ? module.tree.root.items.map((item) => ({ item, tree: module.tree })) : [],
  );
}

/** `target` as a host would start it; undefined when it isn't startable. */
export function startableOf(lowering: Lowering, target: StartTarget): Startable | undefined {
  return target.kind === 'instance'
    ? functionStartable(lowering, target)
    : lambdaStartable(lowering, target);
}

/**
 * `target` started as its declaration writes its signature, its type parameters substituted: the
 * written types are those its key spells (lowering/tables/keys/extern-keys.ts).
 */
function functionStartable(lowering: Lowering, target: InstanceEntry): Startable | undefined {
  const { checker, tables } = lowering;
  const { declaration, typeArguments } = target.instance;
  const substitution = substitutionOf(target.instance);
  const instantiated = (type: Type) => substitute(type, substitution, checker.typeRules);
  const written = tables.declared.writtenSignatureOf(declaration);
  if (hasMistakenSignature(written.parameters, written.result)) {
    return undefined;
  }
  const parameters = written.parameters.map((parameter) => ({
    ...parameter,
    type: instantiated(parameter.type),
  }));
  const result = instantiated(written.result);
  const code = codeOf(checker, instantiated(checker.markOf(declaration)), result);
  const { tree } = programModule(checker.program, checker.moduleOf(declaration));
  const context = tables.declared.contextParameterOf(declaration, substitution)?.type;
  const declared = {
    ...declaredStartShapeOf(declaration, (each) => bodyOf(tree, each)),
    needsUngivenContext: needsUngiven(lowering, context),
  };
  if (!isStartable(shapeOf(declared, parameters, code))) {
    return undefined;
  }
  return crossing(checker, {
    target,
    key: keyOf(checker, declaration, parameters, typeArguments),
    parameters: parameters.map(({ type }) => type),
    outcome: code.awaits ? outcomeOf(checker, result) : result,
    ...code,
  });
}

/**
 * Whether a function of this signature holds a mistake there, which hides whether it is a start and
 * its key (unread-starts.ts).
 */
export function hasMistakenSignature(
  parameters: readonly { readonly type: Type }[],
  result: Type,
): boolean {
  return [result, ...parameters.map(({ type }) => type)].some(mentionsError);
}

/** A lambda a constant holds, started as the function type its place gives it. */
function lambdaStartable(lowering: Lowering, held: HeldLambda): Startable | undefined {
  const { checker } = lowering;
  // A constant's lambda captures nothing, so it is sendable whatever function type holds it (§6.4).
  const signature = held.type;
  if (hasMistakenSignature(signature.parameters, signature.result)) {
    return undefined;
  }
  const code = codeOf(checker, signature.mark, signature.result);
  const declared = {
    hasBody: true,
    needsUngivenContext: needsUngiven(lowering, signature.context),
  };
  if (!isStartable(shapeOf(declared, signature.parameters, code))) {
    return undefined;
  }
  return crossing(checker, {
    target: held,
    key: keyOf(checker, held, signature.parameters),
    parameters: signature.parameters.map(({ type: each }) => each),
    outcome: code.awaits ? outcomeOf(checker, signature.result) : signature.result,
    ...code,
  });
}

/**
 * The shape the rule of what a host may start reads (foundation/language/starts.ts): what the
 * declaration is, `declared`, and how its type takes `parameters` and what `code` it is.
 */
function shapeOf(
  declared: Pick<StartShape, 'hasBody' | 'needsUngivenContext'>,
  parameters: readonly { readonly passing: { readonly kind: string } }[],
  code: Pick<Startable, 'mark' | 'awaits'>,
): StartShape {
  return {
    ...declared,
    parameters: parameters.map(({ passing }) => ({ reference: passing.kind === 'reference' })),
    awaits: code.awaits,
    isIsta: code.mark === 'ista',
  };
}

/** Whether `context`, a start's, holds a field no host gives (foundation/language/starts.ts). */
function needsUngiven({ checker, tables }: Lowering, context: Type | undefined): boolean {
  if (context === undefined) {
    return false;
  }
  // A context an instantiation decides names fields no host knows.
  const fields = tables.declared.fieldsOf(context);
  const fitsNone = (type: Type) => checker.fitOf(noneType, type) !== undefined;
  return fields === undefined || fields.some((field) => !hostGives(field, fitsNone));
}

/** A start's mark (§9.1), from the mark its type gives its code, and whether it gives a future. */
function codeOf(
  checker: LoweringChecker,
  mark: Type,
  result: Type,
): Pick<Startable, 'mark' | 'awaits'> {
  return { mark: persistenceOf(mark), awaits: awaitedOf(checker, result) !== undefined };
}

/**
 * The entry a function value of `target` runs, which the start lists as its target: its
 * function's own, or its constant's lambda's.
 */
function targetEntry(lowering: Lowering, target: StartTarget): FunctionId {
  const { tables } = lowering;
  if (target.kind === 'instance') {
    return tables.index(target);
  }
  const code = lambdaRunBy(target.form) ?? unreachable('A held lambda runs a lambda.');
  return tables.index({ kind: 'nested', nested: { owner: code.owner, node: code.lambda } });
}

/** `signature` started when what it takes can be read from JSON and what it gives written. */
function crossing(
  checker: LoweringChecker,
  signature: Omit<Startable, 'encoder'>,
): Startable | undefined {
  const readable = signature.parameters.every(
    (type) => checker.json.codecOf(type, 'read') !== undefined,
  );
  const encoder = readable ? outcomeCodecCall(checker, signature.outcome) : undefined;
  return encoder === undefined ? undefined : { ...signature, encoder };
}

/** The kind of the future `startable` gives: ista code's is ista's, any other's live. */
function futureKindOf({ mark }: Pick<Startable, 'mark'>): Persistence {
  return mark === 'ista' ? 'ista' : 'live';
}

/** Where a host's call runs `startable` (§17.3): ista code in a context, any other as a run. */
function runsOf(startable: Pick<Startable, 'mark'>) {
  return futureKindOf(startable) === 'ista' ? ('context' as const) : ('run' as const);
}

/** Lists `startable` among what a host may start; the key it goes by. */
export function listStart(lowering: Lowering, startable: Startable): string {
  const { target, key, encoder } = startable;
  const entry = targetEntry(lowering, target);
  lowering.tables.startIndex(
    { kind: 'start', target },
    { key, encoder, entry, runs: runsOf(startable) },
  );
  return key;
}

/** The start entry of `startable`, wrapping it (the banner). */
export function startEntry(lowering: Lowering, startable: Startable): CodeFunction {
  const { checker, tables } = lowering;
  const { target, parameters, key, outcome } = startable;
  const json = jsonOf(checker);
  const header = tables.declarationHeader(startDeclarationOf(target));
  const future = checker.wellKnownType(wellKnown.future, [
    outcome,
    kindType(checker.typeRules, futureKindOf(startable)),
  ]);
  // A start's types are its instance's, every type parameter substituted already.
  const given = tables.declared.concreteIn(
    noSubstitution,
    startable.awaits ? (future ?? unreachable('The prelude has futures.')) : outcome,
  );
  const code = new SynthesizedCode(lowering, startSpanOf(target), {
    parameters: parameters.map(() => tables.types.reference(json)),
    result: tables.types.reference(given),
    mode: 'simple',
  });
  const values = parameters.map((type, index) => {
    const inbound = inboundOf(checker, undefined, type, {
      from: 'input',
      path: `${key} argument ${index + 1}`,
    });
    const argument = code.parameters[index] ?? unreachable(`No argument ${index} of a start.`);
    return emitInbound(code, argument, inbound, code.span);
  });
  code.return(calledTarget(code, target, { values, given }));
  return code.entry(header);
}

/** Calls `target` with `values`, giving a value of `given`: a function, or a constant's lambda. */
function calledTarget(
  code: SynthesizedCode,
  target: StartTarget,
  { values, given }: { readonly values: readonly Register[]; readonly given: Type },
): Register {
  const { tables } = code;
  if (target.kind === 'instance') {
    const { instance } = target;
    const hidden = tables.declared.contextParameterOf(
      instance.declaration,
      substitutionOf(instance),
    );
    // The host passes no caller and provides nothing (§6.1): its context is `none`s.
    const filling = { type: hidden?.type, span: code.span, caller: undefined };
    return withContext(code, filling, (laidOut) =>
      code.call(targetEntry(code, target), laidOut(values), given),
    );
  }
  // A place's type is as written; a value is laid out by its concrete type, as the whole
  // constant's always was (`constantOf`).
  const closure = code.constant(
    constantValue(code, target.form),
    tables.declared.concrete(target.type),
  );
  return emitCall(
    code,
    {
      span: code.span,
      callee: { kind: 'value', register: closure },
      arguments: values,
    },
    tables.types.reference(given),
  );
}

/** Where a start points: its function's or its constant's name. */
function startSpanOf(target: StartTarget) {
  return target.kind === 'instance' ? target.instance.declaration.name.span : target.constant.span;
}
