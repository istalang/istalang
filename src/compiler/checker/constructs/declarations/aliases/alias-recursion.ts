/**
 * Which aliases refer to themselves (§4.6), read from what their bodies name before any type is
 * resolved: resolving an alias's body needs to know first whether a use of it inside stands for the
 * alias (a placeholder while its group closes) or would resolve the body again (a cycle, reported
 * where aliases resolve).
 *
 * - A reference to an alias is guarded, unguarded or blocking as it stands (alias-standings.ts).
 * - An alias's argument stands where the alias's body puts its parameter (`parameterStandings`):
 *   guarded only where every use of it there is, so `Id<A>` for `type Id<T> = T` stands as `A`
 *   does. A type `match` alias's argument the match inspects (a case pattern other than `_` or a
 *   bare `infer`) must be known first; else it stands as every case's type uses it, or what each
 *   case infers from it whole.
 * - An alias is recursive when a chain of references from its body reaches it again, and every
 *   such chain passes a guarded reference and no blocking one. One reached again through unguarded
 *   or blocking references names no type: its resolution is a cycle (5106).
 * - Its group is the aliases recursive with it, each reaching the other: they close together.
 * - Regular: each reference to an alias of its cycle passes the referring alias's own type
 *   parameters, in order. Any other would need endlessly many types, or types the alias was never
 *   written for, so it is reported (5128) and the alias stands for the error type.
 * - Only an alias declared at the top level whose body is a type takes part: an associated type,
 *   and an alias whose body is a type `match`, keep their own rules.
 */

import { nodesReachedFrom } from '../../../../../foundation/structures/graphs/reachable.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeAliasDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import {
  type TypeParameter,
  typeParametersOf,
} from '../../../../syntax/declarations/type-parameters.ts';
import type { NamedType, TypeNode } from '../../../../syntax/types/index.ts';
import type { TypeMatch } from '../../../../syntax/types/type-matches.ts';
import { inferTypesIn } from '../../../../syntax/types/type-matches.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { isMatchAlias } from '../../../types/type/computed-types.ts';
import { namedPathOf } from '../../../types/written/names/named-paths.ts';
import { type AliasReference, componentThrough } from './alias-cycles.ts';
import {
  jointStanding,
  type Standing,
  typeChildrenOf,
  unguardedStanding,
} from './alias-standings.ts';

/** A regular recursive alias retains only the declaration naming its component. */
type AliasRecursion =
  | { readonly kind: 'none' | 'cycle' | 'irregular' }
  | { readonly kind: 'recursive'; readonly representative: TypeAliasDeclaration };

/** The group closing and an incremental reader both distinguish exactly these verdicts. */
function sameRecursion(a: AliasRecursion, b: AliasRecursion): boolean {
  return a.kind === 'recursive'
    ? b.kind === 'recursive' && a.representative === b.representative
    : a.kind === b.kind;
}

export class AliasRecursions {
  readonly #checker: CheckerContext;
  readonly #moduleOf: (alias: TypeAliasDeclaration) => ModuleId;
  readonly #references: EntryTable<CheckerNote, TypeAliasDeclaration, readonly AliasReference[]>;
  readonly #recursions: EntryTable<CheckerNote, TypeAliasDeclaration, AliasRecursion>;
  readonly #parameterStandings: EntryTable<CheckerNote, TypeAliasDeclaration, readonly Standing[]>;

  constructor(checker: CheckerContext, moduleOf: (alias: TypeAliasDeclaration) => ModuleId) {
    this.#checker = checker;
    this.#moduleOf = moduleOf;
    this.#references = checker.entries.table({
      name: 'alias references',
      compute: (alias) => this.#referencesOf(alias),
    });
    this.#recursions = checker.entries.table({
      name: 'alias recursion',
      compute: (alias) => this.#recursionOf(alias),
      equal: sameRecursion,
    });
    this.#parameterStandings = checker.entries.table({
      name: 'alias parameter standings',
      compute: (alias) => this.#standingsOf(alias),
      // A parameter reached again while its standing is found stands unguarded.
      cyclic: {
        standIn: (alias) => typeParametersOf(alias.typeParameters).map(() => unguardedStanding),
      },
    });
  }

  /**
   * The regular recursive members of this component, rooted in written depth-first order.
   * Reading every reached alias also contributes its irregularity diagnostics in that order.
   */
  groupOf(alias: TypeAliasDeclaration): readonly TypeAliasDeclaration[] {
    const component = this.recursionOf(alias);
    if (component.kind !== 'recursive') {
      return unreachable('Only a recursive alias closes a group of bodies.');
    }
    const reached = nodesReachedFrom([alias], (from) =>
      this.#references
        .get(from)
        .map(({ to }) => to)
        .reverse(),
    );
    return [...reached].filter(
      (each) => each === alias || sameRecursion(this.recursionOf(each), component),
    );
  }

  /** Whether `node` writes a reference to one of `aliases`, at any depth, in `module`. */
  writesReference(
    module: ModuleId,
    node: TypeNode,
    aliases: ReadonlySet<TypeAliasDeclaration>,
  ): boolean {
    if (node.kind === 'NamedType') {
      const { entity } = namedPathOf(this.#checker.bindings, module, node);
      if (
        entity?.kind === 'type' &&
        entity.declaration.kind === 'TypeAliasDeclaration' &&
        aliases.has(entity.declaration)
      ) {
        return true;
      }
    }
    return typeChildrenOf(node, () => []).some(({ child }) =>
      this.writesReference(module, child, aliases),
    );
  }

  /** What `alias`'s body makes of it (the banner); an irregular one is reported once. */
  recursionOf(alias: TypeAliasDeclaration): AliasRecursion {
    return isMatchAlias(alias) ? { kind: 'none' } : this.#recursions.get(alias);
  }

  #recursionOf(alias: TypeAliasDeclaration): AliasRecursion {
    const component = componentThrough(alias, this.#references.get);
    if (component.kind !== 'guarded') {
      return component;
    }
    const irregular = this.#irregularReference(alias, component.edges);
    if (irregular === undefined) {
      // The least declaration identity names this group whichever alias the query started from.
      const { identityOf } = this.#checker.typeKeys;
      const representative = component.edges.reduce(
        (least, { from }) => (identityOf(from) < identityOf(least) ? from : least),
        alias,
      );
      return { kind: 'recursive', representative };
    }
    const named = irregular.path.at(-1)?.text ?? alias.name.text;
    this.#checker.report(
      this.#moduleOf(alias),
      checkerDiagnostics.irregularAlias(alias.name.span, alias.name.text, named),
    );
    return { kind: 'irregular' };
  }

  /**
   * The first reference in `alias`'s body to an alias of its cycle that doesn't pass `alias`'s own
   * type parameters, in order; undefined when every one does.
   */
  #irregularReference(
    alias: TypeAliasDeclaration,
    edges: readonly AliasReference[],
  ): NamedType | undefined {
    const module = this.#moduleOf(alias);
    const { bindings } = this.#checker;
    const passesOwn = ({ typeArguments }: NamedType): boolean =>
      typeArguments.length === alias.typeParameters.length &&
      typeArguments.every((argument, index) => {
        if (argument.kind !== 'NamedType') {
          return false;
        }
        const { entity, members: path } = namedPathOf(bindings, module, argument);
        return (
          path.length === 0 &&
          argument.typeArguments.length === 0 &&
          entity?.kind === 'type' &&
          entity.declaration === alias.typeParameters[index]
        );
      });
    return edges.find(({ from, node }) => from === alias && !passesOwn(node))?.node;
  }

  /** The references to aliases taking part in recursion that `alias`'s body makes. */
  #referencesOf(alias: TypeAliasDeclaration): readonly AliasReference[] {
    const body = alias.type;
    if (body.kind === 'TypeMatch') {
      return [];
    }
    const module = this.#moduleOf(alias);
    return this.#namedIn(module, body, unguardedStanding).flatMap(({ node, standing }) => {
      const { entity, members } = namedPathOf(this.#checker.bindings, module, node);
      return entity?.kind === 'type' &&
        entity.declaration.kind === 'TypeAliasDeclaration' &&
        !isMatchAlias(entity.declaration)
        ? [
            {
              node,
              from: alias,
              to: entity.declaration,
              guarded: standing.guards,
              // `A.Data` needs `A` known first.
              blocking: standing.blocks || members.length > 0,
            },
          ]
        : [];
    });
  }

  /** Each named type `node` writes, at any depth, innermost first, with how it stands there. */
  #namedIn(
    module: ModuleId,
    node: TypeNode,
    standing: Standing,
  ): readonly { readonly node: NamedType; readonly standing: Standing }[] {
    const named: { readonly node: NamedType; readonly standing: Standing }[] = [];
    const visit = (each: TypeNode, at: Standing): void => {
      const children = typeChildrenOf(each, (argumentsOf) =>
        this.#argumentStandings(module, argumentsOf),
      );
      for (const { child, guards, blocks } of children) {
        visit(child, { guards: at.guards || guards, blocks: at.blocks || blocks });
      }
      if (each.kind === 'NamedType') {
        named.push({ node: each, standing: at });
      }
    };
    visit(node, standing);
    return named;
  }

  /**
   * How each type argument `node` writes stands (the banner): where the alias it names puts its
   * parameter; guarded for any other type, which builds a type from them.
   */
  #argumentStandings(module: ModuleId, node: NamedType): readonly Standing[] {
    const { entity, members } = namedPathOf(this.#checker.bindings, module, node);
    return members.length === 0 &&
      entity?.kind === 'type' &&
      entity.declaration.kind === 'TypeAliasDeclaration'
      ? this.#parameterStandings.get(entity.declaration)
      : [];
  }

  /** How each of `alias`'s parameters stands in its body (the banner), in order. */
  #standingsOf(alias: TypeAliasDeclaration): readonly Standing[] {
    const module = this.#moduleOf(alias);
    const body = alias.type;
    return typeParametersOf(alias.typeParameters).map((parameter) =>
      body.kind === 'TypeMatch'
        ? this.#matchStanding(module, body, parameter)
        : jointStanding(this.#usesOf(module, body, [parameter])),
    );
  }

  /**
   * How `parameter` stands in the type `match` `body`: known first where a case inspects the
   * subject holding it; else as every case's type uses it, or what the case infers from it whole.
   */
  #matchStanding(module: ModuleId, body: TypeMatch, parameter: TypeParameter): Standing {
    const inSubject = this.#usesOf(module, body.subject, [parameter]).length > 0;
    const cases = body.cases.flatMap((each) => (each.kind === 'TypeCase' ? [each] : []));
    const inspects = cases.some(
      ({ pattern }) => pattern.kind !== 'WildcardPattern' && pattern.kind !== 'InferType',
    );
    if (inSubject && inspects) {
      return { guards: false, blocks: true };
    }
    return jointStanding(
      cases.flatMap((each) =>
        this.#usesOf(module, each.type, [
          parameter,
          ...(inSubject ? inferTypesIn(each.pattern).map((infer) => infer.parameter) : []),
        ]),
      ),
    );
  }

  /** How each use of one of `parameters` in `node`, the whole of a type, stands there. */
  #usesOf(
    module: ModuleId,
    node: TypeNode,
    parameters: readonly TypeParameter[],
  ): readonly Standing[] {
    return this.#namedIn(module, node, unguardedStanding).flatMap(({ node: named, standing }) => {
      const { entity, members } = namedPathOf(this.#checker.bindings, module, named);
      return members.length === 0 &&
        entity?.kind === 'type' &&
        entity.declaration.kind === 'TypeParameter' &&
        parameters.includes(entity.declaration)
        ? [standing]
        : [];
    });
  }
}
