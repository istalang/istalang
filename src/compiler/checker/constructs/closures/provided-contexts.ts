/**
 * What a function's context provides the calls written in it (§6.1, proposal 24): the fields of its
 * hidden `__context`, read from the variable binding holds it in
 * (binder/entities/implicit-parameters.ts `contextEntity`). A call takes each field its callee's
 * context names from the nearest function around it providing that name
 * (applying/context-provisions.ts).
 *
 * A body's own function reads its context as its pass does (contexts/body/context-records.ts): its
 * solved one; or, in its provisional pass, its written clause, else an open frame, whose fields are
 * what its body needs. A provisional pass's `__context` is its written clause's, and none for one
 * inferred, so a body no inferred context mattered to is checked the same in either pass
 * (constructs/declarations/functions/functions.ts).
 */

import { callerParameter } from '../../../../foundation/language/well-known/index.ts';
import { contextEntity } from '../../../binder/entities/implicit-parameters.ts';
import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ContextTaker } from '../../../syntax/expressions/closures/unwritten-parameters.ts';
import type { BindFieldPattern } from '../../../syntax/patterns/structs.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import {
  type ContextReading,
  type ContextRecorder,
  readingOf,
} from '../../contexts/body/context-records.ts';
import type { ProvidedContext } from '../../contexts/body/function-frames.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { ContextParameter } from '../../surface/declared/parameters.ts';
import {
  callerType,
  contextParameter,
  writtenClauseContext,
} from '../../surface/declared/parameters.ts';
import { contextFieldsOf } from '../../types/fitting/fit/conversions/contexts.ts';
import { declareTargetsOf } from '../patterns/targets.ts';

/** What a function in `module` taking the context parameter `hidden` provides, if any. */
export function providedBy(
  module: ModuleId,
  hidden: Pick<ContextParameter, 'node' | 'type'> | undefined,
): ProvidedContext | undefined {
  return (
    hidden && {
      kind: 'known',
      holder: contextEntity(module, hidden.node.function),
      type: hidden.type,
    }
  );
}

/**
 * What `declaration`, in `module`, provides the calls in its body: its context as solved, or, in a
 * provisional pass, which `provisional` records, as declared, an inferred one open, needing what it
 * is asked for: recorded as the pass's own function's, or apart for a local function inferring its
 * own (contexts/body/context-records.ts).
 */
export function ownProvided(
  checker: Pick<CheckerContext, 'contextParameterOf' | 'declaredContextOf'>,
  module: ModuleId,
  declaration: FunctionDeclaration,
  provisional: ContextRecorder | undefined,
): ProvidedContext | undefined {
  if (provisional === undefined || checker.declaredContextOf(declaration)?.kind !== 'inferred') {
    const parameter = ownContextParameter(checker, module, declaration, readingOf(provisional));
    return providedBy(module, parameter);
  }
  const records = declaration.isLocal ? provisional.local(declaration) : provisional;
  return { kind: 'open', holder: contextEntity(module, declaration), records };
}

/** The `__context` `declaration`'s own body binds, as `reading` reads it (the banner). */
export function ownContextParameter(
  checker: Pick<CheckerContext, 'contextParameterOf' | 'declaredContextOf'>,
  module: ModuleId,
  declaration: FunctionDeclaration,
  reading: ContextReading,
): ContextParameter | undefined {
  if (reading === 'solved') {
    return checker.contextParameterOf(declaration);
  }
  const declared = checker.declaredContextOf(declaration);
  return declared?.kind === 'written'
    ? contextParameter(contextEntity(module, declaration).owner, declared.type)
    : undefined;
}

/**
 * Declares `declaration`'s own `__context`, `parameter`, in its body: its holder, and the names its
 * pattern binds of the fields `parameter` holds. A name it doesn't hold is `__caller` where the
 * body doesn't read it, or in a provisional pass, which reads it as a need
 * (contexts/body/context-records.ts): it is declared alone, of the type a read takes.
 */
export function declareOwnContext(
  context: BodyContext,
  declaration: FunctionDeclaration,
  parameter: ContextParameter | undefined,
): void {
  const holder = contextEntity(context.module, declaration).owner;
  const { pattern } = holder;
  if (parameter !== undefined) {
    context.variables.declareParameter(parameter);
  }
  if (pattern === undefined) {
    return;
  }
  const fields = parameter === undefined ? [] : contextFieldsOf(parameter.type);
  // Binding makes each entry bind a field bare (binder/entities/implicit-parameters.ts); a context
  // whose fields an instantiation decides holds none of them, and one of the error type any.
  const named = pattern.fields.filter((entry) => entry.kind === 'BindFieldPattern');
  const held = ({ field }: BindFieldPattern) =>
    fields === undefined
      ? parameter?.type.kind === 'error'
      : fields.some(({ name }) => name === field.text);
  if (parameter !== undefined) {
    declareTargetsOf(context, holder, [{ ...pattern, fields: named.filter(held) }], parameter.type);
  }
  for (const { field } of named.filter((entry) => !held(entry))) {
    context.variables.declare(field, callerType(context.checker));
  }
}

/**
 * Notes that `name`, a use of `entity`, reads `__caller` where it is the one a body's own function
 * binds: in a provisional pass, a need of the own frame (the banner), which the call gives itself.
 */
export function noteCallerRead(
  context: BodyContext,
  name: Identifier,
  entity: VariableEntity,
): void {
  const { provisional } = context;
  if (
    provisional !== undefined &&
    entity.owner.kind === 'UnwrittenParameter' &&
    entity.name.text === callerParameter
  ) {
    const origin = { span: name.span, callee: `'${callerParameter}'` };
    provisional.need({ name: callerParameter, type: callerType(context.checker), origin });
  }
}

/**
 * The `__context` of a lambda `taker`, in `module`, where its clause writes one; none where none
 * does, which leaves it to the type the lambda is expected as. A local function's is its own, as a
 * declared function's (`ownContextParameter`).
 */
export function clauseParameterOf(
  checker: CheckerContext,
  module: ModuleId,
  taker: ContextTaker,
): ContextParameter | undefined {
  const { using } = taker;
  return using === undefined
    ? undefined
    : contextParameter(
        contextEntity(module, taker).owner,
        writtenClauseContext(checker, module, using),
      );
}
