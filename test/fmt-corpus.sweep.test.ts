/**
 * `ista fmt` over the corpus: on a copy of each chapter's sample with what it imports
 * (conformance/harness/sample.ts), beside a module with syntax errors it must leave alone, it
 * formats every module, and `ista fmt --check` then lists nothing, so the format the
 * command writes is the format it accepts. The corpus's modules that aren't programs it runs (the
 * invalid programs, the module corpora) report the same problems after it as before, respelled
 * maybe but never another (`problemsFormattingKeeps`); that each
 * program it runs, rewritten so, does what it did is the corpus sweep's (sweep/checks/formatting.ts),
 * which compiles each once.
 *
 * `ista fmt` is what is tested, so it runs as the CLI, once for the file. What the modules report is
 * read in-process, as `ista check` loads them, the formatted modules' checker taking over what fmt
 * left alike (check.ts `checkProgram`).
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { ista } from '../src/cli/cli.test-kit.ts';
import { problemsFormattingKeeps } from '../src/compiler/compile.test-kit.ts';
import { checkerOf, diagnose } from '../src/compiler/compile.ts';
import { parseText } from '../src/compiler/parser/parse.test-kit.ts';
import type { Program } from '../src/compiler/program/program.ts';
import { formattableInputs } from '../src/formatter/format.test-kit.ts';
import { formatTree } from '../src/formatter/format.ts';
import { tempProject } from '../src/project/project.test-kit.ts';
import { loadProject } from '../src/project/project.ts';
import { findProjectSources } from '../src/project/sources.ts';
import { testSideRunner } from '../src/runtime/host/side-program.test-kit.ts';
import type { Run } from './built-modules.test-kit.ts';
import { sampledWithImports } from './conformance/harness/sample.ts';
import { runPrograms } from './conformance/harness/tree.ts';
import { longTestTimeout } from './timeouts.ts';

/**
 * A copy on disk of each chapter's sample of the corpus with what it imports: formatting and
 * checking the whole tree twice is more than a run under load affords, and a module's format is its
 * own.
 */
function corpusCopy(): string {
  return tempProject(
    Object.fromEntries(sampledWithImports().map(({ name, text }) => [name, text])),
  );
}

/**
 * The modules in `root` but the programs it runs, as `ista check` loads them, reusing what
 * `previous` parsed alike.
 */
function projectAt(root: string, previous?: Program): Program {
  const programs = new Set(runPrograms.map(({ name }) => join(root, name)));
  const sources = findProjectSources(root).filter((source) => !programs.has(resolve(root, source)));
  return loadProject(root, sources, { sideRunner: testSideRunner, previous }).program;
}

/** A module with syntax errors, in line breaks and a tab that fmt would rewrite if it touched it. */
const badSyntax = { name: 'bad-syntax.ista', text: 'fn   f(:\r\n\t1\n' };

describe('ista fmt over the corpus', () => {
  /** The project on a copy of the corpus, `badSyntax` beside its modules, before `ista fmt`. */
  let original: Program;
  /**
   * What `ista fmt` and then `ista fmt --check` did there, the text fmt left of `badSyntax`, and
   * the project it left, whose checker takes over what checking `original` found where fmt left a
   * module alike. All of it is read here, since the copy goes with the first test (`tempProject`).
   */
  let formatted: {
    readonly run: Run;
    readonly check: Run;
    readonly badSyntax: string;
    readonly project: Program;
  };

  beforeAll(async () => {
    const root = corpusCopy();
    writeFileSync(join(root, badSyntax.name), badSyntax.text);
    original = projectAt(root);
    diagnose(original);
    const run = await ista(root, 'fmt');
    const project = projectAt(root, original);
    checkerOf(project, { previous: original });
    formatted = {
      run,
      check: await ista(root, 'fmt', '--check'),
      badSyntax: readFileSync(join(root, badSyntax.name), 'utf8'),
      project,
    };
  }, longTestTimeout);

  it('formats every module of the project, in the format --check accepts', () => {
    expect(formatted.run.err).not.toContain('node_modules');
    expect(formatted.check).toMatchObject({ out: '' });
  });

  it('does not touch a file that has syntax errors, byte for byte', () => {
    // Invalid programs hold syntax errors too, which fmt reports and leaves alone: exit 1, by design.
    expect(formatted.run.code).toBe(1);
    expect(formatted.run.err).toContain(badSyntax.name);
    expect(formatted.badSyntax).toBe(badSyntax.text);
  });

  // Diagnosing every module of the sample is long-limit work, as the `beforeAll` is.
  it('leaves what the modules it runs no program of report as it was', {
    timeout: longTestTimeout,
  }, () => {
    expect(problemsFormattingKeeps(formatted.project)).toEqual(problemsFormattingKeeps(original));
  });
});

describe('ista fmt over line breaks (spec §2.1: `\\n`, `\\r\\n` or a lone `\\r`)', () => {
  /**
   * Each formattable input formatted as written, with `\n`, once for both line breaks, by the
   * formatter itself, which formats a module its banner keeps as written too.
   */
  let lfTwins: readonly (string | undefined)[];
  const formatted = (text: string) => formatTree(parseText(text));

  beforeAll(() => {
    lfTwins = formattableInputs.map(({ text }) => formatted(text));
  });

  it.each([
    ['a CRLF', '\r\n'],
    ['a lone-CR', '\r'],
  ])('formats %s module as its LF twin', (_, lineBreak) => {
    const different = formattableInputs.filter(
      ({ text }, index) => formatted(text.replaceAll('\n', lineBreak)) !== lfTwins[index],
    );
    expect(different.map(({ name }) => name)).toEqual([]);
  });
});
