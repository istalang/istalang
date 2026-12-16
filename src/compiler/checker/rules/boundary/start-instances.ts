/**
 * The instance of a function a host starts by name (§17.3, `ista build --start 'wrap<Int>'`): its
 * type arguments as the host writes them, read at the top level of the module the program is
 * entered by, then closed as live code's call to it closes it.
 *
 * - The type arguments are written apart from every module (`parseTypeArgumentList`), so no binder
 *   saw their names: each name of a path is bound here as the module's top level reads it, the
 *   first by `topLevelNamed` and each past a namespace by `namespaceMember`, through the seam
 *   desugarings bind theirs by (`bound`), so resolving them is the checker's one way of resolving a
 *   written type.
 * - Closing is a call's: `callWithTypes` chooses the function with them, settles the parameters
 *   they leave out by their defaults, and a mark nothing fixes as the code calling it, live here
 *   (§9.2), so a host starts a mark-generic function as live code. Values cross to the host there,
 *   so its codecs' traits imply no Sendable (`hostSite`).
 * - What fails is reported as the checker reports a call's mistakes, into this entry's notes alone,
 *   which no module's diagnostics read: the name is refused with them.
 * - Known gap: the type `match`es such an instance reaches are noted for its module's check, which
 *   never reads this entry, so they reduce when lowering instantiates it, unchecked here.
 */

import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import { binderDiagnostics } from '../../../binder/diagnostics.ts';
import type { Entity } from '../../../binder/entities/index.ts';
import { directFunction } from '../../../binder/function-names.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { bound } from '../../contexts/synthesized.ts';
import { hostSite, type UseSite, useSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { callWithTypes } from '../../resolution/applying/silent-choice.ts';
import { typeArgumentCountReport } from '../../resolution/calls/resolve/explanations.ts';
import { typeArgumentsInapplicability } from '../../resolution/choosing/binding/applicability.ts';
import type { StartInstance, StartName } from '../../surface/calls/start-names.ts';
import {
  closedFunctionCall,
  closingIn,
  type FunctionInstance,
} from '../../surface/calls/witness-closing/index.ts';
import { kindType } from '../../types/type/functions/code-kinds.ts';

/** A report a site makes at its span. */
type Report = Parameters<UseSite['report']>[0];

/** The instance each start name closes to, each closed once (the banner). */
export function startInstancesOf(checker: CheckerContext): (name: StartName) => StartInstance {
  const instances: EntryTable<CheckerNote, StartName, FunctionInstance | undefined> =
    checker.entries.table({
      name: 'start instances',
      compute: (name: StartName) => closedInstance(checker, name),
    });
  return (name) => {
    const instance = instances.get(name);
    if (instance !== undefined) {
      return { kind: 'instance', instance };
    }
    const diagnostics = instances
      .notesFrom(name)
      .flatMap((note) => (note.kind === 'diagnostic' ? [note.diagnostic] : []));
    return { kind: 'refused', diagnostics };
  };
}

/** The instance `name` closes to, reporting what fails at its site; undefined when one does. */
function closedInstance(
  checker: CheckerContext,
  { module, declaration, typeArguments }: StartName,
): FunctionInstance | undefined {
  const site = {
    ...hostSite(useSite(checker, module, declaration.name.span)),
    codeKind: kindType(checker.typeRules, 'live'),
  };
  const unread = typeArguments.flatMap((node) => unreadNames(checker, module, node));
  for (const report of unread) {
    site.report(report);
  }
  if (unread.length > 0) {
    return undefined;
  }
  const types = typeArguments.map((node) => checker.resolveType(module, node));
  const typeParameters = typeParametersOf(declaration.typeParameters);
  const count = typeArgumentsInapplicability(
    { typeParameters, parameters: [] },
    types.length === 0 ? undefined : types,
  );
  if (count?.kind === 'typeArgumentCount') {
    site.report((at) => typeArgumentCountReport(at, declaration.name.text, count, types.length));
    return undefined;
  }
  const call = callWithTypes(checker, [directFunction(declaration)], types, site);
  return call === undefined ? undefined : closedFunctionCall(call, closingIn(undefined), checker);
}

/**
 * Binds each name of each path in `node` as the top level of `module` reads it (the banner); what
 * is wrong with a path whose name the module doesn't declare, or names no type.
 */
function unreadNames(checker: CheckerContext, module: ModuleId, node: TypeNode): readonly Report[] {
  // A type holds no function body.
  return nodesUnder({ bodies: new Map() }, node).flatMap((named): readonly Report[] => {
    if (named.kind !== 'NamedType') {
      return [];
    }
    let entity: Entity | undefined;
    for (const part of named.path) {
      entity = partEntity(checker, module, entity, part.text);
      if (entity === undefined) {
        return [(at) => binderDiagnostics.undeclared(at, part.text)];
      }
      bound(part, entity);
    }
    return entity?.kind === 'type' || entity?.kind === 'primitive'
      ? []
      : [(at) => checkerDiagnostics.notType(at, named.path.map(({ text }) => text).join('.'))];
  });
}

/** What a path's part `name` denotes after `before`, at the top level of `module` for the first. */
function partEntity(
  checker: CheckerContext,
  module: ModuleId,
  before: Entity | undefined,
  name: string,
): Entity | undefined {
  if (before === undefined) {
    return checker.bindings.topLevelNamed(module, name);
  }
  return before.kind === 'namespace'
    ? checker.bindings.namespaceMember(module, before, name)
    : undefined;
}
