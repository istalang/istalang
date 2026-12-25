/**
 * Diagnostic hints (§5.5): what a declaration's annotations say about the diagnostics it causes,
 * read once a module is checked, where its diagnostics leave the checker.
 *
 * - Hints are read after the module's check, never while a body is checked, so checking a use
 *   never demands its declaration's annotations, which may name the use itself; the entry reading
 *   them records the reads like any other.
 * - A diagnostic is worded by the first hint, among those wording its code (table.ts), on what it
 *   is about (contexts/diagnostic-about.ts): its subject, else an alias whose use gave a `Never`
 *   among the types it involves, told apart from any other `Never` by the alias's spelling, which
 *   every rebuilt type keeps (types/type/alias-uses.ts). Its code, span, severity and arguments
 *   stay; the compiler's own message, and the hint's note, become related locations at the hinted
 *   declaration's name. A hint with no text words nothing.
 * - A use of a function marked `@Warn` is a warning only with the annotation, so its use is noted,
 *   and the warning made here, saying whether `@BlocksRelease` makes a release build refuse it.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import {
  type CheckerDiagnostic,
  type DiagnosticAbout,
  type DiagnosticSubject,
  subjectOf,
} from '../../../contexts/diagnostic-about.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { known } from '../../../surface/declared/annotations/checked-annotation.ts';
import { substitutionFor } from '../../../types/parts/substitution-building.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { isPrimitive } from '../../../types/type/primitives.ts';
import { typeChildren } from '../../../types/type/type-children.ts';
import { aliasInstance } from '../../../types/written/matches/type-match.ts';
import { type Hint, hintsWording } from './table.ts';
import { rendered } from './templates.ts';

type AnnotatedUse = Extract<CheckerNote, { readonly kind: 'annotatedUse' }>;

/** A hint found for a diagnostic: its texts, on `subject`. */
interface Found {
  readonly subject: DiagnosticSubject;
  readonly message: string;
  readonly note: string | undefined;
}

export class Hints {
  readonly #checker: CheckerContext;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
  }

  /**
   * The diagnostics reported in `module` among `notes`, as they leave the checker, each worded by
   * its hint, and the warning of each use there of a function marked `@Warn`.
   */
  diagnosticsIn(
    module: ModuleId,
    notes: readonly CheckerNote[],
  ): readonly Diagnostic<AnchoredSpan, ModuleId>[] {
    return notes.flatMap((note): readonly Diagnostic<AnchoredSpan, ModuleId>[] => {
      if (note.module !== module) {
        return [];
      }
      switch (note.kind) {
        case 'diagnostic':
          return [this.#worded(note.diagnostic)];
        case 'annotatedUse':
          return this.#warning(note);
        default:
          return [];
      }
    });
  }

  #worded({ about, ...diagnostic }: CheckerDiagnostic): Diagnostic<AnchoredSpan, ModuleId> {
    const found = about === undefined ? undefined : this.#found(diagnostic.code, about);
    if (found === undefined) {
      return diagnostic;
    }
    const { subject, message, note } = found;
    const textOf = (name: string) => {
      const type = subject.typeArguments.get(name);
      return type === undefined ? `{${name}}` : typeText(type);
    };
    const at = {
      module: this.#checker.moduleOf(subject.declaration),
      span: subject.declaration.name.span,
    };
    const notes = note === undefined ? [] : [{ ...at, message: rendered(note, textOf) }];
    return {
      ...diagnostic,
      message: rendered(message, textOf),
      related: [...diagnostic.related, ...notes, { ...at, message: diagnostic.message }],
    };
  }

  /** The first hint wording a diagnostic of `code` about what `about` says (the banner). */
  #found(code: number, about: DiagnosticAbout): Found | undefined {
    const wording = hintsWording.get(code) ?? [];
    const subjects = [
      ...(about.subject === undefined ? [] : [about.subject]),
      ...(about.involves ?? []).flatMap((type) => emptyAliasUses(this.#checker, type)),
    ];
    for (const subject of subjects) {
      for (const hint of wording) {
        const found = this.#textsOn(subject, hint);
        if (found !== undefined) {
          return found;
        }
      }
    }
    return undefined;
  }

  /** The texts of `hint` on `subject`'s declaration; undefined without it, or with no message. */
  #textsOn(subject: DiagnosticSubject, hint: Hint): Found | undefined {
    const { annotations } = this.#checker;
    const annotation = annotations.namedOn(subject.declaration, known[hint]);
    const texts = annotation === undefined ? undefined : annotations.textsOf(annotation);
    const message = texts?.get('message');
    const note = texts?.get('note');
    return message === undefined || message === ''
      ? undefined
      : { subject, message, note: note === '' ? undefined : note };
  }

  /** The warning a use of a function marked `@Warn` makes, its message a template naming nothing. */
  #warning({ span, declaration }: AnnotatedUse): readonly Diagnostic<AnchoredSpan>[] {
    const { annotations } = this.#checker;
    // Only invalid headers can survive here as aliases; reporting their own warning would cascade.
    const warn =
      annotations.aliasOf(declaration) === undefined
        ? annotations.namedOn(declaration, known.warn)
        : undefined;
    const message = warn === undefined ? undefined : annotations.textsOf(warn).get('message');
    return message === undefined
      ? []
      : [
          checkerDiagnostics.warnedFunction(
            span,
            declaration.name.text,
            rendered(message, (name) => `{${name}}`),
            annotations.carries(declaration, 'blocksRelease'),
          ),
        ];
  }
}

/**
 * The uses of a type alias that gave `Never` in `type` or any type it is built from, each as the
 * subject its hint names: the alias given the arguments that use gave it. A type keeps one
 * spelling, so one written through an alias whose body uses another, `type Mine = Strings<Int>`,
 * names only the outer alias; the inner use is the outer's body given its arguments again, read
 * here rather than kept on every type, outer first.
 */
function emptyAliasUses(checker: CheckerContext, type: Type): readonly DiagnosticSubject[] {
  const found: DiagnosticSubject[] = [];
  const seen = new Set<Type>();
  const pending = [type];
  for (let part = pending.pop(); part !== undefined; part = pending.pop()) {
    if (!seen.has(part)) {
      seen.add(part);
      const { alias } = part;
      if (isPrimitive(part, 'Never') && alias?.kind === 'alias') {
        const { declaration, arguments: given } = alias;
        found.push(subjectOf(declaration, given));
        const body = checker.aliasedType(declaration);
        const substitution = substitutionFor(declaration.typeParameters, given);
        pending.push(
          ...typeChildren(part),
          aliasInstance(declaration, body, substitution, checker.typeRules),
        );
      } else {
        pending.push(...typeChildren(part));
      }
    }
  }
  return found;
}
