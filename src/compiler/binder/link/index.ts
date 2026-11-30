/**
 * Linking: what every module's bindings leave open, resolved across the program (§5.3, §13.1).
 *
 * - An import names an export of the module its path loaded. A private name (`_x`) is reported as
 *   private, anything else missing as not exported. `import *` binds every export
 *   (top-level/star-imports.ts), which a free name finds before the prelude's; a use it makes
 *   ambiguous is reported there.
 * - Only a test module may import `testing`, or another test module (§18).
 * - The prelude is every module's outer scope. Reusing one of its names at the top level is an
 *   error, except for a function, declared or imported, which joins the prelude's overloads of its
 *   name, as a module's `fn op_add(left: Time, right: Duration)` joins the prelude's `op_add(Int, Float)`
 *   (§10.2).
 * - Free names may denote expected variants or calls deferred to type checking. Qualified names
 *   resolve through namespaces and enums before a member needs its receiver type.
 *
 * Public names are linked first, including re-exports (re-exports.ts). Each module then links
 * its top level and finally its free names, which may refer to imports from any module.
 */

import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import { programModule } from '../../program/modules.ts';
import type { Program } from '../../program/program.ts';
import type { Identifier, NodeOf } from '../../syntax/tree/node.ts';
import { diagnosticIn } from '../../syntax/tree/positions.ts';
import type { Bindings, BoundName, NamedFunction } from '../bindings.ts';
import { declaredName } from '../bindings.ts';
import { binderDiagnostics } from '../diagnostics.ts';
import type { FunctionsEntity } from '../entities/functions.ts';
import { implicitParameterEntity } from '../entities/implicit-parameters.ts';
import { type Entity, namesType, type Qualifier } from '../entities/index.ts';
import type { NamespaceEntity } from '../entities/namespaces.ts';
import type { VariableEntity } from '../entities/variables.ts';
import { transientsOf } from '../module/bind-module.ts';
import type { FreeName, QualifiedPath } from '../module/local-result.ts';
import type { ModuleBindings } from '../module/module-bindings.ts';
import { unresolvedName } from '../module/naming.ts';
import { noOwnCall } from '../module/own-calls.ts';
import {
  declaresAtTopLevel,
  moduleDeclaring,
  moduleOfDeclarationNode,
  moduleOfItemNode,
} from './declaring.ts';
import { localBinding, type ModuleLinks, resolvedImport } from './module-links.ts';
import { primitiveDeclarations } from './primitive-homes.ts';
import { type AliasLookup, declaresAssociated, qualifierOf } from './qualifiers.ts';
import { linkExports } from './re-exports.ts';
import { checkNegatedBindings, checkPatternConstants } from './testing-patterns.ts';
import { importedName, type LinkedModules, nameFrom } from './top-level/exported.ts';
import { linkTopLevel, scopeFunctions } from './top-level/index.ts';
import { intrinsicNames } from './top-level/rules.ts';
import {
  beyondTopLevel,
  outerBinding,
  refuseAmbiguousUses,
  unambiguous,
} from './top-level/star-imports.ts';
import { unseenFunction } from './unseen-functions.ts';
import { VariantIndex } from './variant-index.ts';

/** Every module's own bindings (`locals`), linked across `program`. */
export function link(program: Program, locals: ReadonlyMap<ModuleId, ModuleBindings>): Bindings {
  const linker = new Linker(program, locals);
  return {
    entityOf: (module, name) => linker.boundNameOf(module, name)?.entity,
    primitiveNamed: linker.primitiveNamed,
    namespaceModule: (ns) => linker.namespaceModule(ns),
    namespaceMember: (reader, ns, name) => linker.namespaceMember(reader, ns, name),
    exportsOf: linker.exportsOf,
    publicationsOf: linker.publicationsOf,
    moduleOf: (entity) => linker.moduleOf(entity),
    isTopLevel: (entity) => linker.isTopLevel(entity),
    itemModuleOf: (node) => linker.itemModuleOf(node),
    declarationModuleOf: (node) => linker.declarationModuleOf(node),
    visibleAt: (module, offset) => linker.visibleAt(module, offset),
    functionsNamed: (module, name) => linker.functionsNamed(module, name),
    candidatesOf: ({ module, name }) => linker.variants.namedIn(module, name),
    ownCallOf: (module, node) => linker.local(module)?.ownCalls.get(node),
    // Made once per block, when binding met it (`LocalBinder.implicitParameter`).
    implicitParameterOf: (module, node) => implicitParameterEntity(module, node),
    topLevelNamed: (module, name) => linker.topLevelNamed(module, name),
    topLevelNames: (module) => linker.topLevelNames(module),
    topLevelEntities: (module) => linker.topLevelEntities(module),
    transientsOf: (module) => linker.transientsOf(module),
    originsOf: (module, name) => linker.boundNameOf(module, name)?.bindings ?? [],
    diagnosticsOf: (module) => linker.diagnosticsOf(module),
  };
}

class Linker {
  readonly primitiveNamed: Bindings['primitiveNamed'];
  readonly exportsOf: Bindings['exportsOf'];
  readonly publicationsOf: Bindings['publicationsOf'];
  readonly variants: VariantIndex;
  readonly #program: Program;
  readonly #locals: ReadonlyMap<ModuleId, ModuleBindings>;
  readonly #modules: LinkedModules;
  readonly #links = new Map<ModuleId, ModuleLinks>();
  /** The empty function sets this program's called names left to argument-dependent lookup. */
  readonly #unseen = new Set<FunctionsEntity>();
  readonly #overloads = new Map<ModuleId, Map<string, readonly NamedFunction[]>>();
  readonly #beyond = new Map<ModuleId, ReadonlyMap<string, readonly Entity[]>>();
  readonly #beyondOne = new Map<ModuleId, ReadonlyMap<string, Entity>>();

  constructor(program: Program, locals: ReadonlyMap<ModuleId, ModuleBindings>) {
    this.#program = program;
    this.#locals = locals;
    this.primitiveNamed = primitiveDeclarations(program, locals);
    const published = linkExports(program, locals);
    this.exportsOf = published.exportsOf;
    this.publicationsOf = published.publicationsOf;
    this.#modules = { program, locals, ...published, primitiveNamed: this.primitiveNamed };
    this.variants = new VariantIndex(program, locals.values());
    for (const [id, local] of locals) {
      this.#links.set(id, linkTopLevel(this.#modules, local, this.#preludeFor(id)));
    }
    for (const id of program.modules.keys()) {
      this.#linkNames(id);
    }
  }

  local(module: ModuleId): ModuleBindings | undefined {
    return this.#locals.get(module);
  }

  /** An identifier has one resolution and spelling, including when ambiguity refuses both. */
  boundNameOf(module: ModuleId, name: Identifier): BoundName | undefined {
    const links = this.#links.get(module);
    if (links === undefined || links.refused.has(name)) {
      return undefined;
    }
    return links.resolved.get(name) ?? localBinding(links, links.local.entities.get(name), name);
  }

  /** What `name` denotes at the top level of `module`: its own name or import, else beyond it. */
  topLevelNamed(module: ModuleId, name: string): Entity | undefined {
    const links = this.#links.get(module);
    const own = links?.local.topLevel.get(name)?.entity;
    const linked = links === undefined ? undefined : resolvedImport(links, own);
    return linked ?? this.#unambiguous(module).get(name);
  }

  topLevelNames(module: ModuleId): readonly string[] {
    const own = this.#links.get(module)?.local.topLevel.keys() ?? [];
    return [...new Set([...own, ...this.#unambiguous(module).keys()])];
  }

  topLevelEntities(module: ModuleId): readonly Entity[] {
    const links = this.#links.get(module);
    const own = links?.local.topLevel ?? new Map();
    const ownEntities = [...own.values()].flatMap(({ entity }) => {
      const linked = links === undefined ? undefined : resolvedImport(links, entity);
      return linked === undefined ? [] : [linked];
    });
    // Past a name of its own, only a `*` import's entities still reach it, making a use ambiguous.
    const beyond = [...this.#beyondTopLevel(module)].flatMap(([name, entities]) =>
      own.has(name) ? (links?.starred.get(name) ?? []) : entities,
    );
    return [...new Set([...ownEntities, ...beyond])];
  }

  /**
   * What `module` sees past its own top level, per name (top-level/star-imports.ts
   * `beyondTopLevel`): the one home of the order a free name resolves in, which every lookup reads.
   */
  #beyondTopLevel(module: ModuleId): ReadonlyMap<string, readonly Entity[]> {
    return memo(this.#beyond, module, () =>
      beyondTopLevel(this.#links.get(module)?.starred ?? new Map(), this.#preludeFor(module)),
    );
  }

  /** The names beyond `module`'s top level that denote one entity, each with it. */
  #unambiguous(module: ModuleId): ReadonlyMap<string, Entity> {
    return memo(this.#beyondOne, module, () => unambiguous(this.#beyondTopLevel(module)));
  }

  transientsOf(module: ModuleId): readonly VariableEntity[] {
    const local = this.local(module);
    return local === undefined ? [] : transientsOf(local);
  }

  moduleOf(entity: Entity): ModuleId | undefined {
    return moduleDeclaring(this.#locals, entity, this.#unseen);
  }

  itemModuleOf(node: NodeOf<string>): ModuleId | undefined {
    return moduleOfItemNode(this.#locals, node);
  }

  declarationModuleOf(node: NodeOf<string>): ModuleId | undefined {
    return moduleOfDeclarationNode(this.#locals, node);
  }

  isTopLevel(entity: Entity): boolean {
    return declaresAtTopLevel(this.#locals, entity);
  }

  /** The names visible at `offset` in `module`, resolved as a name written there would be. */
  visibleAt(module: ModuleId, offset: number): ReadonlyMap<string, Entity> {
    const links = this.#links.get(module);
    const tree = this.#program.modules.get(module)?.tree;
    if (links === undefined || tree === undefined) {
      return new Map();
    }
    const scoped = links.local.visibility.namesAt(tree, offset);
    const variants = this.variants
      .namesIn(module)
      .map((name) => [name, links.local.variantsNamed(name)] as const);
    const linked = [...scoped].map(
      ([name, entity]) => [name, resolvedImport(links, entity)] as const,
    );
    // A later entry hides an earlier one, as a free name resolves; an import that failed hides too.
    const visible = new Map<string, Entity | undefined>([
      ...variants,
      ...this.#unambiguous(module),
      ...linked,
    ]);
    return new Map(
      [...visible].flatMap(([name, entity]) => (entity === undefined ? [] : [[name, entity]])),
    );
  }

  diagnosticsOf(module: ModuleId): readonly Diagnostic[] {
    const links = this.#links.get(module);
    const tree = this.#program.modules.get(module)?.tree;
    return links === undefined || tree === undefined
      ? []
      : [...links.local.diagnostics, ...links.diagnostics].map((each) => diagnosticIn(tree, each));
  }

  /** Lexical function overloads are joined under the spelling visible to the calling module. */
  functionsNamed(module: ModuleId, name: string): readonly NamedFunction[] {
    return memo(
      memo(this.#overloads, module, () => new Map()),
      name,
      () => {
        const links = this.#links.get(module);
        return links === undefined
          ? []
          : scopeFunctions(this.#modules, links, name, this.topLevelNamed(module, name));
      },
    );
  }

  /** Resolves a module's free names, then the later parts of its qualified names. */
  #linkNames(id: ModuleId): void {
    const links = this.#links.get(id);
    if (links === undefined) {
      return;
    }
    for (const free of links.local.free) {
      this.#resolveFree(id, links, free);
    }
    refuseAmbiguousUses(links);
    checkPatternConstants(links, (text) => this.#beyondTopLevel(id).get(text));
    checkNegatedBindings(links);
    for (const head of links.local.linkedHeads) {
      this.#refuseFunctionHead(id, links, head);
    }
    for (const path of links.local.paths) {
      this.#resolvePath(id, links, path);
    }
  }

  /** The prelude's bindings as module `id` sees them: every module but the prelude itself. */
  #preludeFor(id: ModuleId): ReadonlyMap<string, Entity> | undefined {
    const { prelude } = this.#program.roles;
    if (prelude === undefined) {
      return intrinsicNames;
    }
    return prelude === id ? undefined : this.exportsOf(prelude);
  }

  #resolveFree(id: ModuleId, links: ModuleLinks, free: FreeName): void {
    const { name, role, miss, variants, mayBeImplicit } = free;
    const [beyond, ...others] = this.#beyondTopLevel(id).get(name.text) ?? [];
    if (others.length > 0) {
      links.diagnostics.push(binderDiagnostics.ambiguousName(name.span, name.text));
      return;
    }
    const isVariant = variants !== undefined && this.variants.namedIn(id, name.text).length > 0;
    const entity =
      beyond ??
      (isVariant ? variants : undefined) ??
      (role === 'callee' && miss === undefined ? this.#unseenFunction(id, name.text) : undefined);
    if (entity !== undefined) {
      links.resolved.set(
        name,
        beyond === undefined
          ? declaredName(entity)
          : outerBinding(this.#modules, links, name.text, entity),
      );
      return;
    }
    if (!mayBeImplicit) {
      links.diagnostics.push(unresolvedName(name, role === 'assignment', miss));
    }
  }

  /**
   * A name before a `.` that names imported or prelude functions: none of them can enclose it (§16).
   */
  #refuseFunctionHead(id: ModuleId, links: ModuleLinks, head: Identifier): void {
    const entity = this.boundNameOf(id, head)?.entity;
    if (entity?.kind === 'functions') {
      links.diagnostics.push(noOwnCall(head, undefined));
      links.refused.add(head);
    }
  }

  #unseenFunction(id: ModuleId, name: string): FunctionsEntity {
    const entity = unseenFunction(id, programModule(this.#program, id).tree.root.items, name);
    this.#unseen.add(entity);
    return entity;
  }

  #resolvePath(id: ModuleId, links: ModuleLinks, { parts, role }: QualifiedPath): void {
    const inExpression = role === 'expression';
    const [head, ...rest] = parts;
    let qualifier = head;
    let current = this.boundNameOf(id, head)?.entity;
    for (const part of rest) {
      const next = current === undefined ? undefined : this.#member(current, part, role, links);
      if (next === undefined) {
        // Outside an expression no check reads the parts before the last; in one, `x.y` reads a
        // value's member, which the checker reports. After a type, the parts are its associated
        // types (§5.2), which the checker resolves too.
        const associated = role === 'type' && current !== undefined && namesType(current);
        if (
          current !== undefined &&
          !inExpression &&
          !associated &&
          this.#qualifierOf(current) === undefined
        ) {
          links.diagnostics.push(binderDiagnostics.qualifiesNothing(part.span, qualifier.text));
        }
        return;
      }
      links.resolved.set(part, next);
      qualifier = part;
      current = next.entity;
    }
  }

  /** The part after `current` in a qualified name, when a module or an enum supplies it. */
  #member(
    current: Entity,
    part: Identifier,
    role: QualifiedPath['role'],
    links: ModuleLinks,
  ): BoundName | undefined {
    const qualifier = this.#qualifierOf(current);
    if (qualifier === undefined) {
      return;
    }
    if (qualifier.kind === 'namespace') {
      const module = this.namespaceModule(qualifier);
      return module === undefined ? undefined : importedName(this.#modules, links, module, part);
    }
    const variant = this.variants.of(qualifier.declaration, part.text);
    const associated = role === 'type' && declaresAssociated(qualifier.declaration, part);
    if (variant === undefined && role !== 'expression' && !associated) {
      const enumName = qualifier.declaration.name.text;
      links.diagnostics.push(binderDiagnostics.missingVariant(part.span, enumName, part.text));
    }
    return variant === undefined ? undefined : declaredName(variant);
  }

  /** What `entity` qualifies a name's next part through, an alias the enum it stands for. */
  #qualifierOf(entity: Entity): Qualifier | undefined {
    return qualifierOf(this.#aliasLookup, entity);
  }

  readonly #aliasLookup: AliasLookup = {
    moduleOf: (entity) => this.moduleOf(entity),
    topLevelNamed: (module, name) => this.topLevelNamed(module, name),
    exportOf: (namespace, name) => {
      const module = this.namespaceModule(namespace);
      return module === undefined ? undefined : this.exportsOf(module).get(name);
    },
  };

  /** The module a namespace's import loaded. */
  namespaceModule(namespace: NamespaceEntity): ModuleId | undefined {
    const importer = this.moduleOf(namespace);
    return (
      importer && this.#program.modules.get(importer)?.directiveTargets.get(namespace.declaration)
    );
  }

  namespaceMember(reader: ModuleId, namespace: NamespaceEntity, name: string): Entity | undefined {
    const source = this.namespaceModule(namespace);
    return source && nameFrom(this.#modules, source, { text: name }, reader)?.entity;
  }
}
