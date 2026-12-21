/**
 * The checker through the coordinator, with the real prelude: one invalid case per rule, each
 * reporting its code over the text it explains; valid programs reporting nothing; the spec's and
 * the guide's module examples checking clean (totality: check-totality.sweep.test.ts).
 *
 * Each module example is checked on its own, but §20.1's, which make one program together and are
 * checked joined. The examples that don't check clean yet are listed by section and place in it,
 * most because they use declarations their document leaves out; a listed example that comes to
 * check clean fails until it leaves the list, so the list only shrinks.
 */

import { describe, expect, it } from 'vitest';
import { type SpecExample, specExamples } from '../../../test/spec-examples.ts';
import { reportedIn, reportedOnce } from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { isProblem } from '../../foundation/diagnostics/diagnostic.ts';
import { preludeProgramOf } from '../binder/bind.test-kit.ts';
import { diagnose } from '../compile.ts';
import { cleanModuleExamples } from '../parser/clean-examples.test-kit.ts';
import { idOf } from '../program/program.test-kit.ts';
import { diagnosedMain } from './check.test-kit.ts';
import { checkerDiagnostics as reports } from './diagnostics/index.ts';
import { checkProgram } from './wiring/program/program-checking.ts';

describe('checking accepts', () => {
  it('reports a duration literal where the program lacks the time module', () => {
    const program = preludeProgramOf({ 'main.ista': 'fn f(): 5d' });
    const result = diagnose(program).get(idOf('main.ista'));
    const found = result === undefined ? undefined : reportedIn(result.source, result.diagnostics);
    expect(found).toEqual(reportedOnce(reports.missingStdModule.code, '5d'));
  });
});

describe('recursion without declared results', () => {
  const files = {
    'a.ista': "from '/pkg/b' import g\nfn f(n: Int): g(n)\n",
    'b.ista': "from '/pkg/a' import f\nfn g(n: Int): f(n)\n",
  };

  it('is reported at every function of the cycle, whichever module is checked first', () => {
    const reportsWhenFirst = (first: string) => {
      const program = preludeProgramOf(files);
      const checker = checkProgram(program);
      const order = first === 'a.ista' ? ['a.ista', 'b.ista'] : ['b.ista', 'a.ista'];
      for (const key of order) {
        checker.diagnosticsOf(idOf(key));
      }
      return ['a.ista', 'b.ista'].map((key) => checker.diagnosticsOf(idOf(key)).map((d) => d.code));
    };
    const { code } = reports.recursiveReturnType;
    expect(reportsWhenFirst('a.ista')).toEqual([[code], [code]]);
    expect(reportsWhenFirst('b.ista')).toEqual([[code], [code]]);
  });
});

/** The spec chapter whose module examples make one program: §20's worked examples. */
const programChapter = 'docs/spec/20-examples/';

/** A doc module example to check, and the line its code starts on. */
interface CheckedExample {
  readonly document: string;
  readonly line: number;
  readonly text: string;
}

function isProgramExample(example: SpecExample): boolean {
  return example.document.startsWith(programChapter);
}

/** Each doc module example to check, and §20's joined as one program. */
function checkedExamples(): readonly CheckedExample[] {
  const program = specExamples.filter(isProgramExample);
  return [
    ...cleanModuleExamples
      .filter((example) => !isProgramExample(example))
      .map(({ document, line, code }) => ({ document, line, text: code })),
    {
      document: program[0]?.document ?? '',
      line: program[0]?.line ?? 0,
      text: program.map(({ code }) => code).join('\n'),
    },
  ];
}

describe('doc examples', () => {
  it.each(checkedExamples())('check clean: $document:$line', ({ text }) => {
    const problems = diagnosedMain(text).diagnostics.filter(isProblem);
    expect(problems.map(({ code, message }) => `${code} ${message}`)).toEqual([]);
  });
});
