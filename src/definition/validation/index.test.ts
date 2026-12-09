/**
 * Validation (index.ts) refuses a Definition whose purpose names code its caller may not call
 * (foundation/language/call-rule.ts): a test's suites are what ista code calls. A host starts a
 * start by key, so a key names one start, `main`'s included.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../compiler/binder/bind.test-kit.ts';
import { compileTests } from '../../compiler/compile.ts';
import { codeEntry, externEntry, programOf, withModeChanged } from '../definition.test-kit.ts';
import { encodeDefinition, readDefinition } from '../definition.ts';
import { validationIssues } from './index.ts';

describe('the call rule over the purpose', () => {
  it("refuses a test's suite that ista code may not call", () => {
    const compiled = compileTests(
      stdProgramOf({
        'main.test.ista': [
          "import Suite, Test, test from '/std/testing'",
          'fn passes() -> Unit: ()',
          '@Suite{"s"}',
          'fn suite() -> Array<Test>: [test("t", passes)]',
        ].join('\n'),
      }),
    );
    if (compiled.kind !== 'compiled') {
      throw new Error(`The test module didn't compile (${compiled.kind}).`);
    }
    const encoded = encodeDefinition(compiled.definition);
    expect(() => readDefinition(encoded.bytes)).not.toThrow();
    const changed = withModeChanged(encoded, {
      name: '/pkg/main.test.ista.suite',
      from: 'simple',
      to: 'live',
    });
    expect(() => readDefinition(changed.bytes)).toThrow(
      'suite s: ista code may not call /pkg/main.test.ista.suite.',
    );
  });
});

describe('the starts', () => {
  const program = programOf([codeEntry([], [{ kind: 'unreachable' }])]);
  const start = (key: string) => ({ key, function: 0, encode: { function: 0 } });

  it('refuses two starts of one key', () => {
    const issues = validationIssues({ ...program, starts: [start('f()'), start('f()')] });
    expect(issues).toContain('start f(): another start has its key.');
  });

  it('refuses a start running no code entry', () => {
    const extern = { ...start('e()'), function: 1 };
    const functions = [...program.functions, externEntry];
    const issues = validationIssues({ ...program, functions, starts: [extern] });
    expect(issues).toContain('start e(): it runs no code entry.');
  });

  it('refuses a main naming no start', () => {
    const issues = validationIssues({
      ...program,
      starts: [start('f()')],
      purpose: { kind: 'program', main: 'main()' },
    });
    expect(issues).toContain('main: no start has key main().');
  });

  it('passes a main naming a start', () => {
    const issues = validationIssues({
      ...program,
      starts: [start('main()')],
      purpose: { kind: 'program', main: 'main()' },
    });
    expect(issues).toEqual([]);
  });
});

describe('a code entry', () => {
  it('refuses spans of other instructions than its own', () => {
    const entry = codeEntry([], [{ kind: 'unreachable' }]);
    const issues = validationIssues(programOf([{ ...entry, spans: [] }]));
    expect(issues).toContain('function 0 (main.f): 0 spans for 1 instructions.');
  });
});
