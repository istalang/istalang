/**
 * A wider struct where a struct type is expected (§5.2): a value fits a struct type only with
 * exactly its fields, so one holding every field of it and more is refused, and the report names
 * the open form that takes it, `<S extends Point>` or a shape (§8.5, §8.6), instead of the bare
 * mismatch. Wider means the found struct, its extra fields left out, is the expected one: a field
 * of another type is a plain mismatch, which no open form mends.
 *
 * The wider struct may stand directly or inside an optional, a union or a type argument: `Point3`
 * where `Point?` or `Point | Label` is expected, `Array<Point3>` where `Array<Point>` is, its parts
 * paired as fitting pairs them (`pairedFitParts`). It names the open form only where the wider
 * struct is all that is wrong: every other part fits where it stands, as fitting would fit it. A
 * literal with a field too many is refused by the literal's own report, which names the field.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import { concerning } from '../../../contexts/diagnostic-about.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import { typeTextsTogether } from '../../text/type-text.ts';
import { membersOf, type Type } from '../../type/index.ts';
import type { Fitting } from './index.ts';
import { pairedFitParts, type TypePair } from './paired-parts.ts';

/** A wider struct found, and the struct type it was given for. */
interface WiderPair {
  readonly found: Type;
  readonly expected: Type;
}

/** A part of a found type where a part of the expected one stands, as values flow between them. */
interface PartPair extends WiderPair {
  /** Whether the part must be the expected one itself, as an invariant argument must. */
  readonly same: boolean;
}

/** Fitting as the report reads it: the program's rules, and whether one value fits a type. */
export interface WiderFitting {
  readonly fitting: Fitting;
  readonly fits: (found: Type, expected: Type) => boolean;
}

/** The report for `found` at `at`, where a wider struct in it is all that misfits `expected`. */
export function widerStructMisfit(
  judge: WiderFitting,
  at: AnchoredSpan,
  { found, expected }: WiderPair,
): Diagnostic<AnchoredSpan> | undefined {
  const { fitting } = judge;
  const wider = widerPairIn(judge, { found, expected, same: false });
  if (wider === undefined) {
    return undefined;
  }
  const [expectedText = '', foundText = '', widerText = '', narrowerText = ''] = typeTextsTogether(
    [expected, found, wider.found, wider.expected],
    fitting.packageOf,
  );
  const inside = wider.found === found ? undefined : { wider: widerText, narrower: narrowerText };
  const diagnostic = checkerDiagnostics.widerStruct(at, {
    expected: expectedText,
    found: foundText,
    inside,
    named: wider.expected.kind === 'nominal' ? narrowerText : undefined,
  });
  return concerning(diagnostic, { involves: [expected, found] });
}

/**
 * The wider struct `pair.found` holds where `pair.expected` holds a struct type, if that is all
 * that keeps it from fitting: each other part fits where it stands (the banner).
 */
function widerPairIn(judge: WiderFitting, pair: PartPair): WiderPair | undefined {
  const { found, expected } = pair;
  if (isWider(judge.fitting, found, expected)) {
    return pair;
  }
  if (found.kind === 'union' || expected.kind === 'union') {
    return widerAmong(
      judge,
      membersOf(found).map((member) =>
        membersOf(expected).map((each) => ({ found: member, expected: each, same: false })),
      ),
    );
  }
  const parts = pairedFitParts(found, expected, judge.fitting);
  return parts === undefined
    ? undefined
    : widerAmong(
        judge,
        parts.map((part) => [flowing(part)]),
      );
}

/** `part` as its value flows: from the found side into the expected one, or back, as it varies. */
function flowing({ first, second, variance }: TypePair): PartPair {
  switch (variance.kind) {
    case 'covariant':
      return { found: first, expected: second, same: false };
    case 'contravariant':
      return { found: second, expected: first, same: false };
    default:
      return { found: first, expected: second, same: true };
  }
}

/**
 * The first wider pair among `parts`, where each part fits, or holds the wider struct for, one of
 * the pairs it may stand in; undefined where a part does neither, or none holds one.
 */
function widerAmong(
  judge: WiderFitting,
  parts: readonly (readonly PartPair[])[],
): WiderPair | undefined {
  let wider: WiderPair | undefined;
  for (const pairs of parts) {
    if (!pairs.some((pair) => fitsAsPart(judge, pair))) {
      const inside = pairs
        .map((pair) => widerPairIn(judge, pair))
        .find((each) => each !== undefined);
      if (inside === undefined) {
        return undefined;
      }
      wider ??= inside;
    }
  }
  return wider;
}

/** Whether a value of `pair.found` fits where `pair.expected` is, as the part must. */
function fitsAsPart(judge: WiderFitting, { found, expected, same }: PartPair): boolean {
  return same ? sameNormalForm(found, expected) : judge.fits(found, expected);
}

/** Whether `found` holds every field of the struct type `expected`, alike, and more (the banner). */
function isWider(fitting: Fitting, found: Type, expected: Type): boolean {
  const asked = fitting.anonymousStructOf(expected);
  const whole = fitting.anonymousStructOf(found);
  if (asked === undefined || whole === undefined || whole.fields.length <= asked.fields.length) {
    return false;
  }
  const names = new Set(asked.fields.map((field) => field.name));
  const narrowed = fitting.anonymousStructOf(found, (field) => names.has(field.name));
  return narrowed !== undefined && sameNormalForm(narrowed, asked);
}
