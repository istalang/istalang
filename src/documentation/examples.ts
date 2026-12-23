/**
 * The `ista` code fences of a Markdown or MDX document, or of a docstring, and what a fence's info
 * string says of the code in it.
 *
 * - Fences are CommonMark's: three or more backticks or tildes, closed by at least as many of the
 *   same, so a longer fence may show a shorter one. Other languages' fences are read only to be
 *   skipped, so a `#` in a shell command is no heading.
 * - Nothing is passed over in silence, since a reader takes every example for checked code: a word
 *   the info string doesn't know, a fence left open, and a fence that doesn't start its line (in a
 *   quote, after a list's mark) each throw, naming the document and the line.
 * - A fence keeps where each of its lines starts in the document, past the indentation it strips,
 *   so a tool editing examples in place (scripts/rewrite) maps its edits back.
 *
 * *Rejected: a Markdown parser.* One gives a fence's place and its stripped text, but not where each
 * stripped line stands, so the lines would be found again here anyway.
 */

/** A whole module; statements shown outside any function, plain or durable or live; or neither. */
type ExampleForm = 'module' | 'statements' | 'statements live' | 'fragment';

/** What a fence's info string says after the language. */
interface FenceWords {
  readonly form: ExampleForm;
  /** The code of the diagnostic the example must be refused with. */
  readonly error: number | undefined;
  /** The name of the file the example shows. */
  readonly title: string | undefined;
}

/** An `ista` example of a document, and where it stands. */
export interface Example extends FenceWords {
  /** The title of the heading it sits under; empty before the first. */
  readonly section: string;
  /** One-based line of its first code line. */
  readonly line: number;
  readonly code: string;
  /** The UTF-16 offset in the document where each line of `code` starts, past its indentation. */
  readonly codeStarts: readonly number[];
  /** The indentation of the fence, which each of its lines in the document drops. */
  readonly indentation: string;
}

const headingPattern = /^#{1,6}\s+(?<title>.+)$/u;
const openingPattern =
  /^(?<indentation>\s*)(?<fence>`{3,}|~{3,})\s*(?<language>[^\s`]*)(?<words>[^`]*)$/u;
const closingPattern = /^\s*(?<fence>`{3,}|~{3,})\s*$/u;
/** A fence opened after a quote's or a list item's mark, which Markdown reads as a fence too. */
const displacedPattern = /^\s*(?:[>*+-]|\d+[.)])[\s>]*(?:`{3,}|~{3,})[^`]+$/u;

const language = 'ista';
/** `Ista` or `ista{1}`, which a highlighter may still take for the language. */
const misspelledLanguage = /^ista(?![\w-])/iu;

const wordsPattern =
  /^(?:\s+(?:(?<form>statements live|statements|fragment)|error (?<error>\d+)|title="(?<title>[^"]*)"))/u;

interface OpenFence {
  readonly fence: string;
  readonly words: FenceWords | undefined;
  readonly line: number;
  readonly indentation: string;
  readonly lines: string[];
  readonly codeStarts: number[];
}

/** The `ista` examples of `text`, in order; `document` names it in what this throws. */
export function readExamples(text: string, document: string): readonly Example[] {
  const examples: Example[] = [];
  let section = '';
  let open: OpenFence | undefined;
  let lineStart = 0;
  for (const [index, line] of text.split('\n').entries()) {
    const place = `${document}:${index + 1}`;
    if (open === undefined) {
      open = openedBy(line, index, place);
      section = headingPattern.exec(line)?.groups?.title ?? section;
    } else if (closes(line, open.fence)) {
      if (open.words !== undefined) {
        const { words, line: first, lines, codeStarts, indentation } = open;
        examples.push({
          ...words,
          section,
          line: first,
          code: lines.join('\n'),
          codeStarts,
          indentation,
        });
      }
      open = undefined;
    } else {
      const stripped = Math.min(open.indentation.length, line.length);
      open.lines.push(line.slice(stripped));
      open.codeStarts.push(lineStart + stripped);
    }
    lineStart += line.length + 1;
  }
  if (open !== undefined) {
    throw new Error(`${document}:${open.line - 1}: this code fence is never closed.`);
  }
  return examples;
}

/** The fence `line` opens; undefined for any other line. */
function openedBy(line: string, index: number, place: string): OpenFence | undefined {
  if (displacedPattern.test(line)) {
    throw new Error(`${place}: a code fence must start its line, to be read.`);
  }
  const opening = openingPattern.exec(line)?.groups;
  if (opening === undefined) {
    return;
  }
  const { indentation = '', fence = '', language: written = '', words = '' } = opening;
  if (written !== language && misspelledLanguage.test(written)) {
    throw new Error(`${place}: an example's language is written '${language}', not '${written}'.`);
  }
  return {
    fence,
    words: written === language ? wordsOf(words, place) : undefined,
    line: index + 2,
    indentation,
    lines: [],
    codeStarts: [],
  };
}

function closes(line: string, opening: string): boolean {
  const closing = closingPattern.exec(line)?.groups?.fence;
  return closing?.startsWith(opening) === true;
}

/** What the words after a fence's language say, in any order, each once. */
function wordsOf(written: string, place: string): FenceWords {
  const said: { form?: string; error?: string; title?: string } = {};
  let rest = written.trimEnd();
  while (rest !== '') {
    const read = wordsPattern.exec(rest);
    const [name, value] =
      Object.entries(read?.groups ?? {}).find(([, given]) => given !== undefined) ?? [];
    if (read === null || name === undefined || name in said) {
      throw new Error(`${place}: unknown example form '${rest.trim()}'`);
    }
    Object.assign(said, { [name]: value });
    rest = rest.slice(read[0].length);
  }
  const { form = 'module', error, title } = said;
  if (form === 'fragment' && error !== undefined) {
    throw new Error(`${place}: nothing checks a fragment, so it can't promise error ${error}.`);
  }
  return {
    form: form as ExampleForm,
    error: error === undefined ? undefined : Number(error),
    title,
  };
}
