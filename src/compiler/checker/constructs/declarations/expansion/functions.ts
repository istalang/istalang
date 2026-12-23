/**
 * Generic functions that would need endlessly many instantiations (§8.1): `f<T>` calling
 * `f<Array<T>>` never stops making new ones.
 *
 * The expansion graph (edges.ts) takes its edges from calls here: a call inside generic `F` to
 * generic `G` gives `G`'s type parameters arguments built from `F`'s, and an expanding edge on a
 * cycle is reported at the call that makes it. Every call a function's code reaches counts
 * (rules/reach/index.ts): its body's and its parameters' defaults', the calls the language makes
 * for a construct, the defaults a struct literal leaves fields to, the calls a witness makes, and
 * the calls the type entries of the types it makes run. The functions a struct's fields read as
 * (§5.2) are nodes too, so a cycle through a field's default is one like any; so are the generic
 * functions a trait requires: a requirement call leads to the requirement, and where a call chooses
 * a witness, conformance leads from the requirement to it, its type parameters taking the
 * requirement's own. A requirement called on a type only an instantiation decides (a struct
 * condition's field, an associated type, a union) has no witness list: a function carries those its
 * code reaches, through its callees too, a cycle of them closed together
 * (foundation/structures/graphs/closed-sets.ts), and a call making the type known leads to the
 * witness, closed as lowering closes it.
 *
 * Checking stays lazy. A module's diagnostics follow edges only from its own functions, so only the
 * bodies those edges reach are checked. A function that isn't generic has no node, but its call may
 * choose the witness closing a cycle. A cycle is reported at the calls making its expanding edges, an edge from a
 * requirement to its witness at the call choosing the witness. A build judges the functions it runs
 * together instead (`expandingAmong`), so it also finds a cycle whose witness another module's
 * call chooses.
 *
 * Four entries keep it incremental (docs/work/done/m6-m7/incremental-checking.md §1): the
 * requirement calls a function leaves its instantiation; a function's edges apart from where their
 * calls stand, which an edit of its body leaves equal unless it changes what it calls with what;
 * the module's expanding edges, the graph's verdict; and each function's reports, which alone read
 * where its calls stand.
 */

import { sameItems, sameProperties } from '../../../../../foundation/structures/equality.ts';
import { closedSets } from '../../../../../foundation/structures/graphs/closed-sets.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import { functionsOf } from '../../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Declaration } from '../../../../syntax/declarations/index.ts';
import type { Invalid, NodeOf } from '../../../../syntax/tree/node.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import type { CheckerDiagnostic } from '../../../contexts/diagnostic-about.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { TraitCallOrigin } from '../../../resolution/conformance/union-traits.ts';
import type {
  FunctionCall,
  RequirementCall,
  ResolvedCall,
} from '../../../surface/calls/resolved-call.ts';
import {
  type Closing,
  closedInside,
  closingIn,
  dispatchedWitnesses,
  instanceOf,
} from '../../../surface/calls/witness-closing/index.ts';
import { awaitsInstantiation } from '../../../types/parts/knowing.ts';
import { metRequirements } from '../../../types/traits/met-requirements.ts';
import { requiredFunctionsOf } from '../../../types/traits/trait-record.ts';
import type { ParameterKey, Type } from '../../../types/type/index.ts';
import { type ArgumentEdge, argumentEdges, growingEdgesFrom } from './edges.ts';

/** An edge of the graph, leading from `caller` to `callee`, wherever the call making it stands. */
interface Edge extends ArgumentEdge {
  readonly caller: FunctionDeclaration;
  readonly callee: FunctionDeclaration;
  /**
   * The function whose code holds the call: `caller` itself, or, for an edge from a requirement to
   * its witness, the one whose call chooses the witness.
   */
  readonly maker: FunctionDeclaration;
}

/** An edge, at the call that makes it. */
interface SitedEdge extends Edge {
  readonly site: NodeOf<string>;
}

const sameEdges = sameItems<Edge>(sameProperties);

const genericFunctions = new WeakMap<
  readonly (Declaration | Invalid)[],
  ReadonlySet<FunctionDeclaration>
>();

/** The generic functions a module of `items` declares, or reads its fields as: asked per edge. */
function genericAmong(items: readonly (Declaration | Invalid)[]): ReadonlySet<FunctionDeclaration> {
  return memo(genericFunctions, items, () => new Set(functionsOf({ items }).filter(isGeneric)));
}

/** The expansion rule over one checker's program. */
export class Expansion {
  readonly #checker: CheckerContext;
  /** Each function's edges, apart from their call sites, so an edit moving a call cuts off. */
  readonly #edges: EntryTable<CheckerNote, FunctionDeclaration, readonly Edge[]>;
  /** The requirement calls each function's code reaches, through its callees too, left open. */
  readonly #requirements: (declaration: FunctionDeclaration) => readonly OpenCall[];
  /** The expanding edges on cycles through a module's generic functions: the graph's verdict. */
  readonly #endless: EntryTable<CheckerNote, ModuleId, readonly Edge[]>;
  /** The functions each function's code runs, the witnesses its calls choose among them. */
  readonly #runs: EntryTable<CheckerNote, FunctionDeclaration, readonly FunctionDeclaration[]>;
  /** Each function's reports, at the calls making its expanding edges. */
  readonly #reports: EntryTable<CheckerNote, FunctionDeclaration, void, ModuleId>;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#requirements = openRequirementCalls(checker);
    this.#edges = checker.entries.table({
      name: 'expansion edges',
      compute: (caller) => this.#sitedEdges(caller).map(({ site: _site, ...edge }) => edge),
      equal: sameEdges,
    });
    this.#endless = checker.entries.table({
      name: 'endless expansions',
      compute: (module) => {
        const own = this.#own(module);
        return this.#endlessFrom(own, own);
      },
      equal: sameEdges,
    });
    this.#runs = checker.entries.table({
      name: 'expansion runs',
      compute: (caller) => [...new Set(this.#functionsRun(caller))],
      equal: sameItems(),
    });
    this.#reports = checker.entries.table({
      name: 'expansion reports',
      compute: (caller, module) => this.#report(caller, module),
    });
  }

  /** Reports every call in a function of `module` that makes an expanding cycle. */
  check(module: ModuleId): void {
    for (const maker of this.#own(module)) {
      this.#reports.get(maker, module);
    }
  }

  /** The functions `caller`'s code runs, the witnesses its calls choose among them. */
  runsOf(caller: FunctionDeclaration): readonly FunctionDeclaration[] {
    return this.#runs.get(caller);
  }

  /**
   * The mistakes `check` reports for the functions among `functions` alone, by the function each
   * stands in: every cycle is among them where every function run is (`runsOf`).
   */
  expandingAmong(
    functions: ReadonlySet<FunctionDeclaration>,
  ): ReadonlyMap<FunctionDeclaration, readonly CheckerDiagnostic[]> {
    const byMaker = Map.groupBy(this.#endlessFrom(functions, functions), ({ maker }) => maker);
    return new Map(
      [...byMaker].map(([maker, endless]) => [maker, this.#expanding(maker, endless)]),
    );
  }

  /**
   * The expanding edges on cycles that `judged` make, among those the code of `roots` leads to.
   * Where several of their calls choose one witness, those the cycle comes back to make it, rather
   * than those only entering it.
   */
  #endlessFrom(
    roots: ReadonlySet<FunctionDeclaration>,
    judged: ReadonlySet<FunctionDeclaration>,
  ): readonly Edge[] {
    const growing = growingEdgesFrom(
      roots,
      (caller) => this.#edges.get(caller),
      ({ callee }) => (this.#isNode(callee) ? callee : undefined),
    );
    const onCycle = new Set(growing.map(({ caller }) => caller));
    const endless = growing.filter(({ expanding, maker }) => expanding && judged.has(maker));
    return endless.filter(
      (edge) =>
        onCycle.has(edge.maker) ||
        !endless.some(
          ({ from, to, maker }) => from === edge.from && to === edge.to && onCycle.has(maker),
        ),
    );
  }

  /** The functions `module` declares at its top level, or reads its fields as. */
  #own(module: ModuleId): ReadonlySet<FunctionDeclaration> {
    return new Set(functionsOf({ items: this.#checker.inputs.itemsOf(module) }));
  }

  /**
   * Whether `callee` is a node of the graph: a generic function its module declares at the top
   * level or reads its fields as, or a generic function a trait requires, which conformance leads
   * on to its witnesses; not a local function.
   */
  #isNode(callee: FunctionDeclaration): boolean {
    if (!isGeneric(callee)) {
      return false;
    }
    const module = this.#checker.moduleOf(callee);
    return (
      genericAmong(this.#checker.inputs.itemsOf(module)).has(callee) ||
      this.#required(module).has(callee)
    );
  }

  /** The functions the traits `module` declares require. */
  #required(module: ModuleId): ReadonlySet<FunctionDeclaration> {
    const items = this.#checker.inputs.itemsOf(module);
    return new Set(
      items.flatMap((item) =>
        item.kind === 'TraitDeclaration' ? requiredFunctionsOf(this.#checker, item) : [],
      ),
    );
  }

  /** Reports `maker`'s calls that make one of its module's expanding edges, each call once. */
  #report(maker: FunctionDeclaration, module: ModuleId): void {
    const endless = this.#endless.get(module).filter((edge) => edge.maker === maker);
    for (const diagnostic of this.#expanding(maker, endless)) {
      this.#checker.report(module, diagnostic);
    }
  }

  /** The diagnostic of each call in `maker` making one of its expanding edges `endless`. */
  #expanding(maker: FunctionDeclaration, endless: readonly Edge[]): readonly CheckerDiagnostic[] {
    if (endless.length === 0) {
      return [];
    }
    const sites = this.#sitedEdges(maker)
      .filter(({ site: _site, ...edge }) => endless.some((each) => sameProperties(each, edge)))
      .map((edge) => edge.site);
    return [...new Set(sites)].map((site) =>
      checkerDiagnostics.expandingInstantiation(site.span, maker.name.text),
    );
  }

  #functionsRun(caller: FunctionDeclaration): readonly FunctionDeclaration[] {
    return this.#checker
      .reachedCalls(caller)
      .flatMap(({ call }) => [
        call.function,
        ...metRequirements(this.#checker, call.witnesses).map(({ witness }) => witness.function),
        ...this.#witnessesRun(call).map((witness) => witness.function),
      ]);
  }

  /**
   * Every edge `caller`'s code makes, at its call: to each function it reaches, a requirement among
   * them, from each requirement whose witness a call chooses to the witness (`metEdges`), and to
   * each witness no witness list chooses that the call runs (`#witnessesRun`).
   */
  #sitedEdges(caller: FunctionDeclaration): readonly SitedEdge[] {
    return this.#checker
      .reachedCalls(caller)
      .flatMap(({ site, call }) =>
        [
          ...usedBy(caller, call.function, call.typeArguments),
          ...metEdges(this.#checker, call),
          ...this.#witnessesRun(call).flatMap((witness) =>
            witness.kind === 'function'
              ? usedBy(caller, witness.function, witness.typeArguments)
              : [],
          ),
        ].map((edge) => ({ ...edge, maker: caller, site })),
      );
  }

  /**
   * The witnesses `call` runs that no witness list chooses, as lowering closes them per instance: a
   * union's members' where it dispatches over a union; and, for the requirement calls its generic
   * callee reaches on a type only an instantiation decides (a struct condition's field, an
   * associated type, a union), the witness the instance it makes gives each.
   */
  #witnessesRun(call: ResolvedCall): readonly ResolvedCall[] {
    if (call.kind === 'requirement') {
      return this.#runBy(call, closingIn(undefined));
    }
    if (!isGeneric(call.function)) {
      return [];
    }
    const within = closingIn(instanceOf(call));
    return this.#requirements(call.function).flatMap((each) => this.#runBy(each, within));
  }

  /** What `requirement` runs closed inside `within`: its witness, or each member's of a union. */
  #runBy(requirement: RequirementCall, within: Closing): readonly ResolvedCall[] {
    const closed = closedInside(requirement, within, this.#checker);
    return closed.kind === 'function' ? [closed] : dispatchedWitnesses(closed, this.#checker);
  }
}

function isGeneric(declaration: FunctionDeclaration): boolean {
  return declaration.typeParameters.length > 0;
}

/** The edges `caller` makes using `callee` with `typeArguments`, from its own type parameters. */
function usedBy(
  caller: FunctionDeclaration,
  callee: FunctionDeclaration,
  typeArguments: readonly Type[],
): readonly Omit<Edge, 'maker'>[] {
  const own = new Set<ParameterKey>(typeParametersOf(caller.typeParameters));
  return argumentEdges(own, callee.typeParameters, typeArguments).map((edge) => ({
    ...edge,
    caller,
    callee,
  }));
}

/**
 * The edges conformance adds where `call` chooses the witnesses of its callee's constraints: from
 * each generic function a constraint's trait requires to the witness meeting it, whose type
 * arguments are built from the requirement's own (§8.2). A requirement call names the
 * requirement, so a cycle through a witness runs through the requirement it meets.
 */
function metEdges(checker: CheckerContext, call: ResolvedCall): readonly Omit<Edge, 'maker'>[] {
  return metRequirements(checker, call.witnesses).flatMap(({ required, witness }) =>
    usedBy(required, witness.function, witness.typeArguments),
  );
}

/**
 * The requirement calls `checker`'s functions' code reaches whose witness only an instantiation
 * decides: each one's own, and those its generic callees reach, closed inside the instance each
 * call makes, that stay open there.
 */
function openRequirementCalls(checker: CheckerContext) {
  const { typeKeys } = checker;
  return closedSets<CheckerNote, FunctionDeclaration, FunctionCall, OpenCall>(checker.entries, {
    name: 'expansion requirement calls',
    own: (declaration) =>
      checker
        .reachedCalls(declaration)
        .flatMap(({ call }) => (call.kind === 'requirement' && awaitsWitness(call) ? [call] : [])),
    identityOf: checker.typeKeys.identityOf,
    edgesOf: (declaration) =>
      checker
        .reachedCalls(declaration)
        .flatMap(({ call }) =>
          call.kind === 'function' && isGeneric(call.function) ? [call] : [],
        ),
    targetOf: (call) => call.function,
    through: (_caller, call, requirements) => {
      const within = closingIn(instanceOf(call));
      return requirements.flatMap((requirement) => {
        const closed = closedInside(requirement, within, checker);
        return closed.kind === 'requirement' && awaitsWitness(closed) ? [closed] : [];
      });
    },
    keyOf: (call) => openCallKey(typeKeys, call),
  });
}

/** A requirement call whose witness only an instantiation decides (`awaitsWitness`). */
type OpenCall = RequirementCall & { readonly requirement: TraitCallOrigin };

/** Equal for two open requirement calls alike: one requirement, on one type, at one instance. */
function openCallKey(
  typeKeys: CheckerContext['typeKeys'],
  { requirement, typeArguments }: OpenCall,
) {
  const { kind, member, on, through } = requirement;
  return [
    kind,
    member,
    ...[on, through, ...typeArguments].map((type) => typeKeys.typeKey(type)),
  ].join(' ');
}

/**
 * Whether only an instantiation decides the witness `call` runs: one on a type, computed or a
 * union, not known yet. A type parameter's trait bound has the witness its caller's list chooses
 * (`metEdges`), and one through an `any` is never decided.
 */
function awaitsWitness(call: RequirementCall): call is OpenCall {
  return call.requirement.kind !== 'traitBound' && awaitsInstantiation(call.requirement.on);
}
