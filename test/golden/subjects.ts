/**
 * Everything the goldens record, by group (docs/work/done/ir-first/contracts.md, "Goldens"): each
 * subject keyed by the file it comes from, so a golden has one home beside what its source states.
 *
 * - `conformance`: the conformance tree's whole programs (../conformance/harness/tree.ts), whose
 *   `#@ outcome:` or `#@ panic:` stays the home of that result, which the tree's runner holds them
 *   to; their goldens hold the rest.
 * - `spec-examples`: the examples of the spec and guide that are whole programs, checking clean
 *   alone and declaring a `main` a host starts, keyed by document, section and place in it, since
 *   lines move with every edit. An example that isn't one is the checker's to test.
 * - `form-builder`: FormBuilder's demos with their hosts, whose calls are the views shown.
 * - `scenarios`: host scenarios (scenarios.ts), whose goldens hold what each step showed.
 * - `conformance-checked`: the tree's checked modules, which run nothing, so have no goldens: the
 *   sweep's modes hold what compiling them must do.
 * - `suites`: `.test.ista` modules, a std module's or a project's together, whose assertions state
 *   all of their results, so they have no goldens: what runs them elsewhere holds them to passing,
 *   and the sweep runs them in its other modes.
 * - `conformance-suites`: each conformance chapter's suites, as `suites`, which the run modes the
 *   tree is held to run besides (docs/work/language-coverage/design.md §3).
 * - `combinations`: the combination engine's programs (../conformance/combinations/programs.ts),
 *   stating what their runs give, so they have no goldens: the run modes are what they are here for.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { diagnose } from '../../src/compiler/compile.ts';
import { projectModuleId } from '../../src/compiler/program/module-ids.ts';
import type { Files } from '../../src/compiler/program/program.test-kit.ts';
import { isError } from '../../src/foundation/diagnostics/diagnostic.ts';
import { isTestModulePath } from '../../src/foundation/language/well-known/testing.ts';
import { loadProject } from '../../src/project/project.ts';
import { testSideRunner } from '../../src/runtime/host/side-program.test-kit.ts';
import { combinedGenerations } from '../conformance/combinations/programs.ts';
import {
  chapterOf,
  conformanceDirectory,
  conformanceFiles,
  conformanceModules,
  moduleKeyOf,
  runPrograms,
  type StatedEnding,
} from '../conformance/harness/tree.ts';
import { formBuilder, sampleForms } from '../form-builder.ts';
import { specCode, specExamples } from '../spec-examples.ts';
import type { ProgramRun, SuiteProject } from './pipeline/index.ts';
import { type Scenario, scenarios } from './scenarios.ts';

export interface ProgramSubject extends ProgramRun {
  readonly kind: 'program';
  readonly name: string;
  /** How its run must end, as its source states it; none for a source stating nothing. */
  readonly stated?: StatedEnding;
  /** The batch it compiles in beside others; compiled alone without one. */
  readonly batched?: Batched;
}

/** A program's place in a batch: the batch, and its case's key there. */
export interface Batched {
  readonly unit: BatchUnit;
  readonly key: string;
}

/**
 * Programs compiled together as one batch (../conformance/harness/batch.ts): what the batch is,
 * never the batch compiled, which whatever compiles it keeps as long as it needs it.
 */
export interface BatchUnit {
  /** What tells the batch apart from others, such as its chapter. */
  readonly name: string;
  /** Its cases' modules, and every module they import. */
  readonly files: Files;
  /** The key of every case of the batch. */
  readonly cases: readonly string[];
}

export interface SuiteSubject {
  readonly kind: 'suite';
  readonly name: string;
  readonly project: SuiteProject;
  /** The test modules or folders `ista test` runs, in the project; all of them without any. */
  readonly paths: readonly string[];
}

export interface ScenarioSubject {
  readonly kind: 'scenario';
  readonly name: string;
  readonly scenario: Scenario;
}

/** A checked conformance module (../conformance/harness/tree.ts): no run, what it reports. */
export interface CheckedSubject {
  readonly kind: 'checked';
  readonly name: string;
  readonly text: string;
}

export type Subject = ProgramSubject | SuiteSubject | ScenarioSubject | CheckedSubject;

const root = fileURLToPath(new URL('../../', import.meta.url));
const stdlib = `${root}src/stdlib/`;

/** A spec example declaring the `main` a host starts (§17.1); a plain `fn main` is no such main. */
const declaresMain = /^live async fn main\(/mu;

/**
 * A spec example declaring an extern function or value, which only its host implements, so it runs
 * nowhere but beside that host; an extern type needs no host.
 */
const servedByHost = /^extern (?!(?:(?:sendable|shared|live|ista) )*struct\b)/mu;

/** The tree's whole programs, a chapter's compiled as one batch, as the tree's runner does. */
function conformanceSubjects(): ProgramSubject[] {
  const byChapter = Map.groupBy(runPrograms, ({ name }) => chapterOf(name));
  return [...byChapter].flatMap(([chapter, programs]) =>
    batchedSubjects(
      chapter,
      conformanceModules,
      programs.map(({ name, text, stated }) => ({
        key: moduleKeyOf(name),
        subject: {
          kind: 'program',
          name,
          directory: conformanceDirectory,
          path: name,
          text,
          stated,
        },
      })),
    ),
  );
}

/** A program of a batch: its case's key there, and the subject it is but for its batch. */
interface BatchedProgram {
  readonly key: string;
  readonly subject: Omit<ProgramSubject, 'batched'>;
}

/** `programs`, compiled as the one batch named `name`, whose imports `files` serve beside them. */
function batchedSubjects(
  name: string,
  files: Files,
  programs: readonly BatchedProgram[],
): ProgramSubject[] {
  const unit: BatchUnit = {
    name,
    files: {
      ...files,
      ...Object.fromEntries(programs.map(({ key, subject }) => [key, subject.text])),
    },
    cases: programs.map(({ key }) => key),
  };
  return programs.map(({ key, subject }) => ({ ...subject, batched: { unit, key } }));
}

function specExampleSubjects(): ProgramSubject[] {
  const places = new Map<string, number>();
  return specExamples.flatMap(({ document, section, code, form, elided }) => {
    const key = `${document} § ${section}`;
    const place = (places.get(key) ?? 0) + 1;
    places.set(key, place);
    if (
      form !== 'module' ||
      elided ||
      !declaresMain.test(code) ||
      servedByHost.test(code) ||
      !checksAlone(code)
    ) {
      return [];
    }
    const name = `${key} #${place}`;
    return [
      { kind: 'program', name, directory: conformanceDirectory, path: 'example.ista', text: code },
    ];
  });
}

/** Whether `code` checks clean as a module of its own, a whole program rather than a part of one. */
function checksAlone(code: string): boolean {
  const id = projectModuleId('example');
  const { program } = loadProject(conformanceDirectory, [], {
    buffers: [{ id, label: 'example.ista', read: () => code }],
    sideRunner: testSideRunner,
  });
  return ![...diagnose(program).values()].some(({ diagnostics }) => diagnostics.some(isError));
}

function formBuilderSubjects(): ProgramSubject[] {
  return sampleForms().map(({ name, demo, host }) => ({
    kind: 'program',
    name,
    directory: formBuilder,
    path: demo,
    text: readFileSync(`${formBuilder}${demo}`, 'utf8'),
    host,
  }));
}

/**
 * Every std module's suites, one subject per module, as `ista test` runs them, since a module's
 * test modules may share helpers that hold no suite; FormBuilder's; and spec §18's suite against
 * spec §20.1's purchase approval, written beside it when it runs.
 */
function suiteSubjects(): SuiteSubject[] {
  const stdModules = readdirSync(stdlib, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() && readdirSync(`${stdlib}${entry.name}`).some(isTestModulePath),
    )
    .map(({ name }) => name)
    .toSorted();
  return [
    ...stdModules.map(
      (module): SuiteSubject => ({
        kind: 'suite',
        name: `src/stdlib/${module}`,
        project: { directory: stdlib },
        paths: [module],
      }),
    ),
    { kind: 'suite', name: 'examples/FormBuilder', project: { directory: formBuilder }, paths: [] },
    {
      kind: 'suite',
      name: 'test/spec-suites/purchase.test.ista',
      project: {
        files: {
          'purchase.ista': [...specCode('20.1 Purchase approval'), ''].join('\n'),
          'purchase.test.ista': readFileSync(`${root}test/spec-suites/purchase.test.ista`, 'utf8'),
        },
      },
      paths: [],
    },
  ];
}

/** The group of the conformance chapters' suites, which the tree's run modes hold. */
export const conformanceSuitesGroup = 'conformance-suites';

/**
 * Each conformance chapter's suites, a subject per chapter, named one by one, since a chapter's
 * folder holds modules that must not compile.
 */
function conformanceSuiteSubjects(): SuiteSubject[] {
  const byChapter = Map.groupBy(
    conformanceFiles.filter(({ kind }) => kind === 'suite'),
    ({ chapter }) => chapter,
  );
  return [...byChapter].map(([chapter, files]) => ({
    kind: 'suite',
    name: `test/conformance/${chapter}`,
    project: { directory: conformanceDirectory },
    paths: files.map(({ name }) => name),
  }));
}

/**
 * How many of a generation's combined programs share a batch: each holds fifty runs, so a batch of
 * a whole generation (the holders' grid: 47) builds a Definition that, with what checks derive of
 * it, outgrows a worker's heap.
 */
const combinedPerBatch = 12;

/**
 * The combination engine's programs, each stating the tuple of its runs' values, a generation's
 * compiled `combinedPerBatch` at a time.
 */
async function combinationSubjects(): Promise<ProgramSubject[]> {
  return (await combinedGenerations()).flatMap(({ name, programs }) => {
    const subjects = programs.map(({ name: program, text, outcome }, at) => ({
      key: `combined${String(at + 1)}`,
      subject: {
        kind: 'program' as const,
        name: program,
        directory: conformanceDirectory,
        path: 'combined.ista',
        text,
        stated: { outcome },
      },
    }));
    const chunks = Math.ceil(subjects.length / combinedPerBatch);
    return Array.from({ length: chunks }, (_, chunk) =>
      batchedSubjects(
        `${name} ${String(chunk + 1)}/${String(chunks)}`,
        {},
        subjects.slice(chunk * combinedPerBatch, (chunk + 1) * combinedPerBatch),
      ),
    ).flat();
  });
}

/** Every subject, by the group whose golden file records it. */
export const subjectGroups: ReadonlyMap<string, readonly Subject[]> = new Map<
  string,
  readonly Subject[]
>([
  ['conformance', conformanceSubjects()],
  [
    'conformance-checked',
    conformanceFiles.flatMap(({ kind, name, text }) =>
      kind === 'checked' ? [{ kind, name, text }] : [],
    ),
  ],
  ['spec-examples', specExampleSubjects()],
  ['form-builder', formBuilderSubjects()],
  ['suites', suiteSubjects()],
  [conformanceSuitesGroup, conformanceSuiteSubjects()],
  ['scenarios', scenarios.map((scenario) => ({ kind: 'scenario', name: scenario.name, scenario }))],
  ['combinations', await combinationSubjects()],
]);
