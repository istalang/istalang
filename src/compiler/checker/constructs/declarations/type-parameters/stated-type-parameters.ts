/**
 * A function names each of its type parameters (§8.1): in its signature, where a call infers it, or
 * in its body, its defaults or its annotations, where what it stands for changes what the function
 * does, as a static call `T.parse(text)` does. A transient variable in its body uses every one: each
 * instance holds its own (§7.1), so the type arguments tell the calls sharing one apart. One named
 * nowhere but its own declaration, its constraints included, changes nothing, so it is refused
 * where it is declared.
 *
 * Naming is read off the tree, each name bound to the parameter (the binder's), so a nested
 * function's own parameter of the same name is no use of it.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import {
  type TypeParameter,
  typeParametersOf,
} from '../../../../syntax/declarations/type-parameters.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import { childrenOf, nodesUnder } from '../../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

/** Reports each of `declaration`'s type parameters it names nowhere (the banner). */
export function checkStatedTypeParameters(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): void {
  const parameters = typeParametersOf(declaration.typeParameters);
  if (parameters.length === 0) {
    return;
  }
  const named = namedTypeParameters(checker, module, declaration);
  for (const parameter of parameters) {
    if (!named.has(parameter)) {
      const { name } = parameter;
      const diagnostic = checkerDiagnostics.unstatedTypeParameter;
      checker.report(module, diagnostic(name.span, name.text, declaration.name.text));
    }
  }
}

/**
 * The type parameters a name in `declaration` binds to, outside its own type parameter list; all
 * of them where it holds a transient variable.
 */
function namedTypeParameters(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): ReadonlySet<TypeParameter> {
  const tree = checker.inputs.treeOf(module);
  const declaring = new Set<SyntaxNode>(declaration.typeParameters);
  const named = new Set<TypeParameter>();
  const naming = childrenOf(tree, declaration).filter((child) => !declaring.has(child));
  for (const node of naming.flatMap((child) => nodesUnder(tree, child))) {
    if (node.kind === 'VariableDeclaration' && node.isTransient) {
      return new Set(typeParametersOf(declaration.typeParameters));
    }
    const entity = node.kind === 'Identifier' ? checker.bindings.entityOf(module, node) : undefined;
    if (entity?.kind === 'type' && entity.declaration.kind === 'TypeParameter') {
      named.add(entity.declaration);
    }
  }
  return named;
}
