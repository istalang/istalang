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
 * witness, closed as lowering closes it. A requirement called on an `any` runs the witness of
 * whichever value was put into it, wherever: the conversion putting a value in leads from the
 * requirement to the witness the value carries, as a call choosing a witness does, and a top-level
 * constant's initializer makes such edges as a function's code does (run-code.ts).
 *
 * Checking stays lazy. A module's diagnostics follow edges only from its own functions and
 * constants, so only the bodies those edges reach are checked. A function that isn't generic has no
 * node, but its call may choose the witness closing a cycle. A cycle is reported at the calls
 * making its expanding edges, an edge from a requirement to its witness at the call choosing the
 * witness, or the value put into an `any`. Where only another module's calls make the expanding
 * edges and the cycle comes back only through calls of this module's (its witness of a requirement
 * the other module calls with a grown argument), it is reported at those calls: the other module's
 * check never reads this one, so no check would report it. Rejected: reporting at the expanding
 * call from the check of whichever module closes the cycle, which makes a module's diagnostics
 * depend on every module importing it.
 *
 * Whatever instantiates code asks the same of the code it has run so far (`Expansion.run`), a
 * function's and that of the constants it reads, module by module, before it makes an instance,
 * since following an endless one never ends: a build (used-code/index.ts), and a constant's call
 * lowered while the program is checked (constants/checked-clean.ts). It is a module's check over
 * the code run alone, so a cycle is reported at one place whoever asks. Rejected: a depth limit in
 * lowering instead of an edge here for each way a witness is chosen. A check lowers nothing, so it
 * would pass what a build refuses, and a limit has no call to report at, nor a depth that tells an
 * endless instantiation from a deep one.
 *
 * Four entries keep it incremental (docs/work/done/m6-m7/incremental-checking.md §1): the
 * requirement calls a function leaves its instantiation; a function's edges apart from where their
 * calls stand, which an edit of its body leaves equal unless it changes what it calls with what;
 * the module's expanding edges, the graph's verdict; and each function's reports, which alone read
 * where its calls stand.
 */

import { sameItems, sameProperties } from '../../../../../foundation/structures/equality.ts';
import { edgesReachedFrom } from '../../../../../foundation/structures/graphs/reachable.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { functionsOf } from '../../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Declaration } from '../../../../syntax/declarations/index.ts';
import type { Invalid, NodeOf } from '../../../../syntax/tree/node.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import type { CheckerDiagnostic } from '../../../contexts/diagnostic-about.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { ExpansionRun, RunCode } from '../../../surface/calls/expansion-run.ts';
import type { RequirementCall, ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import {
  type Closing,
  closedInside,
  closingIn,
  dispatchedWitnesses,
  instanceOf,
} from '../../../surface/calls/witness-closing/index.ts';
import { metRequirements } from '../../../types/traits/met-requirements.ts';
import { requiredFunctionsOf } from '../../../types/traits/trait-record.ts';
import type { Type } from '../../../types/type/index.ts';
import { growingAmong, isGeneric } from './edges.ts';
import {
  closedBy,
  type Edge,
  metEdges,
  type Reported,
  type SitedEdge,
  sameEdges,
  sameReported,
  usedBy,
} from './function-edges.ts';
import { type OpenCall, openRequirementCalls } from './open-requirement-calls.ts';
import { RunCodeReads, runCodeOf } from './run-code.ts';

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
  readonly #code: RunCodeReads;
  /** The edges each function's or constant's code makes, apart from their call sites, so an edit moving a call cuts off. */
  readonly #edges: EntryTable<CheckerNote, RunCode, readonly Edge[]>;
  /** The requirement calls each function's code reaches, through its callees too, left open. */
  readonly #requirements: (declaration: FunctionDeclaration) => readonly OpenCall[];
  /** The edges reported of the cycles through a module's generic functions: the graph's verdict. */
  readonly #endless: EntryTable<CheckerNote, ModuleId, readonly Reported[]>;
  /** The code each one's code runs: the functions, the witnesses its calls choose and its values carry among them, and the constants it reads. */
  readonly #runs: EntryTable<CheckerNote, RunCode, readonly RunCode[]>;
  /** Each one's reports, at the calls making its expanding edges. */
  readonly #reports: EntryTable<CheckerNote, RunCode, void, ModuleId>;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#code = new RunCodeReads(checker);
    this.#requirements = openRequirementCalls(checker);
    this.#edges = checker.entries.table({
      name: 'expansion edges',
      compute: (caller) => this.#sitedEdges(caller).map(({ site: _site, ...edge }) => edge),
      equal: sameEdges,
    });
    this.#endless = checker.entries.table({
      name: 'endless expansions',
      compute: (module) => this.#endlessAmong(this.#own(module)),
      equal: sameReported,
    });
    this.#runs = checker.entries.table({
      name: 'expansion runs',
      compute: (maker) => [
        ...new Set([...this.#functionsRun(maker), ...this.#code.constantsRead(maker)]),
      ],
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

  /** A run of functions nothing was added to yet, judged as it grows (the banner). */
  run(): ExpansionRun {
    const functions = new Set<FunctionDeclaration>();
    const run = new Set<RunCode>();
    const byModule = new Map<ModuleId, Set<RunCode>>();
    let endless = false;
    return {
      functions,
      isEndless: () => endless,
      add: (added) => {
        const grown = new Set<ModuleId>();
        const pending: RunCode[] = [...added];
        for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
          if (!run.has(next)) {
            run.add(next);
            if (next.kind === 'FunctionDeclaration') {
              functions.add(next);
            }
            const module = this.#checker.moduleOf(next);
            memo(byModule, module, () => new Set<RunCode>()).add(next);
            grown.add(module);
            pending.push(...this.#runs.get(next));
          }
        }
        const reported = [...grown].flatMap((module) =>
          this.#endlessAmong(byModule.get(module) ?? new Set()),
        );
        endless ||= reported.length > 0;
        const byMaker = Map.groupBy(reported, ({ edge }) => edge.maker);
        return new Map([...byMaker].map(([maker, each]) => [maker, this.#expanding(maker, each)]));
      },
    };
  }

  /**
   * The edges `judged`, functions of one module, make that are reported, among those their code
   * leads to: the expanding ones on a cycle, and every one on a cycle only they close
   * (`closedBy`). Where several of their calls choose one witness, those the cycle comes back to
   * make it, rather than those only entering it.
   */
  #endlessAmong(judged: ReadonlySet<RunCode>): readonly Reported[] {
    const reached = edgesReachedFrom<RunCode, Edge>(
      judged,
      (caller) => this.#edges.get(caller),
      ({ callee }) => (this.#isNode(callee) ? callee : undefined),
    );
    const { growing, componentOf } = growingAmong(reached);
    const onCycle = new Set<RunCode>(growing.map(({ caller }) => caller));
    const closed = closedBy(judged, reached, growing, componentOf);
    const endless = growing.flatMap((edge): Reported[] => {
      const grownBy = edge.expanding ? undefined : closed.get(componentOf(edge.from));
      const isReported = judged.has(edge.maker) && (edge.expanding || grownBy !== undefined);
      return isReported ? [{ edge, grownBy }] : [];
    });
    return endless.filter(
      ({ edge }) =>
        onCycle.has(edge.maker) ||
        !endless.some(
          (other) =>
            other.edge.from === edge.from &&
            other.edge.to === edge.to &&
            onCycle.has(other.edge.maker),
        ),
    );
  }

  /** The code `module` runs: its functions and its constants (run-code.ts). */
  #own(module: ModuleId): ReadonlySet<RunCode> {
    return new Set(runCodeOf(this.#checker.inputs.itemsOf(module)));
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

  /** Reports `maker`'s calls that make one of its module's reported edges, each call once. */
  #report(maker: RunCode, module: ModuleId): void {
    const endless = this.#endless.get(module).filter(({ edge }) => edge.maker === maker);
    for (const diagnostic of this.#expanding(maker, endless)) {
      this.#checker.report(module, diagnostic);
    }
  }

  /** The diagnostic of each call in `maker` making one of its edges `reported`. */
  #expanding(maker: RunCode, reported: readonly Reported[]): CheckerDiagnostic[] {
    if (reported.length === 0) {
      return [];
    }
    const bySite = new Map<NodeOf<string>, CheckerDiagnostic>();
    for (const { site, ...edge } of this.#sitedEdges(maker)) {
      const found = reported.find((each) => sameProperties(each.edge, edge));
      if (found !== undefined && !bySite.has(site)) {
        bySite.set(site, {
          ...checkerDiagnostics.expandingInstantiation(site.span, instantiatedBy(found.edge)),
          related: found.grownBy === undefined ? [] : this.#growthOf(found.grownBy),
        });
      }
    }
    return [...bySite.values()];
  }

  /** Where `edge`, an expanding one, is made: what a report at a call only closing its cycle adds. */
  #growthOf({ maker, ...edge }: Edge) {
    const made = this.#sitedEdges(maker).find(({ site: _site, maker: _maker, ...each }) =>
      sameProperties(each, edge),
    );
    const message = `'${instantiatedBy({ maker, ...edge })}' builds the type argument that grows here`;
    return made === undefined
      ? []
      : [{ message, module: this.#checker.moduleOf(maker), span: made.site.span }];
  }

  #functionsRun(maker: RunCode): readonly FunctionDeclaration[] {
    return this.#code
      .callsReached(maker)
      .flatMap(({ call }) => [
        call.function,
        ...metRequirements(this.#checker, call.witnesses).map(({ witness }) => witness.function),
        ...this.#witnessesRun(call).map((witness) => witness.function),
      ]);
  }

  /**
   * Every edge `maker`'s code makes, at its call: to each function it reaches, a requirement among
   * them, from each requirement whose witness a call chooses to the witness (`metEdges`), to each
   * witness no witness list chooses that the call runs (`#witnessesRun`), and from each requirement
   * to the witness a value it puts into an `any` carries in (run-code.ts). A constant has no type
   * parameter to give, so it makes only the edges leading from a requirement.
   */
  #sitedEdges(maker: RunCode): readonly SitedEdge[] {
    const used = (callee: FunctionDeclaration, typeArguments: readonly Type[]) =>
      maker.kind === 'FunctionDeclaration' ? usedBy(maker, callee, typeArguments) : [];
    return [
      ...this.#code
        .callsReached(maker)
        .flatMap(({ site, call }) =>
          [
            ...used(call.function, call.typeArguments),
            ...metEdges(this.#checker, call),
            ...this.#witnessesRun(call).flatMap((witness) =>
              witness.kind === 'function' ? used(witness.function, witness.typeArguments) : [],
            ),
          ].map((edge) => ({ ...edge, site })),
        ),
      ...this.#code.puts(maker).flatMap(({ site, required, witness }) =>
        usedBy(required, witness.function, witness.typeArguments).map((edge) => ({
          ...edge,
          site,
        })),
      ),
    ].map((edge) => ({ ...edge, maker }));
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

/**
 * The function `edge`'s report names as never done instantiating: the one whose code makes it, or,
 * made by a constant, which nothing instantiates, the one it leads to.
 */
function instantiatedBy({ maker, callee }: Edge): string {
  return (maker.kind === 'FunctionDeclaration' ? maker : callee).name.text;
}
