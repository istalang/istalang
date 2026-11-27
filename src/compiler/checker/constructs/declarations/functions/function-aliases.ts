/** A bodyless alias names one ordinary function in its own module. An overloaded name is rejected before any signature comparison. */
import { disposeFunction } from '../../../../../foundation/language/well-known/implicit-calls.ts';
import { entryFunction } from '../../../../../foundation/language/well-known/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { typeParametersOf } from '../../../../syntax/declarations/type-parameters.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { declaredOwnerOf } from '../../../types/written/names/static-owners.ts';
import { sameAliasSignature } from './alias-signatures.ts';

export function functionAliases(checker: CheckerContext): CheckerContext['functionAliasOf'] {
  const targets = checker.entries.table<FunctionDeclaration, FunctionDeclaration | undefined>({
    name: 'function alias targets',
    compute: (declaration) => targetOf(checker, declaration),
    cyclic: {
      standIn: () => undefined,
      reportMember: (alias) =>
        checker.report(
          checker.moduleOf(alias),
          checkerDiagnostics.invalidFunctionAlias(
            alias.name.span,
            'the target signature depends on this alias; declare its result explicitly',
          ),
        ),
    },
  });
  return (declaration) =>
    declaration.annotations === undefined ? undefined : targets.get(declaration);
}

function targetOf(
  checker: CheckerContext,
  alias: FunctionDeclaration,
): FunctionDeclaration | undefined {
  const module = checker.moduleOf(alias);
  const items = checker.inputs.itemsOf(module);
  if (!items.includes(alias) || checker.inputs.hasImplementation(module, alias)) {
    return undefined;
  }
  const annotation = checker.annotations.aliasOf(alias);
  if (annotation === undefined) {
    return undefined;
  }
  const refuse = (reason: string): undefined => {
    checker.report(module, checkerDiagnostics.invalidFunctionAlias(annotation.node.span, reason));
  };
  const problem = headerProblem(checker, alias, annotation.warned);
  if (problem !== undefined) {
    return refuse(problem);
  }
  const owner = declaredOwnerOf(checker, module, alias);
  const named = items.filter(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' &&
      item.name.text === annotation.name &&
      (item.owner === undefined) === (alias.owner === undefined) &&
      declaredOwnerOf(checker, module, item) === owner,
  );
  if (named.length > 1) {
    return refuse(`'${annotation.name}' is overloaded; an alias requires a single target`);
  }
  const [target] = named;
  if (target === undefined) {
    return refuse(`this module declares no target '${annotation.name}' on the same owner`);
  }
  if (!checker.inputs.hasImplementation(module, target)) {
    return refuse('name a function with a body or an extern directly; aliases cannot be chained');
  }
  return sameAliasSignature(checker, alias, target)
    ? target
    : refuse(`the signature must match the declaration of '${annotation.name}'`);
}

/** A source spelling cannot register a host entry, suite or disposer, or override the target's call behavior. */
function headerProblem(
  checker: CheckerContext,
  alias: FunctionDeclaration,
  warned: boolean,
): string | undefined {
  if (
    alias.owner === undefined &&
    (alias.name.text === entryFunction || alias.name.text === disposeFunction)
  ) {
    return `declare '${alias.name.text}' on the implementation that owns the runtime entry`;
  }
  if (checker.annotations.suiteTitleOf(checker.moduleOf(alias), alias) !== undefined) {
    return 'put @Suite on the function that builds the test list';
  }
  if (warned) {
    return 'put @Warn on the target, or write an ordinary forwarding function';
  }
  if (
    alias.parameters.some((p) => p.kind === 'Parameter' && p.defaultValue !== undefined) ||
    typeParametersOf(alias.typeParameters).some((p) => p.defaultType !== undefined)
  ) {
    return 'omit defaults from an alias; its target supplies them';
  }
  return undefined;
}

/** Declaration checks own illegal decorators. Call resolution only follows genuinely bodyless headers. */
export function checkFunctionHeader(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
  place: 'module' | 'local' | 'trait',
): void {
  const annotation = checker.annotations.aliasOf(declaration);
  const implemented = checker.inputs.hasImplementation(module, declaration);
  if (annotation !== undefined && (place !== 'module' || implemented)) {
    checker.report(
      module,
      checkerDiagnostics.invalidFunctionAlias(
        annotation.node.span,
        'declare a module function header without a body or extern',
      ),
    );
  } else if (annotation !== undefined) {
    checker.functionAliasOf(declaration);
  } else if (place !== 'trait' && !implemented) {
    checker.report(
      module,
      checkerDiagnostics.functionNeedsBody(declaration.name.span, declaration.name.text),
    );
  }
}
