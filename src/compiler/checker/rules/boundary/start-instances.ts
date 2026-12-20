/**
 * The instance of a function a host starts by name (§17.3, `ista build --start 'wrap<Int>'`): its
 * type arguments as the host writes them, read at the top level of the module the program is
 * entered by, then closed as live code's call to it closes it, and checked as a use's are.
 *
 * - The type arguments are written apart from every module (`parseTypeArgumentList`), so no binder
 *   saw their names: each name of a path is bound here as the entry module's top level reads it,
 *   the first by `topLevelNamed` and each past a namespace by `namespaceMember`, or, in a key, as
 *   the module qualifying it declares it (`StartName.qualified`), through the seam desugarings
 *   bind theirs by (`bound`), so resolving them is the checker's one way of resolving a written type.
 * - A name gives the parameters its function's head writes; a key gives every one, the implicit
 *   mark's argument settling the mark as the code kind a call settles it by.
 * - Closing is a call's: `callWithTypes` chooses the one function with them and settles what they
 *   leave out by its defaults, a mark nothing fixes as the code calling it, a host's live code
 *   unless a key spells the mark (§9.2), so a host starts a mark-generic function as live code. Values cross to the host there, so its
 *   codecs' traits imply no Sendable (`hostSite`). Written type arguments that don't suit the
 *   function are explained first, as a call's are (`typeArgumentsReport`), since a choice failing
 *   reports nothing here.
 * - Every check the use notes, a nested type's conditions and the type `match`es the instance
 *   reaches, runs in this entry as a module's check runs it (`checkNoted`), for the entry module
 *   reading the types and the function's own.
 * - What fails is reported into this entry's notes alone, which no module's diagnostics read: the
 *   name is refused with their messages. Their spans point into text no module holds, the type
 *   arguments' own, or at the function's name.
 * - Each name a host gives is an entry of its own: a build reads each once.
 */

import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import { binderDiagnostics } from '../../../binder/diagnostics.ts';
import type { Entity } from '../../../binder/entities/index.ts';
import { directFunction } from '../../../binder/function-names.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import { declaredFunctionName } from '../../../syntax/declarations/field-defaults.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { bound } from '../../contexts/synthesized.ts';
import { hostSite, type UseSite, useSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { callWithTypes } from '../../resolution/applying/silent-choice.ts';
import { typeArgumentsReport } from '../../resolution/calls/resolve/explanations.ts';
import { typeArgumentsInapplicability } from '../../resolution/choosing/binding/applicability.ts';
import type { QualifiedName, StartInstance, StartName } from '../../surface/calls/start-names.ts';
import {
  closedFunctionCall,
  closingIn,
  type FunctionInstance,
} from '../../surface/calls/witness-closing/index.ts';
import { kindType } from '../../types/type/functions/code-marks.ts';
import type { Type } from '../../types/type/index.ts';

/** A name's qualifiers: none, written as the entry module's source would. */
const noQualifiers: ReadonlyMap<Identifier, QualifiedName> = new Map();

/** The ways written type arguments fail to suit a function, which `typeArgumentsReport` says. */
type TypeArgumentsFailure = Parameters<typeof typeArgumentsReport>[2];

/** A report a site makes at its span. */
type Report = Parameters<UseSite['report']>[0];

/**
 * The instance each start name closes to (the banner), running the checks noted for a module, as
 * its check does, through `checkNoted`.
 */
export function startInstancesOf(
  checker: CheckerContext,
  checkNoted: (module: ModuleId) => void,
): (name: StartName) => StartInstance {
  const instances: EntryTable<CheckerNote, StartName, FunctionInstance | undefined> =
    checker.entries.table({
      name: 'start instances',
      compute: (name: StartName) => {
        const instance = closedInstance(checker, name);
        const own = checker.bindings.itemModuleOf(name.declaration);
        for (const module of new Set([name.module, ...(own === undefined ? [] : [own])])) {
          checkNoted(module);
        }
        return instance;
      },
    });
  return (name) => {
    const instance = instances.get(name);
    const diagnostics = instances
      .notesFrom(name)
      .flatMap((note) => (note.kind === 'diagnostic' ? [note.diagnostic] : []));
    return instance !== undefined && diagnostics.length === 0
      ? { kind: 'instance', instance }
      : { kind: 'refused', diagnostics };
  };
}

/** The instance `name` closes to, reporting what fails at its site; undefined when one does. */
function closedInstance(checker: CheckerContext, name: StartName): FunctionInstance | undefined {
  const { module, declaration, typeArguments } = name;
  const own = checker.bindings.itemModuleOf(declaration) ?? module;
  const site = hostSite(useSite(checker, own, declaration.name.span));
  const unread = typeArguments.flatMap((node) => unreadNames(checker, name, node));
  for (const report of unread) {
    site.report(report);
  }
  if (unread.length > 0) {
    return undefined;
  }
  const given = givenArguments(
    checker,
    name,
    typeArguments.map((node) => checker.resolveType(module, node)),
  );
  if ('unsuited' in given) {
    const { unsuited, count } = given;
    site.report((at) =>
      typeArgumentsReport(at, declaredFunctionName(declaration), unsuited, count),
    );
    return undefined;
  }
  const call = callWithTypes(checker, [directFunction(declaration)], given.written, {
    ...site,
    codeMark: given.codeMark,
  });
  return call === undefined ? undefined : closedFunctionCall(call, closingIn(undefined), checker);
}

/**
 * What `types`, the type arguments `name` gives, give its function: those for the parameters its
 * head writes, and the code kind its mark settles to, a host's live code but where a key spells
 * the implicit mark's argument; or why they don't suit it.
 */
function givenArguments(
  checker: CheckerContext,
  { form, declaration }: StartName,
  types: readonly Type[],
):
  | { readonly written: readonly Type[]; readonly codeMark: Type }
  | { readonly unsuited: TypeArgumentsFailure; readonly count: number } {
  const live = kindType(checker.typeRules, 'live');
  const parameters = typeParametersOf(declaration.typeParameters);
  const keyed = form === 'key' && types.length > 0;
  if (keyed && types.length !== parameters.length) {
    const every = parameters.length;
    return {
      unsuited: { kind: 'typeArgumentCount', minimum: every, maximum: every },
      count: types.length,
    };
  }
  const written = keyed ? types.filter((_, index) => !parameters[index]?.isImplicit) : types;
  const mark = keyed ? types.find((_, index) => parameters[index]?.isImplicit) : undefined;
  const unsuited = typeArgumentsInapplicability(
    { typeParameters: parameters, parameters: [], context: undefined },
    written.length === 0 ? undefined : written,
  );
  return unsuited?.kind === 'typeArgumentCount' || unsuited?.kind === 'packTypeArgument'
    ? { unsuited, count: written.length }
    : { written, codeMark: mark ?? live };
}

/**
 * Binds each name of each path in `node` as the top level of its module reads it (the banner); what
 * is wrong with a path whose name the module doesn't declare, or names no type.
 */
function unreadNames(checker: CheckerContext, name: StartName, node: TypeNode): readonly Report[] {
  const { module } = name;
  const qualified = name.form === 'key' ? name.qualified : noQualifiers;
  // A type holds no function body.
  return nodesUnder({ bodies: new Map() }, node).flatMap((named): readonly Report[] => {
    if (named.kind !== 'NamedType') {
      return [];
    }
    let entity: Entity | undefined;
    for (const part of named.path) {
      const qualifier = qualified.get(part);
      entity =
        qualifier === undefined
          ? partEntity(checker, module, entity, part.text)
          : declaredIn(checker, qualifier);
      if (entity === undefined) {
        return [(at) => binderDiagnostics.undeclared(at, qualifier?.text ?? part.text)];
      }
      bound(part, entity);
    }
    return entity?.kind === 'type' || entity?.kind === 'primitive'
      ? []
      : [(at) => checkerDiagnostics.notType(at, named.path.map(({ text }) => text).join('.'))];
  });
}

/** What `qualifier`'s module declares by its name: a key names a type where it is declared. */
function declaredIn(checker: CheckerContext, qualifier: QualifiedName): Entity | undefined {
  const entity = checker.bindings.topLevelNamed(qualifier.module, qualifier.name);
  return entity !== undefined && checker.bindings.moduleOf(entity) === qualifier.module
    ? entity
    : undefined;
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
