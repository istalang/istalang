/**
 * Member completion offers only what resolves where it is offered: every field or method offered
 * after a receiver's `.` or `?.`, written in, reads or calls without a member-resolution
 * diagnostic. Over the corpus's member accesses, and over receivers of every kind.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { invalidPrograms, runPrograms } from '../../../../../test/conformance/harness/tree.ts';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import { mentionsError } from '../../../../compiler/checker/types/parts/type-parts.ts';
import { checkProgram } from '../../../../compiler/checker/wiring/program/program-checking.ts';
import type { Program } from '../../../../compiler/program/program.ts';
import { isMethod } from '../../../../compiler/syntax/declarations/function-roles.ts';
import type { MemberAccess } from '../../../../compiler/syntax/expressions/access/index.ts';
import { callOfCallee } from '../../../../compiler/syntax/expressions/calls/readings.ts';
import { spanIn } from '../../../../compiler/syntax/tree/positions.ts';
import {
  ancestorsOf,
  nodesAt,
  nodesUnder,
  parentOf,
} from '../../../../compiler/syntax/tree/traversal.ts';
import {
  insideReportedError,
  type MainProgram,
  mainProgram,
  programAt,
} from '../../language-service.test-kit.ts';
import { completionsAt } from '../index.ts';

/**
 * What a call taking its receiver reports when its arguments, each `panic("")`, decide nothing:
 * several overloads take them (5003), or a type parameter only they give is left open (5100), or
 * is given `Never`, which meets none of its constraints (5101) and is no member of the union a
 * member parameter stands for one of (5131), as a keyed `op_index`'s key is (§10.2).
 */
const undecided = new Set([5003, 5100, 5101, 5131]);

/**
 * What a call taking a local whose type its uses still decide reports where nothing decides it
 * yet, as a probe replacing its first use leaves it: its type asked for at its literal (5300,
 * proposal 21 decision A1), away from the probe, so the probed program reporting more of them is
 * the probes' undecided answer.
 */
const askedForType = 5300;

/**
 * A member read or called after `.` or `?.`, in `main`: a probe takes the place of the access, or
 * of the call it is the callee of.
 */
interface MemberSite {
  readonly name: string;
  readonly main: MainProgram;
  readonly access: MemberAccess;
}

/**
 * The fields and methods offered at `site` that don't resolve when written in its place: each
 * offered member is written after the site's receiver, a method called with as many arguments as a
 * method of its name takes, each `panic("")`, which fits any parameter. It resolves when its name
 * then denotes a declaration, or when what is reported is only what such arguments leave undecided
 * among the functions taking the receiver (`undecided`); what is reported of the receiver alone,
 * ending before the name, is the receiver's. A site inside a reported error is aside: a probe there
 * may change the receiver it probes, as a local's uses decide its type (proposal 21).
 */
function unresolvedOffers({ main, access }: MemberSite): readonly string[] {
  if (insideReportedError(main)(access)) {
    return [];
  }
  const { program, module, tree } = main;
  const { text } = tree.source;
  const member = spanIn(tree, access.member.span);
  const offered = completionsAt(program, module, member.end).items.filter(
    ({ kind }) => kind === 'field' || kind === 'method',
  );
  const before = text.slice(spanIn(tree, access.target.span).start, member.start);
  const probes = offered.flatMap(({ name, kind }) =>
    kind === 'field'
      ? [{ name, text: `${before}${name}` }]
      : [...aritiesOf(program, name)].map((arity) => ({
          name,
          text: `${before}${name}(${Array.from({ length: arity }, () => 'panic("")').join(', ')})`,
        })),
  );
  if (probes.length === 0) {
    return [];
  }
  const replaced = spanIn(tree, callOf(main, access) ?? access.span);
  const head = `${text.slice(0, replaced.start)}(`;
  const starts = probes.map((_, index) =>
    probes.slice(0, index).reduce((at, probe) => at + probe.text.length + 2, head.length),
  );
  const probed = mainProgram(
    `${head}${probes.map((probe) => probe.text).join(', ')})${text.slice(replaced.end)}`,
  );
  const checker = checkProgram(probed.program);
  const typesAskedFor = (reported: readonly { readonly code: number }[]) =>
    reported.filter(({ code }) => code === askedForType).length;
  const asksForType =
    typesAskedFor(checker.diagnosticsOf(probed.module)) >
    typesAskedFor(checkProgram(program).diagnosticsOf(module));
  const resolves = ({ name, text: written }: (typeof probes)[number], start: number) => {
    const nameStart = start + written.indexOf(name, before.length);
    const probedName = nodesAt(probed.tree, nameStart).at(-1);
    if (probedName?.kind !== 'Identifier') {
      throw new Error(`No member at ${start} of the probed program.`);
    }
    const denoted = checker.lookup.denotationsOf(probed.module, probedName);
    const reported = checker
      .diagnosticsOf(probed.module)
      .filter(
        ({ span }) =>
          start <= span.start && nameStart < span.end && span.end <= start + written.length,
      )
      .map(({ code }) => code);
    // A receiver an earlier report left in error (a local whose uses disagree, 5310) calls
    // whatever it is offered silently, choosing nothing: no member missing.
    const probedAccess = parentOf(probed.tree, probedName);
    const receiver =
      probedAccess?.kind === 'MemberAccess'
        ? checker.lookup.bodyHolding(probed.module, probedAccess)?.typeOf(probedAccess.target)
        : undefined;
    return (
      denoted.some(({ declared }) => declared.kind === 'field' || declared.kind === 'function') ||
      (reported.length > 0 && reported.every((code) => undecided.has(code))) ||
      (reported.length === 0 &&
        (asksForType || (receiver !== undefined && mentionsError(receiver))))
    );
  };
  const resolved = new Set(
    probes.flatMap((probe, index) => (resolves(probe, starts[index] ?? 0) ? [probe.name] : [])),
  );
  return [...new Set(probes.map(({ name }) => name))].filter((name) => !resolved.has(name));
}

/** The call `access` is the callee of, if it is one. */
function callOf({ tree }: MainProgram, access: MemberAccess) {
  return callOfCallee(access, ancestorsOf(tree, access).slice(1))?.span;
}

/**
 * How many arguments besides its receiver each method named `name` takes, none when one of them
 * takes another argument by `&`: that argument must be a place of its parameter's type exactly,
 * which no probe can write in general, and the name is left out whole, as a probe at another
 * method's arity may still call the one taking `&` on the site's receiver.
 */
function aritiesOf(program: Program, name: string): ReadonlySet<number> {
  const methods = [...program.modules.values()].flatMap(({ tree }) =>
    nodesUnder(tree, tree.root).flatMap((node) =>
      node.kind === 'FunctionDeclaration' && node.name.text === name && isMethod(node)
        ? [node.parameters.slice(1).filter((each) => each.kind === 'Parameter')]
        : [],
    ),
  );
  const takesPlace = methods.some((others) =>
    others.some(({ type }) => type?.kind === 'ReferenceType'),
  );
  return new Set(takesPlace ? [] : methods.map((others) => others.length));
}

/**
 * The member sites of `main`, named `name`, a probe can stand in for: after `.` or `?.`, not
 * assigned to.
 */
function memberSites(name: string, main: MainProgram): readonly MemberSite[] {
  const { tree } = main;
  return nodesUnder(tree, tree.root).flatMap((node) => {
    if (node.kind !== 'MemberAccess' || node.target.span.from === node.target.span.to) {
      return [];
    }
    const operator = tree.source.text
      .slice(spanIn(tree, node.target.span).end, spanIn(tree, node.member.span).start)
      .trim();
    const replaced = callOfCallee(node, ancestorsOf(tree, node).slice(1)) ?? node;
    const holder = replaced && parentOf(tree, replaced);
    const isTarget = holder?.kind === 'Assignment' && holder.targets.includes(replaced as never);
    return (operator === '.' || operator === '?.') && !isTarget
      ? [{ name, main, access: node }]
      : [];
  });
}

/** The site of the member access whose member the cursor mark is at, in `lines`. */
function cursorSite(...lines: readonly string[]): MemberSite {
  const main = programAt(...lines);
  const access = nodesAt(main.tree, main.offset - 1).findLast(
    (node) => node.kind === 'MemberAccess',
  );
  if (access?.kind !== 'MemberAccess') {
    throw new Error('No member access at the cursor.');
  }
  return { name: 'main.ista', main, access };
}

/** Where `site` stands, for a failure to name: its program, offset and access as written. */
function siteText({ name, main, access }: MemberSite): string {
  const { start, end } = spanIn(main.tree, access.span);
  return `${name}@${start} ${main.tree.source.text.slice(start, end)}`;
}

const corpus = [...runPrograms, ...invalidPrograms];

/** The member site of the corpus program `name` whose access is written `written`. */
function corpusSite(name: string, written: string): MemberSite {
  const text = corpus.find((program) => program.name === name)?.text ?? '';
  const site = memberSites(name, mainProgram(text)).find((each) =>
    siteText(each).endsWith(` ${written}`),
  );
  if (site === undefined) {
    throw new Error(`No member access ${written} in ${name}.`);
  }
  return site;
}

describe('member completion offers only what resolves there', () => {
  const corpusSites = corpus.flatMap(({ name, text }) => memberSites(name, mainProgram(text)));

  it('shows a generic getter and its alias at the concrete receiver type', () => {
    const { program, module, offset } = programAt(
      'struct Box<T> { value: T }',
      'fn get actual<T>(self: Box<T>) -> T: self.value',
      '@AliasFor{"actual"} fn get old<U>(self: Box<U>) -> U',
      'fn read(x: Box<Int>): x.‸',
    );
    const offered = completionsAt(program, module, offset).items;
    expect(offered.find(({ name }) => name === 'actual')?.detail).toBe('Int');
    expect(offered.find(({ name }) => name === 'old')?.detail).toBe('Int');
  });

  it("offers a call's result the members its read found, though the call fails once settled", () => {
    const { program, module, offset } = programAt(
      'struct Phantom<T> { tag: Int }',
      'struct Plain { x: Int }',
      'fn kept<P: Default>() -> P: P.default()',
      'fn f() -> Int: kept<Phantom<Plain>>().ta‸g',
    );
    const offered = completionsAt(program, module, offset).items.map(({ name }) => name);
    expect(offered).toContain('tag');
  });

  it("offers a static function through a type indexed by a key, a field's own type", () => {
    const { program, module, offset } = programAt(
      'trait Node { fn Self.make(seed: Int) -> Self }',
      'fn build<S: { [_]: Node }>() -> S:',
      '  struct{for K in keyof(S): [K]: S[K].ma‸ke(1)}',
    );
    expect(completionsAt(program, module, offset).items.map(({ name }) => name)).toContain('make');
  });

  it('offers a static function through an indexed type every pass of a field loop has', () => {
    const { program, module, offset } = programAt(
      'trait Node { fn Self.make(seed: Int) -> Self }',
      'struct Tag { text: String }',
      'fn Tag.make(seed: Int) -> Tag: Tag{text: ""}',
      'fn build<S: { id: exactly Tag, [_]: Node }>() -> S:',
      '  struct{for K in keyof(S): [K]: S[K].ma‸ke(1)}',
    );
    expect(completionsAt(program, module, offset).items.map(({ name }) => name)).toContain('make');
  });

  it("offers what each pass's receiver has in a loop over a struct's fields", () => {
    const { program, module, offset } = programAt(
      'struct Pair { a: Int, b: String }',
      'fn f(pair: Pair):',
      '  for _, value in ...pair:',
      '    _ = [value].‸',
    );
    const offered = completionsAt(program, module, offset).items.map(({ name }) => name);
    expect(offered).toEqual(expect.arrayContaining(['map', 'length']));
  });

  it('at member accesses of the corpus', { timeout: longTestTimeout }, () => {
    fc.assert(
      fc.property(fc.constantFrom(...corpusSites), (site) => {
        expect(unresolvedOffers(site), siteText(site)).toEqual([]);
      }),
      { numRuns: 40, seed: -418_065_609 },
    );
  });

  it.each([
    ['10-expressions-and-operators/02-operators/keyed-members.ista', 'maybe?.city'],
    ['08-generics-and-traits/06-shapes/form-schema.ista', 'self.row.validate'],
    ['10-expressions-and-operators/02-operators/keyed-members.ista', 'self.m[key].scope'],
    ['10-expressions-and-operators/02-operators/invalid-keyed-members.ista', 'self.m[key].scope'],
    ['05-declarations/04-shared-structs/values-invalid-shared-structs.ista', 'log?->value.push'],
    ['10-expressions-and-operators/02-operators/keyed-reads.ista', 't.size'],
    ['08-generics-and-traits/02-traits/witness-fitting.ista', 't.put'],
    ['05-declarations/02-structs/invalid-getters.ista', 'self.n'],
  ])('at %s, %s', (name, written) => {
    expect(unresolvedOffers(corpusSite(name, written))).toEqual([]);
  });

  it('leaves aside a site inside a reported error, which a probe there may change', () => {
    const site = corpusSite(
      '07-variables-and-references/01-variables/invalid-local-uses.ista',
      'xs.push',
    );
    expect(insideReportedError(site.main)(site.access)).toBe(true);
  });

  it.each([
    ['a value always none', 'fn f() -> Int:', '  const m: String? = none', '  m?.‸', '  1'],
    ['a function value', 'fn f(g: fn() -> Int) -> Int:', '  g.‸', '  1'],
    ['a function named as a value', 'fn g() -> Int: 1', 'fn f() -> Int:', '  g.‸', '  1'],
    ['the function being declared', 'fn main():', '  main.‸'],
    ['an error-typed value', 'fn f() -> Int:', '  nope.‸', '  1'],
    ['a primitive', 'fn f(x: Int) -> Int:', '  x.‸', '  1'],
    ['a string', 'fn f(x: String) -> Int:', '  x.‸', '  1'],
    ['an optional', 'fn f(x: String?) -> Int:', '  x.‸', '  1'],
    ['inside an optional', 'fn f(x: String?) -> Int:', '  x?.‸', '  1'],
    ['an array', 'fn f(x: Array<Int>) -> Int:', '  x.‸', '  1'],
    ['a constrained type parameter', 'fn f<T: Stringable>(x: T) -> Int:', '  x.‸', '  1'],
    [
      "a requirement's own constrained type parameter",
      'trait Shower:',
      '  fn show<U: Stringable>(self: Self, u: U) -> String',
      'fn f<T: Shower>(x: T) -> String:',
      '  x.‸',
      '  ""',
    ],
    [
      'a union whose members meet a visible trait',
      'trait Named:',
      '  fn label(self: Self) -> String',
      'struct A:',
      '  a: Int',
      'struct B:',
      '  b: Int',
      'fn label(self: A) -> String: "a"',
      'fn label(self: B) -> String: "b"',
      'fn f(x: A | B) -> Int:',
      '  x.‸',
      '  1',
    ],
    ['a value that is no place', 'fn f() -> Int:', '  [1, 2].‸', '  1'],
    ['`?.` on a value that is not optional', 'fn f(x: Int) -> Int:', '  x?.‸', '  1'],
    [
      'a chain link reading an optional field',
      'struct Address:',
      '  city: String',
      'struct Person:',
      '  address: Address?',
      'fn f(p: Person?) -> Int:',
      '  p?.address.‸',
      '  1',
    ],
    [
      'a receiver not meeting generic self struct constraints or member bounds',
      'trait Wrapper:',
      '  fn wrap(self: Self) -> Int',
      'struct Plain:',
      '  value: Int',
      'fn inner<S: { [_]: Wrapper }>(self: S) -> Int: 0',
      'fn get tagged<S: { [_]: Wrapper }>(self: S) -> Int: 0',
      'fn picked<S in "a" | "b">(self: S) -> String: self',
      'fn f(p: Plain) -> Int:',
      '  p.‸',
      '  1',
    ],
  ])('after %s', (_, ...lines) => {
    expect(unresolvedOffers(cursorSite(...lines))).toEqual([]);
  });
});
