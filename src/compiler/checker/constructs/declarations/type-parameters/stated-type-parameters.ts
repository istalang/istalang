/**
 * A function names each of its type parameters somewhere but that parameter's own declaration, its
 * name, constraints and default (§8.1): in its signature, where a call infers it, in another type
 * parameter's constraint or default, which it decides, or in its body, its defaults or its
 * annotations, where what it stands for changes what the function does, as a static call
 * `T.parse(text)` does. A transient variable in its body uses every one: each instance holds its
 * own (§7.1), so the type arguments tell the calls sharing one apart. One named only in its own
 * declaration, as a parameter only its own constraint names is, changes nothing, so it is refused
 * where it is declared. Naming is read off the tree, each name bound to the parameter (the
 * binder's).
 */

import { namesTypeParameter } from '../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { childrenOf, nodesUnder } from '../../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

/** Reports each of `declaration`'s type parameters it names only in its own declaration. */
export function checkStatedTypeParameters(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): void {
  const parameters = typeParametersOf(declaration.typeParameters);
  if (parameters.length === 0) {
    return;
  }
  const naming = namingIn(checker, module, declaration);
  if (naming.transient) {
    return;
  }
  for (const parameter of parameters) {
    if (!naming.named.has(parameter)) {
      const { name } = parameter;
      const diagnostic = checkerDiagnostics.unstatedTypeParameter;
      checker.report(module, diagnostic(name.span, name.text, declaration.name.text));
    }
  }
}

/**
 * The type parameters a name in `declaration` binds to, outside each one's own declaration, and
 * whether it holds a transient variable, which uses them all.
 */
function namingIn(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): { readonly named: ReadonlySet<TypeBinder>; readonly transient: boolean } {
  const tree = checker.inputs.treeOf(module);
  const named = new Set<TypeBinder>();
  for (const child of childrenOf(tree, declaration)) {
    for (const node of nodesUnder(tree, child)) {
      if (node.kind === 'VariableDeclaration' && node.isTransient) {
        return { named, transient: true };
      }
      const entity =
        node.kind === 'Identifier' ? checker.bindings.entityOf(module, node) : undefined;
      if (namesTypeParameter(entity) && entity.declaration !== child) {
        named.add(entity.declaration);
      }
    }
  }
  return { named, transient: false };
}
