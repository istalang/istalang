/**
 * A page's text as its readers get it, from what its author wrote:
 *
 * - every example is checked, and one that doesn't do what its fence says stops the build;
 * - an `error` example is followed by what the compiler reports of it;
 * - `::program{file="approval/approve.ista" part="wait"}` alone on a line becomes that file of
 *   `website/programs/`, or that part of it, as a code block titled by the file.
 *
 * It is Markdown in and Markdown out, and it comes before anything reads a page, so the page, its
 * Markdown twin and `llms-full.txt` are one text and can't say different things.
 */

import { basename, extname } from 'node:path';
import { checkExample, examplesOf, reportOf } from 'istalang/documentation';
import { programPart } from './program-parts.ts';

/** What a page's text may refer to. */
export interface PageSources {
  /** Names the page in an error. */
  readonly page: string;
  /** The declarations its examples use without showing. */
  readonly setup?: string;
  /** The text of a file of `website/programs/`. */
  readonly readProgram: (file: string) => string;
}

const programLine = /^::program\{file="(?<file>[^"]+)"(?: part="(?<part>[^"]+)")?\}$/u;
const misspelledProgram = /^\s*::program/u;

/** Whether a page's written text quotes a program, whose file it then depends on. */
export const quotesProgram = (written: string) =>
  written.split('\n').some((line) => programLine.test(line));

export function readerText(written: string, sources: PageSources): string {
  const reports = reportsIn(written, sources);
  return written
    .split('\n')
    .flatMap((line, index) => {
      const report = reports.get(index);
      const shown = quoted(line, sources);
      return report === undefined
        ? [shown]
        : [shown, '', fenced('text wrap', 'ista check', report)];
    })
    .join('\n');
}

/** What the compiler reports of each `error` example, by the index of the line closing its fence. */
function reportsIn(text: string, { page, setup }: PageSources): ReadonlyMap<number, string> {
  const checked = examplesOf(text, page).map((example) => checkExample(example, setup));
  const refused = checked.filter(({ refusal }) => refusal !== undefined);
  if (refused.length > 0) {
    throw new Error(
      refused.map(({ example, refusal }) => `${page}:${example.line}: ${refusal}`).join('\n'),
    );
  }
  return new Map(
    checked
      .filter(({ example }) => example.error !== undefined)
      .map((each) => [each.example.line - 1 + each.example.codeStarts.length, reportOf(each)]),
  );
}

/** The program `line` quotes, as a code block; any other line as it is. */
function quoted(line: string, { page, readProgram }: PageSources): string {
  const { file, part } = programLine.exec(line)?.groups ?? {};
  if (file === undefined) {
    if (misspelledProgram.test(line)) {
      throw new Error(`${page}: write ::program{file="…"} or ::program{file="…" part="…"}.`);
    }
    return line;
  }
  const language = extname(file).slice(1);
  return fenced(language, basename(file), programPart(readProgram(file), part));
}

function fenced(language: string, title: string, code: string): string {
  return `\`\`\`${language} title="${title}"\n${code}\n\`\`\``;
}
