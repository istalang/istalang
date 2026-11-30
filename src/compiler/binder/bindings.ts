/** Public and lexical bindings (§13.1) preserve declaration identity and the spelling contributed
 * by each route. Editor queries need both after overload selection. */

import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import type { PrimitiveName } from '../../foundation/language/primitives.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../program/module-ids.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import type { ImportItem } from '../syntax/declarations/module-directives.ts';
import type { BlockLambda, Lambda } from '../syntax/expressions/closures/lambdas.ts';
import type { Identifier, NodeOf } from '../syntax/tree/node.ts';
import type { Entity } from './entities/index.ts';
import type { NamespaceEntity } from './entities/namespaces.ts';
import type { TypeEntity, VariantEntity, VariantsEntity } from './entities/types.ts';
import type { VariableEntity } from './entities/variables.ts';

interface AliasPlace {
  readonly module: ModuleId;
  readonly name: Identifier;
}

/** A spelling may come from the declaration or from an explicit import or re-export alias. */
export type NameOrigin = 'declaration' | AliasPlace;

/** The declaration(s) attached to one route through a public name. */
export interface NameBinding {
  readonly entity: Entity;
  readonly spelling: NameOrigin;
}

export interface BoundName {
  readonly entity: Entity;
  readonly bindings: readonly NameBinding[];
}

export type Publication = (
  | BoundName
  | { readonly entity: undefined; readonly bindings: readonly NameBinding[] }
) & {
  /** The first independent route to each original declaration set, in written order.
   * A single forwarding edge leaves its source responsible for its internal clashes. */
  readonly routes: ReadonlyMap<ImportItem | undefined, readonly Entity[]>;
};

/** Each site at which previously independent originals first meet under this public spelling. */
export function* introductionsOf(publication: Publication) {
  if (publication.routes.size < 2) {
    return;
  }
  let earlier: readonly Entity[] = [];
  for (const [site, added] of publication.routes) {
    if (site !== undefined && earlier.length > 0) {
      yield { site, added, earlier };
    }
    earlier = [...earlier, ...added];
  }
}

const direct = new WeakMap<Entity, BoundName>();

export function declaredName(entity: Entity): BoundName {
  return memo(direct, entity, () => ({ entity, bindings: [{ entity, spelling: 'declaration' }] }));
}

export function asBinding(publication: Publication | undefined): BoundName | undefined {
  return publication?.entity === undefined ? undefined : publication;
}

export function aliasName(bound: BoundName, spelling: NameOrigin): BoundName {
  return { entity: bound.entity, bindings: [{ entity: bound.entity, spelling }] };
}

export interface NamedFunction {
  readonly declaration: FunctionDeclaration;
  readonly name: string;
  readonly origins: readonly NameOrigin[];
}

/** The names of a whole program, bound. */
export interface Bindings {
  /**
   * What `name` in `module` denotes: a reference's entity, or the entity a declaring name
   * introduces. Undefined when it denotes nothing (a diagnostic says why), and for a member the
   * checker resolves by type, such as `x.field` or `Duration.zero`.
   */
  readonly entityOf: (module: ModuleId, name: Identifier) => Entity | undefined;
  /** The standard declaration of an intrinsic type in this program, if supplied. */
  readonly primitiveNamed: (name: PrimitiveName) => TypeEntity | undefined;
  /** The module a namespace import loaded, and a member the reader can name through it (§13.1). */
  readonly namespaceModule: (namespace: NamespaceEntity) => ModuleId | undefined;
  readonly namespaceMember: (
    reader: ModuleId,
    namespace: NamespaceEntity,
    name: string,
  ) => Entity | undefined;
  /** Public names and their contributing bindings, including conflicts (§13.1). */
  readonly publicationsOf: (module: ModuleId) => ReadonlyMap<string, Publication>;
  readonly exportsOf: (module: ModuleId) => ReadonlyMap<string, Entity>;
  /**
   * The module declaring `entity`, at its top level or inside a declaration; argument-dependent
   * lookup starts there (§13.1). Undefined for what no module declares: a primitive type, or the
   * candidates of a bare variant.
   */
  readonly moduleOf: (entity: Entity) => ModuleId | undefined;
  /** Whether `entity` is one of its module's top-level names rather than declared inside one. */
  readonly isTopLevel: (entity: Entity) => boolean;
  /**
   * The module whose item, or item's type parameter, trait member, associated type or field
   * function, `node` is; undefined for a local declaration, or one this program doesn't hold.
   */
  readonly itemModuleOf: (node: NodeOf<string>) => ModuleId | undefined;
  /**
   * The module declaring `node`, an item's part as `itemModuleOf` finds or a declaration inside an
   * item: a variable, a local function, a type parameter; undefined for one this program doesn't
   * hold.
   */
  readonly declarationModuleOf: (node: NodeOf<string>) => ModuleId | undefined;
  /**
   * The names visible at `offset` in `module`, each with what it denotes there: its scopes'
   * (§7.1), its top level's and imports', then the prelude's exports, then, for any other name an
   * enum the module's own program loads has a variant by, those variants, in the order a free name
   * resolves.
   */
  readonly visibleAt: (module: ModuleId, offset: number) => ReadonlyMap<string, Entity>;
  /** A function set's overloads, the prelude's of the same name joined (§13.1). */
  readonly functionsNamed: (module: ModuleId, name: string) => readonly NamedFunction[];
  /** The variants a bare name may be, of which the expected type picks one (§5.3). */
  readonly candidatesOf: (variants: VariantsEntity) => readonly VariantEntity[];
  /**
   * The variable the async function `node` of `module` holds its own call in (§16); undefined
   * unless its name before a `.` reads it.
   */
  readonly ownCallOf: (
    module: ModuleId,
    node: FunctionDeclaration | Lambda,
  ) => VariableEntity | undefined;
  /** The variable the block lambda `node` of `module` declares its `it` in (§6.5). */
  readonly implicitParameterOf: (module: ModuleId, node: BlockLambda) => VariableEntity | undefined;
  /**
   * What `name` denotes at the top level of `module`: a declaration or import of its own, or the
   * prelude's. Operators and method calls look up their function's name this way (§6.2, §10.2),
   * since nothing binds it in the tree.
   */
  readonly topLevelNamed: (module: ModuleId, name: string) => Entity | undefined;
  /** Every name the top level of `module` sees, each denoting what `topLevelNamed` finds for it. */
  readonly topLevelNames: (module: ModuleId) => readonly string[];
  /**
   * Every entity the top level of `module` brings in, those of a name whose use would be ambiguous
   * included: its own declarations and imports, what its `*` imports bind, and the prelude's exports
   * no name of its own hides. `topLevelNames` leaves out the ambiguous names.
   */
  readonly topLevelEntities: (module: ModuleId) => readonly Entity[];
  /** The transients `module` declares (§7.1), wherever the function bodies they lead stand. */
  readonly transientsOf: (module: ModuleId) => readonly VariableEntity[];
  /**
   * The import or re-export that introduced a spelling for references and rename (§13.1).
   * Several distinct routes may expose the same declaration through independent names.
   */
  readonly originsOf: (module: ModuleId, name: Identifier) => readonly NameBinding[];
  readonly diagnosticsOf: (module: ModuleId) => readonly Diagnostic[];
}
