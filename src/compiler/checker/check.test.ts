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
import { type SpecExample, sectionKey, specExamples } from '../../../test/spec-examples.ts';
import { reportedIn, reportedOnce } from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { preludeProgramOf } from '../binder/bind.test-kit.ts';
import { diagnose } from '../compile.ts';
import { cleanModuleExamples } from '../parser/clean-examples.test-kit.ts';
import { idOf } from '../program/program.test-kit.ts';
import { checkProgram } from './check.ts';
import { checkerDiagnostics as reports } from './diagnostics/index.ts';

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
    'a.ista': "import g from '/pkg/b.ista'\nfn f(n: Int): g(n)\n",
    'b.ista': "import f from '/pkg/a.ista'\nfn g(n: Int): f(n)\n",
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

/** The spec section whose module examples make one program. */
const programSection = '20.1 Purchase approval';

/**
 * Doc module examples that don't check clean yet, keyed by `document › section #n`, which survives
 * edits above them, each with the codes it reports, so a new kind of report fails the test as a
 * report in a clean example does.
 */
const uncheckedExamples = new Map<string, readonly number[]>([
  ['docs/spec › 5.2 Structs #1', [4000]],
  // A call through an alias is hinted, its fix respelling it (§5.5).
  ['docs/spec › Function aliases #1', [5146]],
  ['docs/spec › 17.2 Extern declarations #1', [4000]],
  // A second holder a write copies, as the example says (§7.2).
  ['docs/spec › 7.2 Value semantics and handles #1', [5230]],
  ['docs/spec › 7.3 References #1', [4000, 5103]],
  ['docs/spec › 6.2 Methods and static functions #2', [4000]],
  ['docs/spec › 10.2 Operators #1', [4000]],
  ['docs/spec › 6.4 Function types and closures #2', [5105]],
  ['docs/spec › 14. Persistence #1', [4000, 5103]],
  ['docs/spec › 15.3 Inboxes #1', [4000]],
  ['docs/spec › 16. Lifetimes and disposal #1', [4008]],
  ['docs/spec › 16. Lifetimes and disposal #2', [4000, 5100, 5103]],
  ['docs/spec › 16. Lifetimes and disposal #4', [4000]],
  ['docs/spec › 16. Lifetimes and disposal #5', [4000]],
  ['docs/spec › 17.1 Program structure #1', [4000]],
  ['docs/spec › 18. Testing #1', [4000]],
  ['docs/spec › 20.2 Approver side #1', [4000]],
  ['docs/spec › 20.3 Broadcast with expiry #1', [4000]],
  ['docs/guide.md › Level 0: what it is #1', [4000, 5103]],
  ['docs/guide.md › 2.1 A whole program #1', [4000]],
  ['docs/guide.md › 2.5 Generics, traits, operators (§8.1, §10.2, §8.2) #1', [4000]],
  ['docs/guide.md › 2.7 Errors (§12) #1', [4000]],
  ['docs/guide.md › 2.9 Concurrency (§15.1, §15.4, §17.1) #1', [5022, 5103]],
  ['docs/guide.md › 2.11 Modules, host, JSON, tools (§13, §17) #1', [3000]],
  ['docs/guide.md › 2.12 Testing (§18) #1', [4000, 5214]],
]);

/**
 * A doc module example to check, the line its code starts on, and its key in `uncheckedExamples`.
 */
interface CheckedExample {
  readonly key: string;
  readonly document: string;
  readonly line: number;
  readonly text: string;
}

function isProgramExample(example: SpecExample): boolean {
  return example.section === programSection;
}

/** Each doc module example to check, and §20.1's joined as one program. */
function checkedExamples(): readonly CheckedExample[] {
  const modules = cleanModuleExamples.filter((example) => !isProgramExample(example));
  const bySection = Map.groupBy(modules, sectionKey);
  const program = specExamples.filter(isProgramExample);
  return [
    ...[...bySection].flatMap(([section, examples]) =>
      examples.map((example, index) => ({
        key: `${section} #${index + 1}`,
        document: example.document,
        line: example.line,
        text: example.code,
      })),
    ),
    {
      key: `docs/spec › ${programSection}`,
      document: program[0]?.document ?? '',
      line: program[0]?.line ?? 0,
      text: program.map(({ code }) => code).join('\n'),
    },
  ];
}

describe('doc examples', () => {
  const examples = checkedExamples();

  it('list only examples that exist', () => {
    const keys = new Set(examples.map(({ key }) => key));
    expect([...uncheckedExamples.keys()].filter((key) => !keys.has(key))).toEqual([]);
  });
});
