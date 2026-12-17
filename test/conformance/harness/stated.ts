/**
 * What a conformance file states (docs/work/language-coverage/design.md §1): its header directives
 * and its diagnostic markers, read from its text, and the markers a module's diagnostics fit.
 *
 * - A marker names a diagnostic by its code, the line its span starts on and its span text (the
 *   first line of what the span covers), never by column, so formatting a file or inserting lines
 *   leaves its markers valid. The text sits between runs of backticks, as many as it needs to hold
 *   its own (``` `` `a` `` ``` holds `` `a` ``), as Markdown spans do.
 * - A marker stands on a line of its own, among other markers only: `#~^` names a diagnostic on the
 *   line above, `#~^^` two above, and so on, `#~v` the line below (before a line a comment can't
 *   end, inside a template). Never at a code line's end: there it trails whatever node ends there,
 *   which line breaks the formatter treats as meaningless decide, so its placement would move.
 * - `#~?` is the spec's expectation where a known bug makes the toolchain report otherwise: written
 *   down, never matched.
 * - Every problem is marked: each error and warning, what `ista check` reports. A hint is advice an
 *   editor shows on correct code, its tests the editor's, so a marker never names one.
 * - Directives are `#@ <key>: <value>` lines among the file's leading comments.
 */

import type { Diagnostic } from '../../../src/foundation/diagnostics/diagnostic.ts';
import { LineMap, lineMapOf, splitLines } from '../../../src/foundation/text/line-map.ts';
import type { SourceText } from '../../../src/foundation/text/source-text.ts';
import type { Span } from '../../../src/foundation/text/span.ts';
import type { Ending } from '../../golden/observation.ts';

/** A diagnostic as a marker names it. */
export interface Marked {
  readonly code: number;
  /** The line its span starts on, from 0. */
  readonly line: number;
  readonly text: string;
}

/** The markers of a file: those it holds the toolchain to, and the spec's own under a known bug. */
export interface Markers {
  readonly matched: readonly Marked[];
  readonly expectedBySpec: readonly Marked[];
}

/** A directive key and every value it is given, in order. */
export type Directives = ReadonlyMap<string, readonly string[]>;

const directive = /^#@ (?<key>[a-z-]+): (?<value>.*)$/u;
const markerStart = /#~(?<spec>\?)?(?<place>\^+|v)?[ \t]+(?<code>\d+)[ \t]+(?<ticks>`+)/gu;
const paddedText = /^ .* $/u;
const leadingBlanks = /^[ \t]*/u;
const endingDirective = /^#@ (?:outcome|panic): .*$/mu;
const tickRuns = /`+/gu;
const markerSign = /#~/gu;

/** The directives among the leading comment lines of `text`. */
export function directivesOf(text: string): Directives {
  const directives = new Map<string, string[]>();
  for (const line of splitLines(text)) {
    if (!line.startsWith('#')) {
      break;
    }
    const groups = directive.exec(line)?.groups;
    if (groups?.key !== undefined && groups.value !== undefined) {
      directives.set(groups.key, [...(directives.get(groups.key) ?? []), groups.value]);
    }
  }
  return directives;
}

const optedOutMode = /^-(?<mode>\w+) \(.+\)$/u;

/**
 * The run modes `directives` opt the file out of, each `#@ modes: -<mode> (<reason>)`; throws on a
 * value naming no mode or giving no reason.
 */
export function optedOutModes(directives: Directives): ReadonlySet<string> {
  return new Set(
    (directives.get('modes') ?? []).map((value) => {
      const mode = optedOutMode.exec(value)?.groups?.mode;
      if (mode === undefined) {
        throw new Error(`"#@ modes: ${value}" isn't -<mode> (<reason>)`);
      }
      return mode;
    }),
  );
}

/** The markers `text` holds; throws on one written wrongly, naming its line. */
export function markersOf(text: string): Markers {
  const matched: Marked[] = [];
  const expectedBySpec: Marked[] = [];
  for (const [index, line] of splitLines(text).entries()) {
    for (const marker of lineMarkers(line, index)) {
      (marker.spec ? expectedBySpec : matched).push(marker.marked);
    }
  }
  return { matched, expectedBySpec };
}

/** A marker as a line holds it: what it names, and whether it is the spec's. */
interface WrittenMarker {
  readonly spec: boolean;
  readonly marked: Marked;
}

/**
 * The markers on line `index`, `line`'s text; throws on one written wrongly. A `#~` that starts no
 * marker and sits in no marker's text is one missing its code or text, which `markerStart` can't
 * match: refused, as skipping it would leave the diagnostic it meant to name unmarked.
 */
function lineMarkers(line: string, index: number): readonly WrittenMarker[] {
  const found: WrittenMarker[] = [];
  const covered: [number, number][] = [];
  const ownLine = line.trimStart().startsWith('#~');
  for (const match of line.matchAll(markerStart)) {
    const { spec, place, code, ticks = '`' } = match.groups ?? {};
    const textStart = match.index + match[0].length;
    const textEnd = line.indexOf(ticks, textStart);
    if (textEnd < 0) {
      throw new Error(`line ${index + 1}: a marker's text has no closing ${ticks}`);
    }
    if (!ownLine || place === undefined) {
      throw new Error(
        `line ${index + 1}: a marker stands on its own line, saying where with ^ or v`,
      );
    }
    covered.push([match.index, textEnd]);
    const written = line.slice(textStart, textEnd);
    const text = ticks.length > 1 && paddedText.test(written) ? written.slice(1, -1) : written;
    const offset = place === 'v' ? 1 : -place.length;
    found.push({
      spec: spec !== undefined,
      marked: { code: Number(code), line: index + offset, text },
    });
  }
  for (const sign of line.matchAll(markerSign)) {
    if (!covered.some(([start, end]) => sign.index >= start && sign.index < end)) {
      throw new Error(
        `line ${index + 1}: a marker names a code and its text in backticks: #~^ <code> \`<text>\``,
      );
    }
  }
  return found;
}

/**
 * `text` with its markers rewritten to name `reported`, as `-u` records them: each diagnostic's on
 * a line below the one it starts on, indented as that line, a line of markers holding none of the
 * spec's dropped first. A diagnostic never starts on a marker's line, so dropping one moves none.
 * Lines are the language's (§2.1, `LineMap`), each kept with its own line break.
 */
export function withMarkers(text: string, reported: readonly Marked[]): string {
  const lines = new LineMap(text);
  const firstBreak = text.slice(lines.lineSpan(0).end, lines.lineStarts[1] ?? text.length);
  return lines.lineStarts
    .flatMap((start, index) => {
      const { end } = lines.lineSpan(index);
      const line = text.slice(start, end);
      const ending = text.slice(end, lines.lineStarts[index + 1] ?? text.length);
      const markers = lineMarkers(line, index);
      if (markers.length > 0 && markers.every(({ spec }) => !spec)) {
        return [];
      }
      // One marker per line (design §1), the nth below the line it names reaching up n lines.
      const added = reported
        .filter((marked) => marked.line === index)
        .map((marked, at) => `#~${'^'.repeat(at + 1)} ${markerText(marked)}`);
      if (added.length === 0) {
        return [line + ending];
      }
      const indent = leadingBlanks.exec(line)?.[0] ?? '';
      const lineBreak = ending || firstBreak || '\n';
      return [
        line + lineBreak,
        ...added.map(
          (marker, at) => indent + marker + (at === added.length - 1 ? ending : lineBreak),
        ),
      ];
    })
    .join('');
}

/** `ending` as a directive states one: a panic by its message alone, its frame naming a line. */
export function endingAsStated(ending: Ending): Partial<Ending> {
  return 'panic' in ending ? { panic: ending.panic } : ending;
}

/**
 * `text` with its ending directive rewritten to state `ending`, as `-u` records it; as it is for an
 * ending no directive states, a run left unsettled.
 */
export function withEnding(text: string, ending: Partial<Ending>): string {
  if ('panic' in ending) {
    return text.replace(endingDirective, `#@ panic: ${ending.panic}`);
  }
  return 'outcome' in ending
    ? text.replace(endingDirective, `#@ outcome: ${ending.outcome}`)
    : text;
}

/** A module's diagnostics in its source, as a phase reports them. */
interface Reported {
  readonly source: SourceText;
  readonly diagnostics: readonly Diagnostic<Span, string>[];
}

/** Each diagnostic of `reported` a marker names (the banner), as a marker names it. */
export function markedIn({ source, diagnostics }: Reported): readonly Marked[] {
  return diagnostics
    .filter(({ severity }) => severity !== 'hint')
    .map((diagnostic) => markedOf(source, diagnostic));
}

/** `diagnostic` as a marker names it, in `source`: its text stops at its first line's end. */
function markedOf(source: SourceText, { code, span }: Diagnostic<Span, string>): Marked {
  const lines = lineMapOf(source);
  const { line } = lines.positionAt(span.start);
  const end = Math.max(span.start, Math.min(span.end, lines.lineSpan(line).end));
  return { code, line, text: source.text.slice(span.start, end) };
}

/** How a module's diagnostics fit the markers its file holds it to. */
export interface Fit {
  /** Diagnostics no marker names. */
  readonly unmarked: readonly Marked[];
  /** Markers no diagnostic fits. */
  readonly unmatched: readonly Marked[];
}

/** How `reported` fits `markers`, each marker naming one diagnostic. */
export function fitOf(markers: readonly Marked[], reported: readonly Marked[]): Fit {
  const unmatched = [...markers];
  const unmarked = reported.filter((diagnostic) => {
    const at = unmatched.findIndex((marker) => sameMarked(marker, diagnostic));
    if (at < 0) {
      return true;
    }
    unmatched.splice(at, 1);
    return false;
  });
  return { unmarked, unmatched };
}

function sameMarked(first: Marked, second: Marked): boolean {
  return first.code === second.code && first.line === second.line && first.text === second.text;
}

/** `marked` as a marker spells it, ticked and padded as its text needs. */
export function markerText({ code, text }: Pick<Marked, 'code' | 'text'>): string {
  const longest = Math.max(0, ...[...text.matchAll(tickRuns)].map(([run]) => run.length));
  // An empty text, or one a backtick ends, reads only padded between two or more.
  const padding = longest > 0 || text === '';
  const ticks = '`'.repeat(Math.max(longest + 1, padding ? 2 : 1));
  return `${code} ${ticks}${padding ? ` ${text} ` : text}${ticks}`;
}
