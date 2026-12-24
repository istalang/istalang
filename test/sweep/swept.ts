/**
 * The subjects the corpus sweep checks (../golden/subjects.ts), each as the kind of subject its
 * checks tell apart, and what they derive of a program: its compile, its Definition's text and
 * what it shows run, each once however many checks read it, and kept no longer than its subject
 * object lives.
 *
 * - A program stating its ending and one stating nothing (a spec example's, a demo's) are kinds
 *   apart, since checks hold each to different things.
 * - A program of a batch (a conformance chapter's) compiles in its batch: its compile is the
 *   batch's, which it starts by its own key, and what checks derive of a Definition or a program
 *   (an encoding, a lowering again, what holds of a Definition alone) is kept by that Definition
 *   or program, so derived once for the batch, and kept as long as a visit of the batch is
 *   (`batchVisitOf`). A check needing the program's own text compiled asks for it alone
 *   (`compiledAloneOf`).
 * - A run updating what tests record (`-u`, ../updating.ts) records what the checks that record
 *   something see (`recording`), instead of checking it; one process then sweeps every subject, so
 *   each file recorded has one writer.
 */

import { testProgramOf } from '../../src/cli/commands/test.ts';
import { checkedStd } from '../../src/compiler/binder/bind.test-kit.ts';
import type { Checker } from '../../src/compiler/checker/check.ts';
import { checkerOf, compileTests, mainOf } from '../../src/compiler/compile.ts';
import type { Program } from '../../src/compiler/program/program.ts';
import type { FunctionDeclaration } from '../../src/compiler/syntax/declarations/functions.ts';
import { reachedFromStarts } from '../../src/definition/analysis/reached.test-kit.ts';
import type { EncodedDefinition } from '../../src/definition/definition.ts';
import type { Definition } from '../../src/definition/tables/index.ts';
import type { Handlers } from '../../src/foundation/structures/kind-table.ts';
import { memo } from '../../src/foundation/structures/memo/index.ts';
import { unreachable } from '../../src/foundation/structures/unreachable.ts';
import { testSideRunner } from '../../src/runtime/host/side-program.test-kit.ts';
import { type Batch, batchOf, type CaseCompiled } from '../conformance/harness/batch.ts';
import { conformanceFiles } from '../conformance/harness/tree.ts';
import type { Observation } from '../golden/observation.ts';
import {
  type Compiled,
  compiledAt,
  encodedDefinitionOf,
  errorsOf,
  loadedApart,
  observeCompiled,
  type Prepare,
  type RunWay,
  suiteDirectory,
} from '../golden/pipeline/index.ts';
import {
  type BatchUnit,
  type CheckedSubject,
  type ProgramSubject,
  type ScenarioSubject,
  type SuiteSubject,
  subjectGroups,
} from '../golden/subjects.ts';
import { updating } from '../updating.ts';

/** The kinds of program a check tells apart (the banner). */
type ProgramKind = 'stating' | 'example';

/** A subject, by the group whose golden file records it, as the kind of subject checks tell apart. */
export type Swept =
  | { readonly [Kind in ProgramKind]: SweptAs<Kind, ProgramSubject> }[ProgramKind]
  | SweptAs<'suite', SuiteSubject>
  | SweptAs<'scenario', ScenarioSubject>
  | SweptAs<'checked', CheckedSubject>;

interface SweptAs<Kind extends string, Subject> {
  readonly kind: Kind;
  readonly group: string;
  readonly subject: Subject;
}

/** How many things a check held of a subject, so a check holding of nothing shows. */
export type Held = number;

/**
 * A subject a check skips, and why: a check skipping some, where it can't observe them, says why in
 * one predicate beside it.
 */
export interface Skipped {
  readonly skipped: string;
}

/** A check: what it holds of each kind of subject it checks, and what it records when recording. */
export interface Check {
  readonly holds: Partial<Handlers<undefined, Swept, [], Held | Skipped | Promise<Held | Skipped>>>;
  /** Writes what it saw, having run on every subject it checks when `everySubject`. */
  readonly record?: (everySubject: boolean) => void;
}

/** Whether this run records what the checks see instead of checking it (the banner). */
export const recording = updating();

/** Every subject, in the order of its group and its place there. */
export const sweptSubjects: readonly Swept[] = [...subjectGroups].flatMap(([group, subjects]) =>
  subjects.map((subject): Swept => {
    switch (subject.kind) {
      case 'suite':
        return { kind: subject.kind, group, subject };
      case 'scenario':
        return { kind: subject.kind, group, subject };
      case 'checked':
        return { kind: subject.kind, group, subject };
      default:
        return { kind: subject.stated === undefined ? 'example' : 'stating', group, subject };
    }
  }),
);

/**
 * `swept` with a subject object of its own: what checks derive of a subject is kept by that object,
 * so a visit's goes once the visit does, rather than with the process.
 */
export function visitOf(swept: Swept, unit: BatchUnit | undefined): Swept {
  if ('batched' in swept.subject && swept.subject.batched !== undefined) {
    // A batched subject's visit falling back to its own unit would keep the batch's compile as
    // long as the process.
    const batched = { ...swept.subject.batched, unit: unit ?? unreachable('a batch visit') };
    return { ...swept, subject: { ...swept.subject, batched } } as Swept;
  }
  return { ...swept, subject: { ...swept.subject } } as Swept;
}

/**
 * `unit` as one visit of its batch sees it: an object of its own, which keeps what is derived of
 * the batch (its compile first) as long as the visit does.
 */
export function batchVisitOf(unit: BatchUnit): BatchUnit {
  return { ...unit };
}

const batches = new WeakMap<BatchUnit, Batch>();

/** The batch `unit` names, compiled as asked, kept as long as `unit` is. */
function batchOfUnit(unit: BatchUnit): Batch {
  return memo(batches, unit, () => batchOf(unit.files, unit.cases));
}

const treeFiles = new Map(conformanceFiles.map((file) => [file.name, file]));

/**
 * The run modes, by their checks' names, the conformance file `name` opts out of (`#@ modes:`);
 * none for a subject of no file of the tree.
 */
export function optedOut(name: string): ReadonlySet<string> {
  return treeFiles.get(name)?.optedOut ?? new Set();
}

/**
 * `swept` as check `kind` visits it: a suite without the conformance modules opting out of the
 * check, the rest as it is, so every check honours `#@ modes:` alike, a chapter's suites one file at
 * a time; the same object when nothing opts out, so what checks derive of it stays shared.
 */
export function sweptFor(swept: Swept, kind: string): Swept {
  if (swept.kind !== 'suite') {
    return swept;
  }
  const paths = swept.subject.paths.filter((path) => !optedOut(path).has(kind));
  return paths.length === swept.subject.paths.length
    ? swept
    : { ...swept, subject: { ...swept.subject, paths } };
}

const alone = new WeakMap<ProgramSubject, Compiled | string>();

/**
 * `subject` compiled: its batch's compile, which the batch keeps, or its own without one; throws the
 * first error it reports, every time it is asked.
 */
export function compiledOf(subject: ProgramSubject): CaseCompiled {
  return (
    (subject.batched && batchOfUnit(subject.batched.unit).compiled(subject.batched.key)) ?? {
      ...compiledAloneOf(subject),
      start: {},
    }
  );
}

/** `subject` compiled as a program of its own, batched or not; throws as `compiledOf` does. */
export function compiledAloneOf(subject: ProgramSubject): Compiled {
  const compiled = memo(alone, subject, () => {
    const made = compiledAt(subject.directory, subject.path, subject.text);
    return 'problem' in made ? made.problem : made;
  });
  if (typeof compiled === 'string') {
    throw new Error(`${subject.name} doesn't compile: ${compiled}`);
  }
  return compiled;
}

const alones = new WeakMap<ProgramSubject, ProgramSubject>();

/** `subject` compiled as a program of its own: as it is when it has no batch. */
function aloneOf(subject: ProgramSubject): ProgramSubject {
  return memo(alones, subject, () => {
    const { batched: _, ...own } = subject;
    return own;
  });
}

/**
 * What `holds` holds of `subject`, where it holds of what `subject` shares with its batch (the
 * Definition, the program lowered again). Failing on the batch, it holds again of `subject` alone,
 * so a failure of the file's own names it (design §2); one the file alone doesn't show fails still,
 * as the batch's, since the batch's Definition is the compiler's output as much as the file's.
 */
export function heldNamingItsFile(
  subject: ProgramSubject,
  holds: (each: ProgramSubject) => Held,
): Held {
  const { batched } = subject;
  if (batched === undefined) {
    return holds(subject);
  }
  try {
    return holds(subject);
  } catch (failure) {
    holds(aloneOf(subject));
    throw new Error(`${subject.name} holds alone, but not in batch ${batched.unit.name}`, {
      cause: failure,
    });
  }
}

/**
 * The functions `subject`'s run reaches, by index into its Definition: from its own start in a
 * batch's Definition, from every start of one compiled for it alone.
 */
export function reachedOf(subject: ProgramSubject): ReadonlySet<number> {
  const { definition, start } = compiledOf(subject);
  const keys = start.key === undefined ? definition.starts.map(({ key }) => key) : [start.key];
  return reachedFromStarts(definition, keys).functions;
}

/** `subject`'s Definition encoded, as a host deploys it. */
export function encodedOf(subject: ProgramSubject): EncodedDefinition {
  return encodedDefinitionOf(compiledOf(subject).definition);
}

/**
 * `holds`, holding of a Definition alone, held once per Definition however many subjects share it,
 * as a batch's programs do, its failure as much as its success.
 */
export function oncePerDefinition(
  holds: (definition: Definition) => Held,
): (definition: Definition) => Held {
  const outcomes = new WeakMap<Definition, { held: Held } | { failure: unknown }>();
  return (definition) => {
    const outcome = memo(outcomes, definition, () => {
      try {
        return { held: holds(definition) };
      } catch (failure) {
        return { failure };
      }
    });
    if ('failure' in outcome) {
      throw outcome.failure;
    }
    return outcome.held;
  };
}

/**
 * A check of programs that holds of each one's Definition alone, so once per Definition however
 * many programs share it, a failure naming its file (`heldNamingItsFile`).
 */
export function definitionCheck(holds: (definition: Definition) => Held): Check {
  const held = oncePerDefinition(holds);
  const ofProgram = (_: undefined, { subject }: { readonly subject: ProgramSubject }) =>
    definitionHeld(subject, held);
  return { holds: { stating: ofProgram, example: ofProgram } };
}

/** What `held` holds of `subject`'s Definition, a failure naming its file (`heldNamingItsFile`). */
export function definitionHeld(
  subject: ProgramSubject,
  held: (definition: Definition) => Held,
): Held {
  return heldNamingItsFile(subject, (each) => held(compiledOf(each).definition));
}

/** A way of lowering a program again, which a check holds beside the program's compile. */
export type Relowering = (checker: Checker, main: FunctionDeclaration) => Definition;

const relowerings = new WeakMap<Program, Map<Relowering, Definition>>();

/**
 * `subject`'s program lowered again as `relowering` does, `prepare` done first to it, loaded anew
 * where given, which must report no error either; once per program however many share it.
 */
export function reloweredOf(
  subject: ProgramSubject,
  relowering: Relowering,
  prepare?: Prepare,
): Definition {
  const { program: compiled, entry } = compiledOf(subject);
  const program = prepare === undefined ? compiled : loadedOf(subject, prepare);
  return memo(
    memo(relowerings, program, () => new Map()),
    relowering,
    () => {
      const main = mainOf(program, entry);
      if (main === undefined) {
        throw new Error(`${subject.name} has no main.`);
      }
      const definition = relowering(checkerOf(program), main);
      const [error] = prepare === undefined ? [] : errorsOf(program);
      if (error !== undefined) {
        throw new Error(`${subject.name} loaded anew reports ${error.code}: ${error.message}`);
      }
      return definition;
    },
  );
}

const prepared = new WeakMap<ProgramSubject, Map<Prepare, Program>>();

/** The program `subject` compiles in, its batch's or its own, loaded anew, `prepare` done to it. */
function loadedOf(subject: ProgramSubject, prepare: Prepare): Program {
  const { batched } = subject;
  if (batched !== undefined) {
    return batchOfUnit(batched.unit).loaded(batched.key, prepare);
  }
  return memo(
    memo(prepared, subject, () => new Map()),
    prepare,
    () => {
      const { program, id } = loadedApart(subject.directory, subject.path, subject.text);
      prepare(program, id);
      return program;
    },
  );
}

const suiteCompiles = new WeakMap<SuiteSubject, SuiteCompiled>();

/** A suite's tests compiled: the program they load into, and the Definition running them. */
interface SuiteCompiled {
  readonly program: Program;
  readonly definition: Definition;
}

/** `subject`'s tests compiled as `ista test` loads them; throws when they don't compile. */
export function suiteCompiledOf(subject: SuiteSubject): SuiteCompiled {
  return memo(suiteCompiles, subject, () => {
    const { program, unloadable } = testProgramOf(
      suiteDirectory(subject.project),
      subject.paths,
      testSideRunner,
      checkedStd(testSideRunner),
    );
    const compiled = compileTests(program);
    if (unloadable.length > 0 || compiled.kind !== 'compiled') {
      throw new Error(`${subject.name} doesn't compile its tests: ${compiled.kind}`);
    }
    return { program, definition: compiled.definition };
  });
}

const observations = new WeakMap<ProgramSubject, Promise<Observation>>();

/** What `subject` showed run as the goldens run it. */
export function observedOf(subject: ProgramSubject): Promise<Observation> {
  return memo(observations, subject, () => observedWith(subject));
}

/** How a check runs a program beside the goldens' run: started and observed `way`, lowered again by `relowering`. */
export interface SweptRun extends RunWay {
  readonly relowering?: Relowering;
}

/**
 * What `subject` shows run `run`: its compile's Definition, or the program lowered again as
 * `run.relowering` does, from its own start, `run.start` beside it, observed `run.observing`.
 */
export function observedWith(
  subject: ProgramSubject,
  { relowering, start, observing }: SweptRun = {},
): Promise<Observation> {
  const compiled = compiledOf(subject);
  const definition =
    relowering === undefined ? compiled.definition : reloweredOf(subject, relowering);
  return observeCompiled(definition, subject, { ...compiled.start, ...start }, observing);
}
