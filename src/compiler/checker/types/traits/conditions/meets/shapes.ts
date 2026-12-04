/**
 * Whether a subject meets a shape (§8.1, proposal 22 Rule 5), judged for `meets` (./index.ts):
 * each entry is a condition on its field's type, met as any condition is, so an entry asking
 * `exactly` a type that mentions a variable binds it to the field's type (§4.6).
 *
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

import { checkEntries } from '../../../conditions/entry-rows.ts';
import { type ShapeGap, shapeGap } from '../../../conditions/implication.ts';
import { typesNamedBy } from '../../../conditions/reading/guarantees.ts';
import { awaitsInstantiation } from '../../../parts/knowing.ts';
import { unaliased } from '../../../parts/spellings.ts';
import { pendingAnswer, yesAnswer } from '../../../type/answers.ts';
import { isOpaque, unfolded } from '../../../type/computed-types.ts';
import type { Condition, Shape, Shortfall } from '../../../type/conditions.ts';
import type { FieldMember, Type } from '../../../type/index.ts';
import { literalType } from '../../../type/literals.ts';
import { askLaidOut, valueLayoutOf } from '../../../type/value-guarantees.ts';
import { fixedFieldTypeOf } from '../../fields/field-reads.ts';
import { recordRowOfPart } from '../../fields/field-types.ts';
import { isStructType } from '../../fields/struct-keys.ts';
import { knownShapeOf } from '../known.ts';
import { implyingThrough } from './implying.ts';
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
  shape: Shape,
  subject: Type,
  entry: EntryJudge,
): Judged {
  if (subject.kind === 'error') {
    return yesAnswer;
  }
  const question = { matching, shape, subject, entry, binds: bindsVariable(matching, shape) };
  if (question.binds && awaitsInstantiation(unfolded(unaliased(subject)))) {
    return { ...pendingAnswer, shortfall: noStructIn(question) };
  }
  const { checker } = matching.asking;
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
    : { kind: 'no', shortfall: noStructIn(question) };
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
    return { kind: 'no', shortfall: noStructIn(question) };
  }
  const { others } = question.shape;
  if (others !== undefined) {
    return {
      kind: 'no',
      shortfall: { kind: 'othersUnknown', subject: question.subject, asked: others },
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
    return { kind: 'no', shortfall: noStructIn(question) };
  }
  const implying = implyingThrough(
    checker.typeRules,
    (exact, condition) => question.entry(exact, condition).kind === 'yes',
  );
  const gap = shapeGap(given, question.shape, implying);
  return gap === undefined
    ? yesAnswer
    : { kind: 'no', shortfall: opaqueShortfall(question.subject, target, gap) };
}

/** Whether `fields` meet the shape's entries, a goal of its own unless it binds (the banner). */
function fieldsJudged(question: ShapeQuestion, fields: KnownFields): Judged {
  const waiting: { judged?: Judged } = {};
  const { entries } = fields;
  const step = () =>
    checkEntries(question.shape, {
      field: fields.field,
      entries: entries && (() => entries().map((member) => [member.name, member.type] as const)),
      check: (name, value, condition) =>
        value === undefined
          ? {
              kind: 'noField' as const,
              subject: question.subject,
              field: name,
              inEveryPart: fields.inEveryPart,
            }
          : entryLack(question, waiting, { name, value, condition }),
    });
  const lacking = question.binds
    ? step()
    : question.matching.asking.enterShape(fields.owner, question.shape, step);
  return lacking === undefined ? (waiting.judged ?? yesAnswer) : { kind: 'no', shortfall: lacking };
}

/**
 * What the field `name`, of type `value`, lacks to meet its entry `condition`: nothing when it
 * meets it, or when it binds a variable it waits on, kept in `waiting` (the banner).
 */
function entryLack(
  question: ShapeQuestion,
  waiting: { judged?: Judged },
  { name, value, condition }: { name: string; value: Type; condition: Condition },
): Shortfall | undefined {
  const judged = question.entry(value, condition);
  if (judged.kind === 'yes') {
    return undefined;
  }
  const lacking: Shortfall | undefined = judged.shortfall && {
    kind: 'entry',
    field: name,
    type: value,
    lacks: judged.shortfall,
  };
  const decided = judged.kind === 'no' || !conditionBinds(question.matching, condition);
  if (lacking !== undefined && decided) {
    return lacking;
  }
  if (judged.kind === 'notYet') {
    waiting.judged ??= { ...judged, shortfall: lacking };
  }
  return undefined;
}

/** What a subject that is no struct lacks. */
function noStructIn({ subject }: ShapeQuestion): Shortfall {
  return { kind: 'noStruct', subject };
}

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

/** `gap` as what `subject`, an opaque type whose fields are read on `owner`, lacks. */
function opaqueShortfall(subject: Type, owner: Type, gap: ShapeGap): Shortfall {
  if (gap.kind === 'others') {
    return { kind: 'othersUnknown', subject, asked: gap.asked };
  }
  return gap.kind === 'missing'
    ? { kind: 'noField', subject, field: gap.field, inEveryPart: false }
    : { kind: 'entryUnknown', owner, field: gap.field, asked: gap.asked };
}
