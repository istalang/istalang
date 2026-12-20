/**
 * Externs a host implements (§17.2, §17.3; docs/arch/boundary.md). A program calls each through a
 * compiled wrapper, the entry its instance is numbered by, so the host's native sees only JSON:
 *
 * - The wrapper encodes every argument, calls the native entry, and decodes what comes back, each
 *   by its declared type's codec, closed within the wrapper's instance (codec-calls.ts). A
 *   result that doesn't fit is a bug in the host, so it panics the code calling it, and so is
 *   what a future the host resolves gives, which is awaited first, so the wrapper of an extern
 *   returning `Future<T>` is async and gives `T`. The wrapper is the
 *   extern's one code entry, so it begins with the prologue computing the defaults a call leaves
 *   out (functions/built-entries.ts `hostExternEntry`), and a trace names the extern once.
 * - The native entry is the extern as declared, bound by its declared key, with JSON for every
 *   parameter and result, so every instantiation of a generic extern shares one native.
 * - Reading an extern constant is a call to its own wrapper, which decodes the native's value the
 *   same way; the runtime reads the native once per instance (§17.2).
 * - A failure names its path from the extern's qualified name: `/pkg/purchase.chargeCard.receipt`.
 */

import { keyTypeText } from '../../../../definition/keys/extern-key.ts';
import type { Register } from '../../../../definition/operands.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import type { CodeFunction, FunctionDefinition } from '../../../../definition/tables/functions.ts';
import type { TypeReference } from '../../../../definition/tables/types.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { hostFutureFunction } from '../../../../foundation/language/well-known/waits.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import {
  type FunctionInstance,
  substitutionOf,
} from '../../../checker/surface/calls/witness-closing/index.ts';
import { qualifiedNameOf } from '../../../checker/surface/qualified-names.ts';
import type { AwaitedType } from '../../../checker/types/type/functions/futures.ts';
import { awaitedOf, futureOf } from '../../../checker/types/type/functions/futures.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import { entityType } from '../../../checker/types/written/names/named-types.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ExternConstantDeclaration } from '../../../syntax/declarations/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { emitCall } from '../../calls/call-instructions.ts';
import { emitFunctionCall } from '../../calls/emit-call.ts';
import type { CodeContext, Lowering } from '../../context.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import { awaitFuture } from '../../flow/waits/prelude.ts';
import type { HostExternDeclaration } from '../../tables/entries.ts';
import { rootInstance } from '../../tables/instances/index.ts';
import { keyOf, keyType } from '../../tables/keys/extern-keys.ts';
import { SynthesizedCode } from '../index.ts';
import { codecCall } from './codec-calls.ts';
import { emitInbound, inboundOf } from './inbound.ts';

/**
 * A wrapper's call to a host native, and how it reads what the native gives: its types as
 * declared, whose codecs are closed `within` the extern's instance.
 */
interface HostCall {
  readonly within: FunctionInstance | undefined;
  readonly native: FunctionId;
  readonly parameters: readonly Type[];
  readonly result: Type;
  /**
   * What the extern's future gives, and its kind, in its instance, when the native gives a future to
   * fill.
   */
  readonly awaited: AwaitedType | undefined;
  readonly path: string;
}

/** The call the wrapper of an instance of a host extern function makes to its native. */
export function hostCallOf(lowering: Lowering, instance: FunctionInstance): HostCall {
  const { checker, tables } = lowering;
  const { declaration } = instance;
  const written = tables.declared.writtenSignatureOf(declaration);
  return {
    within: instance,
    native: tables.index({ kind: 'hostNative', declaration }),
    parameters: written.parameters.map(({ type }) => type),
    result: written.result,
    awaited: awaitedOf(checker, tables.declared.resultOf(declaration, substitutionOf(instance))),
    path: qualifiedNameOf(checker, declaration),
  };
}

/**
 * The entry reading a host's extern constant of type `type`: read from the host once per instance,
 * then kept as the instance's, across its commits (§17.2), as a context constant is (§7.1).
 */
export function hostConstantEntry(
  lowering: Lowering,
  declaration: ExternConstantDeclaration,
  type: Type,
): CodeFunction {
  const { checker, tables } = lowering;
  // `type` is as declared, the host's identity and the codec's choice; it lays out concrete.
  const laidOut = tables.types.reference(tables.declared.concrete(type));
  const code = new SynthesizedCode(lowering, declaration.name.span, {
    parameters: [],
    result: laidOut,
    mode: 'simple',
  });
  const header = tables.declarationHeader(declaration);
  const { span } = code;
  const name = `extern ${header.name}`;
  const value = code.code.allocate(laidOut);
  const kept = code.code.newLabel();
  code.code.contextConstant(value, name, kept, span);
  const native = code.call(
    tables.index({ kind: 'constantNative', declaration, type }),
    [],
    jsonOf(checker),
  );
  const inbound = inboundOf(checker, undefined, type, {
    from: 'result',
    path: header.name,
  });
  const read = emitInbound(code, native, inbound, span);
  const taken = code.code.take(read, span);
  code.code.letGo([value], span);
  code.code.emit({ kind: 'move', span, dst: value, src: taken });
  code.code.emit({ kind: 'makeContextConstant', span, name, value });
  code.code.place(kept);
  code.return(value);
  return code.entry(header);
}

/**
 * The extern function a host implements, as its native sees it: JSON in and out, bound by its key,
 * and held to its declared type across deploys.
 */
export function hostNativeEntry(
  lowering: Lowering,
  declaration: FunctionDeclaration,
): FunctionDefinition {
  const { checker } = lowering;
  const native = nativeParts(lowering, declaration);
  const { result, parameters } = lowering.tables.declared.writtenSignatureOf(declaration);
  const awaited = awaitedOf(checker, result);
  return {
    ...native.header,
    key: keyOf(checker, declaration, parameters),
    host: { declaredType: keyTypeText(keyType(checker, result)) },
    constant: false,
    parameters: [
      ...native.jsons(parameters.length),
      ...(awaited === undefined ? [] : [{ type: native.filling(awaited) }]),
    ],
    result: awaited === undefined ? native.json : { kind: 'primitive', name: 'Unit' },
  };
}

/** The extern constant a host implements, declared of type `type`, as its native sees it. */
export function constantNativeEntry(
  lowering: Lowering,
  declaration: ExternConstantDeclaration,
  type: Type,
): FunctionDefinition {
  const { checker } = lowering;
  const native = nativeParts(lowering, declaration);
  return {
    ...native.header,
    key: qualifiedNameOf(checker, declaration),
    host: { declaredType: keyTypeText(keyType(checker, type)) },
    constant: true,
    parameters: [],
    result: native.json,
  };
}

/**
 * `Json`, what crosses to a host. It is a recursive alias (§4.6), so it is the type its entity
 * names, not a nominal one.
 */
export function jsonOf(checker: LoweringChecker): Type {
  const jsonType = entityType(checker, checker.wellKnownEntity(wellKnown.json));
  if (jsonType === undefined) {
    unreachable('A host extern was lowered in a program without the json module.');
  }
  return jsonType;
}

/** What every native of `declaration` is made of: its header, and JSON for what crosses. */
function nativeParts(lowering: Lowering, declaration: HostExternDeclaration) {
  const { checker, tables } = lowering;
  const jsonType = jsonOf(checker);
  const json = tables.types.reference(jsonType);
  return {
    header: {
      kind: 'extern' as const,
      ...tables.declarationHeader(declaration),
    },
    json,
    /** `count` parameters, each JSON. */
    jsons: (count: number) => Array.from({ length: count }, () => ({ type: json })),
    /** The pending future, of `awaited`'s kind, the host fills with JSON. */
    filling: (awaited: AwaitedType): TypeReference =>
      tables.types.reference(futureOf(checker, jsonType, awaited.mode)),
  };
}

/**
 * Writes the wrapper's `call` at `span`: `parameters` encoded, the native called, and what comes
 * back decoded, a future the host fills awaited first; the register of what the wrapper gives.
 */
export function writeHostCall(
  context: CodeContext,
  call: HostCall,
  parameters: readonly Register[],
  span: AnchoredSpan,
): Register {
  const { checker, tables, code } = context;
  const { within, awaited, path } = call;
  const json = jsonOf(checker);
  const encoded = call.parameters.map((type, index) =>
    emitFunctionCall(context, {
      span,
      call: codecCall(checker, within, type, 'write'),
      arguments: [parameters[index] ?? unreachable(`No parameter ${index}.`)],
    }),
  );
  if (awaited === undefined) {
    const native = emitCall(
      context,
      { span, callee: call.native, arguments: encoded },
      tables.types.reference(json),
    );
    const inbound = inboundOf(checker, within, call.result, { from: 'result', path });
    return emitInbound(context, native, inbound, span);
  }
  const futureType = futureOf(checker, json, awaited.mode);
  const [declaration] = checker.languageFunctions('prelude', hostFutureFunction);
  if (declaration === undefined) {
    return unreachable(`The prelude declares no '${hostFutureFunction}'.`);
  }
  const instance = rootInstance(checker, declaration, [json, awaited.mode]);
  const unit = { kind: 'primitive', name: 'Unit' } as const;
  const future = emitCall(
    context,
    { span, callee: tables.index({ kind: 'instance', instance }), arguments: [] },
    tables.types.reference(futureType),
  );
  code.pin(future);
  code.letGo(
    [emitCall(context, { span, callee: call.native, arguments: [...encoded, future] }, unit)],
    span,
  );
  const filled = awaitFuture(
    context,
    { future, type: futureType, mode: context.waitingMode() },
    span,
  );
  code.letGo([future], span);
  return emitInbound(
    context,
    filled,
    inboundOf(checker, within, awaited.value, { from: 'result', path }),
    span,
  );
}
