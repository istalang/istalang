/**
 * What a host may start, and how (§17.3; docs/arch/boundary.md). Every startable function of the
 * program's own modules gets a start entry, listed in the Definition under the key a host names
 * it by with the codec encoding its outcome; `main` is started through its own, so what a host
 * reads of any outcome is JSON by the function's declared result.
 *
 * - A whole build's starts (`startables`): the program's own non-generic functions and constant
 *   lambdas, and every function a constant holds, found over its form (`functionsIn`), never by a
 *   codec's walk, so a part a codec of its own writes hides none. A start is listed into the tables
 *   (`listStart`), their one list of starts, whatever lists it: a build's names, a constant, or a
 *   `runtime.keyOf` the worklist meets (../../flow/key-of-starts.ts).
 *
 * - Startable: a top-level function the rule of what a host may start admits
 *   (foundation/language/starts.ts), or a top-level constant holding a lambda, whose parameters can
 *   be read from JSON and whose outcome written; the rule reads both off their types (`shapeOf`),
 *   but for what a function declaration is itself. Ista code is startable too, a host calling it into
 *   a context (§17.3); its entry wraps it alike, the future it gives being ista's. A start's kind
 *   and whether it awaits are read off its type alike for both (`codeOf`), and whether it is ista
 *   decides both where it runs and its future's kind (`futureKindOf`).
 *   Anything else simply isn't startable.
 * - A start entry wraps the function (ir-first design, decision 7): it takes each argument as
 *   `Json` and decodes it, so JSON that doesn't fit fails the host's start before the function
 *   runs, and calls the function, giving what it gives: an async one's future, unawaited. The
 *   codec writing its outcome's type, listed beside it, is what the runtime calls the moment the
 *   outcome settles, as it does an instance's outcome encoder: a run ends when its root call
 *   returns, with no wait between that a callback readied meanwhile could run in (§18).
 */

import type { Register } from '../../../../definition/operands.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import type { CodeFunction } from '../../../../definition/tables/functions.ts';
import { isStartable, type StartShape } from '../../../../foundation/language/starts.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { Persistence } from '../../../../foundation/language/well-known/marks.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import {
  instanceOf,
  substitutionOf,
} from '../../../checker/surface/calls/witness-closing/index.ts';
import {
  type ConstantCode,
  functionsIn,
  lambdaRunBy,
} from '../../../checker/surface/declared/constant-form.ts';
import { noSubstitution, substitute } from '../../../checker/types/parts/substitution.ts';
import { kindType, persistenceOf } from '../../../checker/types/type/functions/code-kinds.ts';
import { awaitedOf, outcomeOf } from '../../../checker/types/type/functions/futures.ts';
import type { FunctionType, Type } from '../../../checker/types/type/index.ts';
import { programModule } from '../../../program/modules.ts';
import type { Program } from '../../../program/program.ts';
import {
  declaredStartShapeOf,
  declaresTypeParameters,
} from '../../../syntax/declarations/function-roles.ts';
import type { ConstantDeclaration, Declaration } from '../../../syntax/declarations/index.ts';
import { bodyOf, type SyntaxTree } from '../../../syntax/tree/index.ts';
import type { Invalid } from '../../../syntax/tree/node.ts';
import type { ClosedCall } from '../../calls/closed-calls.ts';
import { emitCall } from '../../calls/emit-call.ts';
import type { Lowering } from '../../context.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import { constantValue } from '../../tables/constants.ts';
import { type InstanceEntry, type StartTarget, startDeclarationOf } from '../../tables/entries.ts';
import { rootInstance } from '../../tables/instances/index.ts';
import { keyOf } from '../../tables/keys/extern-keys.ts';
import { SynthesizedCode } from '../index.ts';
import { outcomeCodecCall } from './codec-calls.ts';
import { jsonOf } from './host-externs.ts';
import { emitInbound, inboundOf } from './inbound.ts';

/** A function a host may start: what it is, the key it goes by, and its signature. */
export interface Startable {
  readonly target: StartTarget;
  readonly key: string;
  readonly parameters: readonly Type[];
  /** What it gives: `T` for an async function returning `Future<T>`. */
  readonly outcome: Type;
  /** Whether it is async, giving a future of its outcome. */
  readonly awaits: boolean;
  /** Its kind (§9.1), none when unmarked; ista code's future is ista's, called into a context. */
  readonly mark: Persistence | undefined;
  /** The codec writing its outcome, which the runtime calls the moment it settles. */
  readonly encoder: ClosedCall;
}

/**
 * Every function of the program's own modules a host may start with no type arguments named, in
 * module and source order: each one declaring no type parameter, each constant's lambda, and each
 * function a constant holds anywhere in its value, at the instance written there (§17.3). A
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
  { checker, tables }: Lowering,
  item: Declaration | Invalid,
  tree: SyntaxTree,
): readonly StartTarget[] {
  if (item.kind === 'VariableDeclaration') {
    const form = tables.declared.writtenConstantOf(item)?.form;
    const held = form === undefined ? [] : functionsIn(form);
    // A lambda only starts as a whole constant, which `item` itself is.
    return [item, ...held.flatMap((code) => startTargetOf(code, undefined) ?? [])];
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
  return [...program.modules.values()].flatMap(({ isStd, tree }) =>
    isStd === true ? [] : tree.root.items.map((item) => ({ item, tree })),
  );
}

/**
 * What a host starts to run `code`, a function value compile time computed: the function it names,
 * at the instance named, or the lambda of `whole`, the constant whose whole value it is; none for a
 * lambda that is only part of a value.
 */
export function startTargetOf(
  code: ConstantCode,
  whole: ConstantDeclaration | undefined,
): StartTarget | undefined {
  switch (code.kind) {
    case 'named':
      return { kind: 'instance', instance: instanceOf(code.call) };
    case 'lambda':
      return whole;
    case 'converted':
      return code.value.kind === 'function' ? startTargetOf(code.value.code, whole) : undefined;
    default: {
      const unhandled: never = code;
      return unhandled;
    }
  }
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
function functionStartable(
  { checker, tables }: Lowering,
  target: InstanceEntry,
): Startable | undefined {
  const { declaration, typeArguments } = target.instance;
  const substitution = substitutionOf(target.instance);
  const instantiated = (type: Type) => substitute(type, substitution, checker.typeRules);
  const written = tables.declared.writtenSignatureOf(declaration);
  const parameters = written.parameters.map((parameter) => ({
    ...parameter,
    type: instantiated(parameter.type),
  }));
  const result = instantiated(written.result);
  const code = codeOf(checker, instantiated(checker.kindOf(declaration)), result);
  const { tree } = programModule(checker.program, checker.moduleOf(declaration));
  const declared = declaredStartShapeOf(declaration, (each) => bodyOf(tree, each));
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

function lambdaStartable(
  { checker, tables }: Lowering,
  declaration: ConstantDeclaration,
): Startable | undefined {
  const type = tables.declared.writtenConstantOf(declaration)?.type;
  // A constant's lambda captures nothing, so it is sendable whatever function type holds it (§6.4).
  if (lambdaOf(tables, declaration) === undefined || type?.kind !== 'function') {
    return undefined;
  }
  const signature: FunctionType = type;
  const code = codeOf(checker, signature.mark, signature.result);
  if (!isStartable(shapeOf({ hasBody: true }, signature.parameters, code))) {
    return undefined;
  }
  return crossing(checker, {
    target: declaration,
    key: keyOf(checker, declaration, signature.parameters),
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
  declared: Pick<StartShape, 'hasBody'>,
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

/** A start's kind (§9.1), from the code kind its type is marked with, and whether it gives a future. */
function codeOf(
  checker: LoweringChecker,
  kind: Type,
  result: Type,
): Pick<Startable, 'mark' | 'awaits'> {
  return { mark: persistenceOf(kind), awaits: awaitedOf(checker, result) !== undefined };
}

/** The lambda a constant's function value runs; undefined for a named function or any other value. */
function lambdaOf(
  tables: Lowering['tables'],
  declaration: ConstantDeclaration,
): Extract<ConstantCode, { kind: 'lambda' }> | undefined {
  return lambdaRunBy(tables.declared.writtenConstantOf(declaration)?.form);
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
  const code = lambdaOf(tables, target) ?? unreachable('A startable constant holds a lambda.');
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
    return code.call(targetEntry(code, target), values, given);
  }
  const constant = tables.declared.constantOf(target);
  if (constant?.form?.kind !== 'function' || constant.type === undefined) {
    return unreachable('A startable constant holds no lambda.');
  }
  const closure = code.constant(constantValue(code, constant.form), constant.type);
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
  return target.kind === 'instance' ? target.instance.declaration.name.span : target.span;
}
