/**
 * The `strings` module's natives (strings.ista): the string methods that are JavaScript's or
 * Unicode's own, and the searching and cutting by UTF-16 offset the module's code is written over.
 *
 * Positions and lengths count code points, as a string's indexing does, while JavaScript counts
 * UTF-16 units: `indexOf` and `slice` work on the UTF-16 text and convert positions at their edge
 * (foundation/text/code-points.ts). Where JavaScript would split a code point, as an empty search
 * does, they step over code points instead.
 *
 * Case mapping is Unicode's default, never a locale's, and graphemes are segmented by the root
 * locale, so the machine's locale never changes a result; the Unicode tables are the Node build's,
 * so a segment re-run on a newer Node may map a newly assigned code point differently. A string
 * longer than JavaScript can hold is a limit the program ran into, so building one panics (§12),
 * as the run makes every such limit do (runtime/natives/panic.ts `panicOf`).
 *
 * Each native spends fuel by the UTF-16 units it walks before walking them (§14, *Budgets*): the
 * whole string where it counts code points or maps every one, from the offset to the match where it
 * searches.
 */

import { knownTypeKey, type NativeKeys } from '../../definition/keys/native-keys.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import {
  codePointCount,
  codePointPositions,
  codePointSlice,
  utf16Offset,
} from '../../foundation/text/code-points.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import { spending } from '../../runtime/natives/spending.ts';
import { sliceBounds } from '../positions.ts';
import { arrayOf, int, optionalInt, text } from '../values/arguments.ts';

import { stringNatives } from './sequence.ts';

const optionalIntKey = knownTypeKey(wellKnown.optional, 'Int');

let segmenter: Intl.Segmenter | undefined;

/** The grapheme segmenter, built on first use: building one costs milliseconds every run would pay. */
function graphemeSegmenter(): Intl.Segmenter {
  segmenter ??= new Intl.Segmenter('und', { granularity: 'grapheme' });
  return segmenter;
}

export const stringsNatives = (keys: NativeKeys): Natives<NativeContext> => ({
  ...stringNatives(keys),
  [keys.of('indexOf', 'String', 'String', 'Int')]: ([s, search, from], context) => {
    const whole = spending(context, text(s));
    const found = whole.indexOf(text(search), utf16Offset(whole, Number(int(from))));
    return found < 0 ? -1n : BigInt(codePointPositions(whole)(found));
  },
  [keys.of('slice', 'String', 'Int', optionalIntKey)]: ([s, start, end], context) => {
    const whole = spending(context, text(s));
    const bounds = sliceBounds(codePointCount(whole), int(start), optionalInt(context, end));
    return codePointSlice(whole, bounds.start, bounds.end);
  },
  [keys.of('trim', 'String')]: ([s], context) => spending(context, text(s)).trim(),
  [keys.of('trimStart', 'String')]: ([s], context) => spending(context, text(s)).trimStart(),
  [keys.of('trimEnd', 'String')]: ([s], context) => spending(context, text(s)).trimEnd(),
  [keys.of('toUpperCase', 'String')]: ([s], context) => spending(context, text(s)).toUpperCase(),
  [keys.of('toLowerCase', 'String')]: ([s], context) => spending(context, text(s)).toLowerCase(),
  [keys.of('graphemes', 'String')]: ([s], context) =>
    arrayOf(
      [...graphemeSegmenter().segment(spending(context, text(s)))].map(({ segment }) => segment),
    ),
  [keys.of('utf16Length', 'String')]: ([s]) => BigInt(text(s).length),
  [keys.of('_find', 'String', 'String', 'Int')]: ([s, search, offset], context) => {
    const whole = text(s);
    const start = Number(int(offset));
    const found = whole.indexOf(text(search), start);
    context.spend((found < 0 ? whole.length : found + text(search).length) - start);
    return BigInt(found);
  },
  [keys.of('_between', 'String', 'Int', 'Int')]: ([s, start, end], context) =>
    spending(context, text(s).slice(Number(int(start)), Number(int(end)))),
});
