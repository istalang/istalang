/** Only ordinary, uniquely resolved member calls are respelled. The original checked call supplies the target and its label positions. */
import { memo } from '../../foundation/structures/memo/index.ts';
import { checkProgram } from '../checker/check.ts';
import { parameterOfWrittenArgument } from '../checker/surface/calls/call-bindings.ts';
import {
  aliasTargetOf,
  type FunctionCall,
  writtenFunctionOf,
} from '../checker/surface/calls/resolved-call.ts';
import type { ModuleId } from '../program/module-ids.ts';
import { programModule } from '../program/modules.ts';
import type { Program } from '../program/program.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import { importedNames, isModuleDirective } from '../syntax/declarations/module-directives.ts';
import { isOptionallyChained } from '../syntax/expressions/access/chains.ts';
import { argumentValue } from '../syntax/expressions/calls/arguments.ts';
import type { Call } from '../syntax/expressions/calls/index.ts';
import { calleeNameOf } from '../syntax/expressions/calls/readings.ts';
import { isOverFields } from '../syntax/statements/readings.ts';
import type { Identifier } from '../syntax/tree/node.ts';
import { spanIn } from '../syntax/tree/positions.ts';
import { ancestorsOf, nodesAt, nodesUnder } from '../syntax/tree/traversal.ts';

interface AliasOccurrence {
  readonly call: Call;
  readonly name: Identifier;
  readonly target: FunctionDeclaration;
}
type Rewrite =
  | { readonly kind: 'rewrite'; readonly replacements: ReadonlyMap<Identifier, string> }
  | { readonly kind: 'refused'; readonly reason: string };

/**
 * `call` where its written name spells its function through an alias, as the checker's hint (5146)
 * reads its resolved calls (`aliasTargetOf`): the first pass's target.
 */
function occurrenceOf(program: Program, module: ModuleId, call: Call): AliasOccurrence | undefined {
  const name = calleeNameOf(call);
  if (name === undefined) {
    return undefined;
  }
  const calls = checkProgram(program).lookup.bodyHolding(module, call)?.callsAt(call) ?? [];
  const [target] = calls.flatMap((each) => aliasTargetOf(each, name) ?? []);
  return target && { call, name, target };
}

/** The alias call whose name starts at `offset` in `module`'s text, where a hint stands. */
export function aliasOccurrenceAt(
  program: Program,
  module: ModuleId,
  offset: number,
): AliasOccurrence | undefined {
  const { tree } = programModule(program, module);
  const call = nodesAt(tree, offset)
    .toReversed()
    .find((node) => {
      const name = node.kind === 'Call' ? calleeNameOf(node) : undefined;
      return name !== undefined && spanIn(tree, name.span).start === offset;
    });
  return call?.kind === 'Call' ? occurrenceOf(program, module, call) : undefined;
}

const unsupported: Rewrite = {
  kind: 'refused',
  reason:
    'Only a direct method call or namespace-qualified call outside a field loop can be rewritten automatically.',
};
const unparsed: Rewrite = {
  kind: 'refused',
  reason: 'The file has syntax errors; fix them before respelling.',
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
  if (tree.diagnostics.length > 0) {
    return unparsed;
  }
  if (isOptionallyChained(call) || ancestorsOf(tree, call).some(isOverFields)) {
    return unsupported;
  }
  const checker = checkProgram(program);
  const body = checker.lookup.bodyHolding(module, call);
  const [original] = body?.callsAt(call) ?? [];
  if (!body || original?.kind !== 'function' || !original.alias || original.function !== target) {
    return unsupported;
  }
  if (
    body.candidatesAt(call).some((candidate) => writtenFunctionOf(candidate) !== original.alias)
  ) {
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
  const available = checker.lookup.memberCallTargets(module, target.name.text, call, body);
  if (available === undefined) {
    return unsupported;
  }
  if (available.length > 1) {
    return overloaded;
  }
  return available[0] === target ? translatedLabels(use, original) : hidden;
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

/**
 * The names a call may spell an alias by: an annotated function's own, or an import's alias, a
 * superset of what `aliasTargetOf` accepts. Formatting checks the body of no call spelled otherwise,
 * so a module calling no alias costs it no checking.
 */
function aliasSpellingsOf(program: Program): ReadonlySet<string> {
  return memo(spellings, program, () => {
    const items = [...program.modules.values()].flatMap(({ tree }) => tree.root.items);
    return new Set(
      items.flatMap((item) => {
        if (isModuleDirective(item)) {
          return importedNames(item).flatMap(({ alias }) => alias?.text ?? []);
        }
        return item.kind === 'FunctionDeclaration' && item.annotations !== undefined
          ? [item.name.text]
          : [];
      }),
    );
  });
}
const spellings = new WeakMap<Program, ReadonlySet<string>>();

/** Every respelling `module` takes, reading only the calls whose name may spell an alias. */
export function aliasReplacementsOf(
  program: Program,
  module: ModuleId,
): ReadonlyMap<Identifier, string> {
  const { tree } = programModule(program, module);
  const names = aliasSpellingsOf(program);
  return new Map(
    nodesUnder(tree, tree.root).flatMap((node) => {
      const name = node.kind === 'Call' ? calleeNameOf(node) : undefined;
      const use =
        node.kind === 'Call' && name !== undefined && names.has(name.text)
          ? occurrenceOf(program, module, node)
          : undefined;
      const fix = use && aliasRewriteOf(program, module, use);
      return fix?.kind === 'rewrite' ? [...fix.replacements] : [];
    }),
  );
}
