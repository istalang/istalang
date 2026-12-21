/**
 * What a constant's call reaches, checked before the call runs (orm-foundations design §2): the
 * build lowers the instance called and everything it reaches, which lowering does only for code
 * checked with no error, every constant it reads computed.
 *
 * - The reach is each function's code, its calls (`reachedCalls`, the expansion rule's: written,
 *   made with witnesses, named as values, and those its types' entries make), and each top-level
 *   constant its code names, whose value is read, and in turn that constant's initializer, whose
 *   lambdas lowering lowers, by the calls it makes and the constants it names. It is walked at the
 *   grain of functions and constants, never modules: a constant calling a function declared beside
 *   it reads nothing of itself.
 * - Generic functions are walked as checked: what an instantiation reaches is among what its
 *   generic code reaches, a requirement's call among the witnesses passed to it.
 * - A reach reading back the constant computing it, through any of its constants' values, lies on
 *   a cycle, which the constants' table reports (5027): an entry on a cycle answers its stand-in,
 *   so the call doesn't run.
 * - A reach whose checking reported an error doesn't run either: the error is reported where it
 *   is, and the constant calling into it reports nothing more.
 */

import { isError } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { VariableDeclaration } from '../../../../syntax/statements/index.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import { fieldChildrenOf } from '../../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { functionCallsWithin } from '../../../surface/calls/call-walks.ts';
import { allWitnessCalls, type ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import type { FunctionInstance } from '../../../surface/calls/witness-closing/index.ts';
import type { ConstantForm } from '../../../surface/declared/constants/constant-form.ts';

/** What walking a reach reads of the constants: a constant's value, and its initializer's checking. */
interface ConstantReads {
  readonly valueOf: (declaration: VariableDeclaration) => ConstantForm | undefined;
  readonly moduleOfItem: (declaration: VariableDeclaration) => ModuleId | undefined;
}

/** Whether a constant's call can run, by what the function it calls reaches (the banner). */
export function callReaches(
  checker: CheckerContext,
  constants: ConstantReads,
): (instance: FunctionInstance) => boolean {
  const table = checker.entries.table({
    name: 'constant call reaches',
    compute: (declaration: FunctionDeclaration) => runsClean(checker, constants, declaration),
    cyclic: { standIn: () => false },
  });
  return (instance) =>
    [
      instance.declaration,
      ...allWitnessCalls(instance.witnesses)
        .flatMap(functionCallsWithin)
        .map((call) => call.function),
    ].every((declaration) => table.get(declaration));
}

/**
 * Whether everything `root` reaches is checked with no error, every constant it reads computed:
 * each function once, then the constants it names, each once, before the functions they reach.
 */
function runsClean(
  checker: CheckerContext,
  constants: ConstantReads,
  root: FunctionDeclaration,
): boolean {
  const functions = new Set([root]);
  const read = new Set<VariableDeclaration>();
  const pending: VariableDeclaration[] = [];
  const reachThrough = (calls: readonly ResolvedCall[]) => {
    for (const each of calls.flatMap(functionCallsWithin)) {
      functions.add(each.function);
    }
  };
  const readNamed = (named: readonly VariableDeclaration[]) => {
    for (const constant of named.filter((each) => !read.has(each))) {
      read.add(constant);
      pending.push(constant);
    }
  };
  for (const declaration of functions) {
    reachThrough(checker.reachedCalls(declaration).map(({ call }) => call));
    const module = checker.moduleOf(declaration);
    readNamed(
      codeOf(checker, module, declaration).flatMap((code) =>
        constantsNamedIn(checker, module, code),
      ),
    );
    for (let constant = pending.pop(); constant !== undefined; constant = pending.pop()) {
      constants.valueOf(constant);
      const declaredIn = constants.moduleOfItem(constant);
      const body = checker.constantBodyOf(constant);
      if (declaredIn !== undefined && body !== undefined) {
        reachThrough(body.madeCalls().map(({ call }) => call));
        readNamed(constantsNamedIn(checker, declaredIn, constant.initializer));
      }
    }
  }
  return !checker.entries
    .notesReached()
    .some((note) => note.kind === 'diagnostic' && isError(note.diagnostic));
}

/** The code `declaration` writes: its body, and its parameters, whose defaults run in it. */
function codeOf(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): readonly SyntaxNode[] {
  const body = checker.blockOf(module, declaration);
  return [...declaration.parameters, ...(body === undefined ? [] : [body])];
}

/**
 * The top-level constants `code`, of `module`, names, at any depth: a local function's body
 * included, which its tree keeps apart.
 */
function constantsNamedIn(
  checker: CheckerContext,
  module: ModuleId,
  code: SyntaxNode,
): readonly VariableDeclaration[] {
  const named: VariableDeclaration[] = [];
  const pending: SyntaxNode[] = [code];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    if (node.kind === 'Identifier') {
      const entity = checker.bindings.entityOf(module, node);
      if (
        entity?.kind === 'variable' &&
        entity.owner.kind === 'VariableDeclaration' &&
        checker.bindings.itemModuleOf(entity.owner) !== undefined
      ) {
        named.push(entity.owner);
      }
    }
    pending.push(...fieldChildrenOf(node));
    const body = node.kind === 'FunctionDeclaration' ? checker.blockOf(module, node) : undefined;
    if (body !== undefined) {
      pending.push(body);
    }
  }
  return named;
}
