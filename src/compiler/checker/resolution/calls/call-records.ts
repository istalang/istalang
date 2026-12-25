/**
 * The calls a body makes, recorded per pass as every record of a node is (passes.ts): the function
 * each call site calls, and the functions it chose among, in the order considered, which tools
 * read; and apart from them, the function each naming of one as a value names (§6.4), which calls
 * nothing where it stands; and the elements assignments end at, whose `op_setIndex` is called once
 * the value written is known.
 */

import type { CallRecord, EndElement } from '../../contexts/body/unit-records.ts';
import type { Pass, Passes, PassRecords, PassTable } from '../../contexts/passes/passes.ts';
import type { FunctionNaming, ResolvedSite } from '../../surface/calls/call-sites.ts';
import type { CallCandidate, ResolvedCall } from '../../surface/calls/resolved-call.ts';

/** The calls one body makes, by site. */
export class CallRecords implements CallRecord {
  readonly #resolved: PassTable<ResolvedSite, ResolvedCall>;
  readonly #values: PassTable<FunctionNaming, ResolvedCall>;
  readonly #candidates: PassTable<ResolvedSite, readonly CallCandidate[]>;
  readonly #ends: PassTable<EndElement['node'], EndElement>;

  constructor(passes: Passes) {
    this.#resolved = passes.table((call, by) => by.call(call));
    this.#values = passes.table((call, by) => by.call(call));
    this.#candidates = passes.table();
    this.#ends = passes.table();
  }

  record(site: ResolvedSite, call: ResolvedCall): void {
    this.#resolved.set(site, call);
  }

  of(site: ResolvedSite): ResolvedCall | undefined {
    return this.#resolved.get(site);
  }

  /** The calls as `pass` sees them. */
  at(pass: Pass): PassRecords<ResolvedSite, ResolvedCall> {
    return this.#resolved.at(pass);
  }

  /** Every call of every pass, with its site. */
  entries(): readonly (readonly [ResolvedSite, ResolvedCall])[] {
    return this.#resolved.entries();
  }

  recordEnd(element: EndElement): void {
    this.#ends.set(element.node, element);
  }

  endOf(node: EndElement['node']): EndElement | undefined {
    return this.#ends.get(node);
  }

  recordValue(naming: FunctionNaming, named: ResolvedCall): void {
    this.#values.set(naming, named);
  }

  valueOf(naming: FunctionNaming): ResolvedCall | undefined {
    return this.#values.get(naming);
  }

  /** The functions named as values as `pass` sees them. */
  valuesAt(pass: Pass): PassRecords<FunctionNaming, ResolvedCall> {
    return this.#values.at(pass);
  }

  /** Every function named as a value in every pass, with its naming. */
  valueEntries(): readonly (readonly [FunctionNaming, ResolvedCall])[] {
    return this.#values.entries();
  }

  recordCandidates(site: ResolvedSite, candidates: readonly CallCandidate[]): void {
    this.#candidates.set(site, candidates);
  }

  candidatesAt(site: ResolvedSite, pass?: Pass): readonly CallCandidate[] {
    return this.#candidates.get(site, pass) ?? [];
  }
}
