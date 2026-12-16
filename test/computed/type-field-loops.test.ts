/**
 * Field loops over a type (docs/proposals/done/17-type-field-loops.md, spec §11.2): `for K in keyof(S)` runs
 * once per field of `S` with no value to read, `K` a member parameter the loop declares, read as
 * its key's value; static functions are called through `S[K]`; and every member parameter over
 * literal types reads as its value (§8.1).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../main-runs.test-kit.ts';
import { longTestTimeout } from '../timeouts.ts';
import { hoverCodeAt } from '../written-types.test-kit.ts';
import { declaredPlacesAt, generatedFieldsArbitrary } from './computed.test-kit.ts';

/** Runs `lines` as `main`'s body, giving a String, after `declarations`. */
async function runText(
  lines: readonly string[],
  declarations: readonly string[],
): Promise<unknown> {
  return await mainGives('String', lines.join('\n'), ...declarations);
}

describe('the commute law of a loop over a type', () => {
  it('agrees: generic and instantiated, over the concrete struct, and written out by hand', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(generatedFieldsArbitrary, async (fields) => {
        const declared = fields.map((field) => `${field.name}: ${field.type}`).join(', ');
        const value = `Generated{${fields.map((field) => `${field.name}: ${field.value}`).join(', ')}}`;
        const byHand = fields
          .map((field) => field.name)
          .toSorted()
          .map((name) => `\`${name}=\${s.${name}}\``);
        const declarations = [
          `struct Generated { ${declared} }`,
          'fn generic<S: { [_]: Stringable }>(s: S) -> String:',
          '  [for K in keyof(S): `${K}=${s[K]}`].join(";")',
          'fn concrete(s: Generated) -> String:',
          '  [for K in keyof(Generated): `${K}=${s[K]}`].join(";")',
          `fn written(s: Generated) -> String: [${byHand.join(', ')}].join(";")`,
        ];
        const lines = [`const s = ${value}`, '`${generic(s)}|${concrete(s)}|${written(s)}`'];
        const [generic, concrete, written] = String(await runText(lines, declarations)).split('|');
        expect(generic).toBe(written);
        expect(concrete).toBe(written);
      }),
      { numRuns: 25 },
    );
  });
});

describe('a loop over a type in an editor', () => {
  it("hovers its key and S[K] as every pass's, joined", () => {
    const loop = (cursor: string) => [
      'struct P { b: String, a: Int }',
      'fn f():',
      '  for K in keyof(P):',
      `    const x: ${cursor} = P{b: "", a: 0}[K]`,
      '    _ = x',
    ];
    expect(hoverCodeAt(...loop('P[‸K]'))).toEqual(['(type) "a" | "b"']);
    expect(hoverCodeAt(...loop('P‸[K]'))).toEqual(['Int | String']);
    const narrowed = [
      'struct P { b: String, a: Int }',
      'fn f():',
      '  for K in keyof(P):',
      '    if K == "a": _ = ‸K',
    ];
    expect(hoverCodeAt(...narrowed)).toEqual(['(type) "a"']);
    const staticCall = [
      'struct Leaf { value: Int }',
      'fn Leaf.count() -> Int: 1',
      'struct Tag { text: String }',
      'fn Tag.count() -> Int: 2',
      'struct P { a: Leaf, b: Tag }',
      'fn f() -> { a: Int, b: Int }:',
      '  struct{for K in keyof(P): [K]: P[K].count()}',
    ];
    expect(
      hoverCodeAt(...staticCall.slice(0, -1), '  struct{for K in keyof(P): [‸K]: P[K].count()}'),
    ).toEqual(['(type) "a" | "b"']);
    expect(
      hoverCodeAt(...staticCall.slice(0, -1), '  struct{for K in keyof(P): [K]: P[‸K].count()}'),
    ).toEqual(['(type) "a" | "b"']);
    expect(
      hoverCodeAt(...staticCall.slice(0, -1), '  struct{for K in keyof(P): [K]: P‸[K].count()}'),
    ).toEqual(['Leaf | Tag']);
    const constrained = [
      'trait Shown { fn shown(self: Self) -> String }',
      'fn f<S: { id: Int, [_]: Shown }>(s: S):',
      '  for ‸K in keyof(S):',
      '    const x: S[K] = s[K]',
      '    _ = x',
    ];
    expect(hoverCodeAt(...constrained)).toEqual(['(type) "id" | K']);
    expect(
      hoverCodeAt(
        'trait Shown { fn shown(self: Self) -> String }',
        'fn f<S: { id: Int, [_]: Shown }>(s: S):',
        '  for K in keyof(S):',
        '    const x: S‸[K] = s[K]',
        '    _ = x',
      ),
    ).toEqual(['S["id"] | S[K]']);
    const associated = [
      'struct Count { n: Int }',
      'fn Count.zero() -> Count: Count{n: 0}',
      'struct Label { t: String }',
      'fn Label.zero() -> Label: Label{t: ""}',
      'struct A:',
      '  type Data = Count',
      'struct B:',
      '  type Data = Label',
      'struct P { a: A, b: B }',
      'fn f() -> { a: Count, b: Label }:',
      '  struct{for K in keyof(P): [K]: P[K].‸Data.zero()}',
    ];
    expect(hoverCodeAt(...associated)).toEqual(['(type) A.Data = Count', '(type) B.Data = Label']);
    expect(declaredPlacesAt(...associated)).toEqual(['main:145', 'main:175']);
    const constrainedAssociated = (cursor: string) => [
      'trait HasData:',
      '  type Data: Default',
      'struct A:',
      '  type Data = Int',
      'fn f<S: { a: exactly A, [_]: HasData }>():',
      '  for K in keyof(S):',
      `    ${cursor}`,
    ];
    expect(hoverCodeAt(...constrainedAssociated('_ = S[K].‸Data.default()'))).toEqual([
      '(type) A.Data = Int',
      '(type) S[K].Data',
      'S[K].Data: Default',
    ]);
    expect(declaredPlacesAt(...constrainedAssociated('_ = S[K].Da‸ta.default()'))).toEqual([
      'main:53',
      'main:22',
    ]);
    expect(
      hoverCodeAt(...constrainedAssociated('const x: S[K].‸Data = S[K].Data.default()\n    _ = x')),
    ).toEqual(['(type) A.Data = Int', '(type) S[K].Data', 'S[K].Data: Default']);
    expect(
      declaredPlacesAt(
        ...constrainedAssociated('const x: S[K].Da‸ta = S[K].Data.default()\n    _ = x'),
      ),
    ).toEqual(['main:53', 'main:22']);
  });
});
