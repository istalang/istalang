/** Resolve slashes with the grammar, applying ordinary bracket recovery first. Only a still-
 * malformed item can need an alternative where a regex body contains an apparent bracket.
 * The projection can recover module declarations; the grammar makes every final token choice. */
import { sameEntries } from '../../foundation/structures/equality.ts';
import type { SourceText } from '../../foundation/text/source-text.ts';
import type { Span } from '../../foundation/text/span.ts';
import { scanWithGoals } from '../scanner/scan.ts';
import type { Token } from '../syntax/tokens/index.ts';
import { isBracketOpener, unclosedBracketEnds } from '../syntax/tokens/lexical/brackets.ts';
import type { ResolveSlashGoals, SlashGoals } from '../syntax/tokens/slash-goals.ts';
import { parseModule } from './grammar/declarations/declaration.ts';
import { createParser } from './grammar/index.ts';
import type { Parser } from './parser.ts';

export function slashGoalResolver(source: SourceText): ResolveSlashGoals {
  // An interpolation encountered during lookahead shares the enclosing grammar's recursion budget.
  const nesting = { depth: 0 };
  const resolve: ResolveSlashGoals = (goals, valueOrigin) => {
    const parser = createParser(source, goals, { valueOrigin, nesting });
    if (valueOrigin !== undefined) {
      parser.cursor.ignoringLineBreaks(() => parser.expression());
      return;
    }
    let { malformed } = moduleReading(parser);
    if (malformed.length === 0 || !goals.tokens.some((token) => isBracketOpener(token.kind))) {
      return;
    }
    const columnOf = (token: Token) => parser.columnOf(token);
    const ordinary = unclosedBracketEnds(goals.tokens, columnOf);
    const recover = (recoveredEnds: ReadonlyMap<number, number>) => {
      goals.reset(0);
      return moduleReading(createParser(source, goals, { nesting, recoveredEnds }));
    };
    if (ordinary.size > 0) {
      ({ malformed } = recover(ordinary));
    }
    if (!unresolvedIn(goals, malformed)) {
      return;
    }
    const tokens = recoveryTokens(source, goals, malformed, resolve);
    const projected = unclosedBracketEnds(tokens, columnOf);
    if (sameBoundaries(ordinary, projected)) {
      return;
    }
    const confirmed = declarationBoundaries(ordinary, projected, recover(projected));
    if (!sameBoundaries(projected, confirmed)) {
      recover(confirmed);
    }
  };
  return resolve;
}

const sameBoundaries = sameEntries<number, number>();

function moduleReading(parser: Parser) {
  const malformed: Span[] = [];
  const root = parseModule(parser, (span) => malformed.push(span));
  return { parser, root, malformed };
}

/** A candidate can hide an actual index closer as well as a regex's bracket. Its projected
 * boundary is evidence only where the grammar recovered a module declaration at that offset. */
function declarationBoundaries(
  ordinary: ReadonlyMap<number, number>,
  projected: ReadonlyMap<number, number>,
  trial: ReturnType<typeof moduleReading>,
): ReadonlyMap<number, number> {
  const declarations = new Set(
    trial.root.items
      .filter((item) => item.kind !== 'Invalid')
      .map((item) => trial.parser.startOf(item)),
  );
  const result = new Map(ordinary);
  for (const [opener, end] of projected) {
    if (declarations.has(end)) {
      result.set(opener, end);
    }
  }
  return result;
}

/** Projection can change pairing only at an unresolved slash on a line in a still-malformed item. */
function unresolvedIn(goals: SlashGoals, items: readonly Span[]): boolean {
  if (items.length === 0) {
    return false;
  }
  const contains = forwardRanges(items);
  return goals.tokens.some(
    (token, index) =>
      token.firstOnLine &&
      (token.kind === '/' || token.kind === '/=') &&
      contains(token.span.start) &&
      goals.hasChoice(index),
  );
}

/** Positions arrive in token order and the malformed module items are disjoint. */
function forwardRanges(items: readonly Span[]): (position: number) => boolean {
  let item = 0;
  return (position) => {
    while (item < items.length && position >= (items[item]?.end ?? 0)) {
      item += 1;
    }
    return position >= (items[item]?.start ?? Number.POSITIVE_INFINITY);
  };
}

/** A fresh linear scan can see past a would-be string, template or comment inside a candidate.
 * Previously chosen regexes keep their lengths, and healthy declarations keep their divisions. */
function recoveryTokens(
  source: SourceText,
  original: SlashGoals,
  malformed: readonly Span[],
  resolve: ResolveSlashGoals,
) {
  const selected = new Set(
    original.tokens.filter((token) => token.kind === 'regex').map((token) => token.span.start),
  );
  return scanWithGoals(source, (goals, origin) =>
    origin === undefined
      ? selectRecoveryRegexes(goals, selected, malformed)
      : resolve(goals, origin),
  ).tokens;
}

function selectRecoveryRegexes(
  goals: SlashGoals,
  selected: ReadonlySet<number>,
  malformed: readonly Span[],
): void {
  const damagedAt = forwardRanges(malformed);
  for (let index = 0; ; index += 1) {
    const token = goals.read(index);
    if (token.kind === 'end') {
      return;
    }
    const { start } = token.span;
    if (selected.has(start)) {
      goals.asRegex(index, false);
    } else if (token.firstOnLine && damagedAt(start)) {
      goals.asRegex(index, true);
    }
  }
}
