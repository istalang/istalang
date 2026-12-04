/**
 * Whether a subject meets a shape (§8.1, proposal 22 Rule 5), judged for `meets` (./index.ts):
 * each entry is a condition on its field's type, met as any condition is, so an entry asking
 * `exactly` a type that mentions a variable binds it to the field's type (§4.6).
 *
 * - A shape's entries naming its `Self` are judged with the subject for it (`shapeOnSubject`).
 * - Only a struct type meets a shape: a struct declaration, not a shared or extern one, or an
 *   anonymous struct. Each named entry needs its field meeting its condition; the others' entry
 *   holds for every field the shape doesn't name.
 * - It is judged on the type a value of it exactly is (`valueLayoutOf`), a difference as its left
 *   side; a meet, which its parts only bound, by the fields every instance fixes
 *   (`fixedFieldTypeOf`), since meeting the shape lets a generic write the fields it names: `T & U`,
 *   both `struct { a: Int }`, meets `struct { a: Int }`, and `T & { a: 1 }` doesn't.
 * - A type known only per instantiation meets one when its own shape implies it (`shapeGap`); one
 *   binding a variable it can't meet yet, as no field of it is known.
 * - A shape binding nothing is a goal of its own: a concrete struct already active on the search
 *   stack for the same shape counts as meeting it (coinductive, §8.1). One binding a variable is
 *   no goal, since what it binds is this question's.
 * - An entry binding nothing is decided: a field it doesn't hold for fails it, known yet or not.
 *   One binding a variable may wait for its field, and one known not to hold decides the shape
 *   over one waiting, whichever comes first.
 */

import { shapeOnSubject } from '../../types/conditions/condition/index.ts';
import { rowEntries } from '../../types/conditions/entry-rows.ts';
import { shapeGap } from '../../types/conditions/implication.ts';
import { typesNamedBy } from '../../types/conditions/reading/guarantees.ts';
import { awaitsInstantiation } from '../../types/parts/knowing.ts';
import { unaliased } from '../../types/parts/spellings.ts';
import { implyingThrough } from '../../types/traits/conditions/implying.ts';
import { knownShapeOf } from '../../types/traits/conditions/known.ts';
import { fixedFieldTypeOf } from '../../types/traits/fields/field-reads.ts';
import { recordRowOfPart } from '../../types/traits/fields/field-types.ts';
import { isStructType } from '../../types/traits/fields/struct-keys.ts';
import { pendingAnswer, yesAnswer } from '../../types/type/answers.ts';
import { isOpaque, unfolded } from '../../types/type/computed-types.ts';
import type { Condition, Shape } from '../../types/type/conditions/conditions.ts';
import type { Shortfall } from '../../types/type/conditions/shortfalls.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
import { literalType } from '../../types/type/literals.ts';
import { askLaidOut, valueLayoutOf } from '../../types/type/value-guarantees.ts';
import { type Judged, type Matching, mentionsVariable } from './matching.ts';

/** How an entry's condition is judged on a field's type: `meets`' own judgment, recursing. */
export type EntryJudge = (subject: Type, condition: Condition) => Judged;

/** One shape question: the shape, its subject, how an entry is judged, and whether it binds. */
interface ShapeQuestion {
  readonly matching: Matching;
  readonly shape: Shape;
  readonly subject: Type;
  readonly entry: EntryJudge;
  readonly binds: boolean;
}

/** A struct's fields as a shape reads them: by name, and every one for `[_]`. */
interface KnownFields {
  readonly owner: Type;
  readonly field: (name: string) => Type | undefined;
  /** Whether a field is read on every part of a meet, as a missing one says. */
  readonly inEveryPart: boolean;
  readonly entries?: (() => readonly FieldMember[]) | undefined;
}

/** Whether `subject` meets `shape`, each entry judged by `entry` (the banner). */
export function shapeJudged(
  matching: Matching,
  written: Shape,
  subject: Type,
  entry: EntryJudge,
): Judged {
  if (subject.kind === 'error') {
    return yesAnswer;
  }
  const { checker } = matching.asking;
  const shape = shapeOnSubject(written, subject, checker.typeRules);
  const question = { matching, shape, subject, entry, binds: bindsVariable(matching, shape) };
  if (question.binds && awaitsInstantiation(unfolded(unaliased(subject)))) {
    return { ...pendingAnswer, shortfall: noStruct };
  }
  const layout = valueLayoutOf(subject);
  if (layout.kind === 'bounded') {
    return meetJudged(question, layout.meet);
  }
  const target = layout.type;
  if (isOpaque(target)) {
    return opaqueJudged(question, target);
  }
  const row = recordRowOfPart(checker, target);
  return row?.kind === 'closed'
    ? fieldsJudged(question, {
        owner: target,
        field: (name) => row.at(literalType(name))?.type,
        inEveryPart: false,
        entries: row.entries,
      })
    : { kind: 'no', shortfall: noStruct };
}

/** Whether a meet meets the shape, by the fields every instance of it fixes (the banner). */
function meetJudged(question: ShapeQuestion, meet: Type): Judged {
  const { checker } = question.matching.asking;
  const holdsStruct = askLaidOut(
    meet,
    (part) => isStructType(part) || knownShapeOf(checker, part) !== undefined,
    (parts) => parts.some(Boolean),
  );
  if (!holdsStruct) {
    return { kind: 'no', shortfall: noStruct };
  }
  const { others } = question.shape;
  if (others !== undefined) {
    return {
      kind: 'no',
      shortfall: { kind: 'othersUnknown', asked: others },
    };
  }
  return fieldsJudged(question, {
    owner: meet,
    field: (name) => fixedFieldTypeOf(checker, meet, name),
    inEveryPart: true,
  });
}

/** Whether an opaque `target` meets the shape: where its own shape implies it (`shapeGap`). */
function opaqueJudged(question: ShapeQuestion, target: Type): Judged {
  const { checker } = question.matching.asking;
  const given = knownShapeOf(checker, target);
  if (given === undefined) {
    return { kind: 'no', shortfall: noStruct };
  }
  const implying = implyingThrough(
    checker.typeRules,
    (exact, condition) => question.entry(exact, condition).kind === 'yes',
  );
  const shortfall = shapeGap(given, question.shape, implying);
  return shortfall === undefined ? yesAnswer : { kind: 'no', shortfall };
}

/** Whether `fields` meet the shape's entries, a goal of its own unless it binds (the banner). */
function fieldsJudged(question: ShapeQuestion, fields: KnownFields): Judged {
  if (question.binds) {
    return entriesJudged(question, fields);
  }
  // Binding nothing, every entry is decided: a "not yet" lacks what it says.
  const lacking = question.matching.asking.enter(fields.owner, question.shape, () => {
    const judged = entriesJudged(question, fields);
    return judged.kind === 'yes' ? undefined : judged.shortfall;
  });
  return lacking === undefined ? yesAnswer : { kind: 'no', shortfall: lacking };
}

/**
 * Whether each field meets its entry: the first decided lack, else the first entry waiting on a
 * variable it binds (the banner).
 */
function entriesJudged(question: ShapeQuestion, fields: KnownFields): Judged {
  const { entries } = fields;
  const row = {
    field: fields.field,
    entries: entries && (() => entries().map((member) => [member.name, member.type] as const)),
  };
  let open: Judged | undefined;
  for (const { name, evidence: value, condition } of rowEntries(question.shape, row)) {
    if (value === undefined) {
      const shortfall: Shortfall = {
        kind: 'noField',
        field: name,
        inEveryPart: fields.inEveryPart,
      };
      return { kind: 'no', shortfall };
    }
    const judged = question.entry(value, condition);
    if (judged.kind !== 'yes') {
      const lacking = (lacks: Shortfall): Shortfall => ({
        kind: 'entry',
        field: name,
        type: value,
        lacks,
      });
      if (judged.kind === 'no') {
        return { kind: 'no', shortfall: lacking(judged.shortfall) };
      }
      const shortfall = judged.shortfall && lacking(judged.shortfall);
      if (shortfall !== undefined && !conditionBinds(question.matching, condition)) {
        return { kind: 'no', shortfall };
      }
      open ??= { ...judged, shortfall };
    }
  }
  return open ?? yesAnswer;
}

/** What a subject that is no struct lacks. */
const noStruct: Shortfall = { kind: 'noStruct' };

/** Whether an entry of `shape` binds one of the question's variables. */
function bindsVariable(matching: Matching, shape: Shape): boolean {
  return [
    ...shape.entries.map(({ condition }) => condition),
    ...(shape.others ? [shape.others] : []),
  ].some((condition) => conditionBinds(matching, condition));
}

/** Whether `condition` mentions one of the question's variables, binding it. */
function conditionBinds(matching: Matching, condition: Condition): boolean {
  return typesNamedBy(condition).some((type) => mentionsVariable(matching, type));
}
