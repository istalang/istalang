/** A slash literal (§3.1) ends at the first unpaired slash outside a character class. Pairing
 * happens before interpreting a delimiter escape, so two backslashes leave the next slash free. */
import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import { lineMapOf } from '../../foundation/text/line-map.ts';
import type { SourceText } from '../../foundation/text/source-text.ts';
import type { Token } from '../syntax/tokens/index.ts';
import { identifierRunEnd, letterRunEnd } from '../syntax/tokens/lexical/characters.ts';
import { endsOperand } from '../syntax/tokens/operand-ends.ts';
import { isContextualWord } from '../syntax/tokens/words/keywords.ts';
import { scannerDiagnostics } from './diagnostics.ts';

/** Only the grammar can close type arguments, interpret a contextual word, or end a list item. */
export function slashGoal(
  text: string,
  start: number,
  previous: Token | undefined,
  firstOnLine: boolean,
): 'operator' | 'regex' | 'context' {
  if (text[start] !== '/' || text[start + 1] === '/') {
    return 'operator';
  }
  if (
    previous?.kind === '>' ||
    previous?.kind === '>>' ||
    (previous?.kind === 'identifier' &&
      isContextualWord(text.slice(previous.span.start, previous.span.end)))
  ) {
    return 'context';
  }
  if (endsOperand(previous)) {
    return firstOnLine ? 'context' : 'operator';
  }
  return 'regex';
}

interface RegexEnd {
  readonly patternEnd: number;
  readonly end: number;
}

/** Many type applications on one line can probe overlapping patterns. A backwards pass finds
 * every candidate delimiter in that line once, both inside and outside a class. */
export class RegexLiterals {
  readonly #source: SourceText;
  readonly #ends = new Map<number, RegexEnd>();

  constructor(source: SourceText) {
    this.#source = source;
  }

  read(
    start: number,
    firstOnLine: boolean,
    diagnostics: Diagnostic[],
  ): Token & { readonly kind: 'regex'; readonly value: string } {
    const { text } = this.#source;
    const { patternEnd, end } = this.#end(start);
    const span = { start, end };
    if (this.#source.text[patternEnd] !== '/') {
      diagnostics.push(scannerDiagnostics.unterminatedRegex(span));
    }
    const flags = readFlags(text.slice(patternEnd + 1, end), patternEnd + 1, diagnostics);
    const pattern = text
      .slice(start + 1, patternEnd)
      .replace(/\\[^\r\n]/gu, (pair) => (pair === '\\/' ? '/' : pair));
    return {
      kind: 'regex',
      firstOnLine,
      span,
      value: flags.length === 0 ? pattern : `(?${flags})${pattern}`,
    };
  }

  /** A comparison probe needs only the width. Decode only if a reader asks for the value. */
  probe(start: number, firstOnLine: boolean): Token | undefined {
    const { patternEnd, end } = this.#end(start);
    if (this.#source.text[patternEnd] !== '/') {
      return undefined;
    }
    const literals = this;
    return {
      kind: 'regex',
      span: { start, end },
      firstOnLine,
      get value() {
        return literals.read(start, firstOnLine, []).value;
      },
    };
  }

  #end(start: number): RegexEnd {
    const cached = this.#ends.get(start);
    if (cached !== undefined) {
      return cached;
    }
    const lines = lineMapOf(this.#source);
    const line = lines.lineSpan(lines.positionAt(start).line);
    const { text } = this.#source;
    const unclosed = { patternEnd: line.end, end: line.end };
    let outside = unclosed;
    let skipOutside = outside;
    const inside = new Array<RegexEnd>(line.end - line.start);
    const inClassAt = (offset: number) => inside[offset - line.start] ?? unclosed;
    for (let at = line.end - 1; at >= line.start; at -= 1) {
      const after = outside;
      let within = inClassAt(at + 1);
      switch (text[at]) {
        case '/':
          this.#ends.set(at, outside);
          outside = { patternEnd: at, end: letterRunEnd(text, at + 1) };
          break;
        case '[':
          outside = inClassAt(firstClassMember(text, at));
          within = inClassAt(afterClassBracket(text, at));
          break;
        case ']':
          within = after;
          break;
        case '\\':
          outside = skipOutside;
          within = inClassAt(at + 2);
          break;
        default:
          break;
      }
      inside[at - line.start] = within;
      skipOutside = after;
    }
    return this.#ends.get(start) ?? unclosed;
  }
}

/** A leading `]` is itself a class member, including after the negating caret. */
function firstClassMember(text: string, opener: number): number {
  const first = text[opener + 1] === '^' ? opener + 2 : opener + 1;
  return text[first] === ']' ? first + 1 : first;
}

/** Inside a class, `[` is literal except in a POSIX member such as `[:digit:]`.
 * Only its delimiters matter here. RE2 decides whether the name exists. */
function afterClassBracket(text: string, opener: number): number {
  if (text[opener + 1] !== ':') {
    return opener + 1;
  }
  const afterColon = opener + 2;
  const name = text[afterColon] === '^' ? afterColon + 1 : afterColon;
  const end = identifierRunEnd(text, name);
  return end > name && text.startsWith(':]', end) ? end + 2 : opener + 1;
}

const supportedFlags = 'ims';

/** Flags are a set. Only their source diagnostics depend on their written order. */
function readFlags(flags: string, start: number, diagnostics: Diagnostic[]): string {
  const seen = new Set<string>();
  for (const [index, flag] of [...flags].entries()) {
    const span = { start: start + index, end: start + index + 1 };
    if (seen.has(flag)) {
      diagnostics.push(scannerDiagnostics.duplicateRegexFlag(span, flag));
    } else if (!supportedFlags.includes(flag)) {
      diagnostics.push(scannerDiagnostics.invalidRegexFlag(span, flag));
    }
    seen.add(flag);
  }
  return [...supportedFlags].filter((flag) => seen.has(flag)).join('');
}
