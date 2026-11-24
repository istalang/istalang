/** Only ordinary, uniquely resolved member calls are respelled. The original checked call supplies the target and its label positions. */
import { memo } from '../../foundation/structures/memo.ts';
import { type Checker, checkProgram } from '../checker/check.ts';
import type { JoinedBody } from '../checker/surface/denotation.ts';
import { type FunctionCall, parameterOfWrittenArgument } from '../checker/surface/resolved-call.ts';
import { type ModuleId, type Program, programModule } from '../program/program.ts';
import type { FunctionDeclaration } from '../syntax/declarations/index.ts';
import { importedNames, isModuleDirective } from '../syntax/declarations/module-directives.ts';
import { argumentValue } from '../syntax/expressions/arguments.ts';
import type { Call } from '../syntax/expressions/calls.ts';
import { isOptionallyChained } from '../syntax/expressions/chains.ts';
import { calledName } from '../syntax/expressions/readings.ts';
import { isOverFields } from '../syntax/statements/readings.ts';
import { ancestorsOf, nodesUnder, type SyntaxTree } from '../syntax/tree/index.ts';
import type { Identifier } from '../syntax/tree/node.ts';

export interface AliasOccurrence {
  readonly call: Call;
  readonly name: Identifier;
  readonly target: FunctionDeclaration;
}
type Rewrite =
  | { readonly kind: 'rewrite'; readonly replacements: ReadonlyMap<Identifier, string> }
  | { readonly kind: 'refused'; readonly reason: string };
const occurrences = new WeakMap<Program, Map<ModuleId, readonly AliasOccurrence[]>>();
const spellings = new WeakMap<Program, ReadonlySet<string>>();

function possibleIn(tree: SyntaxTree): string[] {
  return tree.root.items.flatMap((item) => {
    if (isModuleDirective(item)) {
      return importedNames(item).flatMap(({ alias }) => alias?.text ?? []);
    }
    return item.kind === 'FunctionDeclaration' && item.annotations !== undefined
      ? [item.name.text]
      : [];
  });
}

/** Hints read committed calls. Looking for a replacement overload only happens when an edit is requested. */
export function aliasOccurrencesOf(program: Program, module: ModuleId): readonly AliasOccurrence[] {
  const modules = memo(occurrences, program, () => new Map<ModuleId, readonly AliasOccurrence[]>());
  return memo(modules, module, () => {
    const { tree } = programModule(program, module);
    if (tree.diagnostics.length > 0) {
      return [];
    }
    const names = memo(
      spellings,
      program,
      () => new Set([...program.modules.values()].flatMap((m) => possibleIn(m.tree))),
    );
    return nodesUnder(tree, tree.root).flatMap((node) => {
      if (node.kind !== 'Call') {
        return [];
      }
      const callee = calledName(node);
      const name = callee.kind === 'MemberAccess' ? callee.member : callee;
      if (name.kind !== 'Identifier' || !names.has(name.text)) {
        return [];
      }
      const calls = checkProgram(program).lookup.bodyHolding(module, node)?.callsAt(node) ?? [];
      const targets = new Set(
        calls.flatMap((call) =>
          call.kind === 'function' &&
          call.alias &&
          call.origins.some(
            (origin) =>
              (origin === 'declaration' ? call.alias?.name.text : origin.name.text) === name.text,
          )
            ? [call.function]
            : [],
        ),
      );
      return [...targets].map((target) => ({ call: node, name, target }));
    });
  });
}
const unsupported: Rewrite = {
  kind: 'refused',
  reason:
    'Only a direct method call or namespace-qualified call outside a field loop can be rewritten automatically.',
};
const overloaded: Rewrite = {
  kind: 'refused',
  reason: 'An overload competes for this name. Choose the intended function explicitly.',
};
const hidden: Rewrite = {
  kind: 'refused',
  reason: 'The canonical function is unavailable under its declared name at this call.',
};

/** No trial edit or overload selection. A competing candidate, callable field or getter keeps the written name. */
export function aliasRewriteOf(program: Program, module: ModuleId, use: AliasOccurrence): Rewrite {
  const { call, target } = use;
  const { tree } = programModule(program, module);
  if (
    isOptionallyChained(call) ||
    ancestorsOf(tree, call).some((node) => isOverFields(node) || node.kind === 'DeferredCall')
  ) {
    return unsupported;
  }
  const checker = checkProgram(program);
  const body = checker.lookup.bodyHolding(module, call);
  const [original] = body?.callsAt(call) ?? [];
  if (!body || original?.kind !== 'function' || !original.alias || original.function !== target) {
    return unsupported;
  }
  if (body.candidatesAt(call).some((fn) => fn !== original.alias)) {
    return overloaded;
  }
  if (
    original.receiver &&
    call.arguments.some((arg) => arg.kind === 'Spread' || argumentValue(arg).kind === 'Reference')
  ) {
    return {
      kind: 'refused',
      reason: 'Method calls with reference or spread arguments must be rewritten explicitly.',
    };
  }
  const available = canonicalMembers(checker, module, use, body);
  if (available === undefined) {
    return unsupported;
  }
  if (available.length > 1) {
    return overloaded;
  }
  return available[0] === target ? translatedLabels(use, original) : hidden;
}

function canonicalMembers(
  checker: Checker,
  module: ModuleId,
  { call, target }: AliasOccurrence,
  body: JoinedBody,
): readonly FunctionDeclaration[] | undefined {
  const access = calledName(call);
  if (access.kind !== 'MemberAccess') {
    return undefined;
  }
  const qualifier =
    access.target.kind === 'Identifier' && checker.bindings.entityOf(module, access.target);
  if (qualifier && qualifier.kind === 'namespace') {
    const entry = checker.bindings.namespaceMember(module, qualifier, target.name.text);
    return entry?.kind === 'functions' ? entry.overloads : [];
  }
  const receiver = body.typeOf(access.target);
  if (!receiver) {
    return [];
  }
  const args = call.arguments.map((arg) => body.typeOf(argumentValue(arg)));
  return checker.lookup.methodTargets(module, target.name.text, [receiver, ...args]);
}

function translatedLabels(
  { name, target, call }: AliasOccurrence,
  original: FunctionCall,
): Rewrite {
  const replacements = new Map([[name, target.name.text]]);
  for (const [index, arg] of call.arguments.entries()) {
    if (arg.kind === 'NamedArgument') {
      const position = parameterOfWrittenArgument(original, index);
      const parameter = position === undefined ? undefined : target.parameters[position];
      if (parameter?.kind !== 'Parameter' || !parameter.name) {
        return { kind: 'refused', reason: 'The target parameter has no argument label.' };
      }
      if (arg.name.text !== parameter.name.text) {
        replacements.set(arg.name, parameter.name.text);
      }
    }
  }
  return { kind: 'rewrite', replacements };
}

export function aliasReplacementsOf(
  program: Program,
  module: ModuleId,
): ReadonlyMap<Identifier, string> {
  return new Map(
    aliasOccurrencesOf(program, module).flatMap((use) => {
      const fix = aliasRewriteOf(program, module, use);
      return fix.kind === 'rewrite' ? [...fix.replacements] : [];
    }),
  );
}
