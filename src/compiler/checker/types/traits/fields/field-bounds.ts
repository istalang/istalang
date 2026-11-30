/**
 * The named and remaining fields established by several struct bounds (§8.1). A name must occur
 * in a bound to establish its presence. Once established, each bound contributes its rule for
 * that name, including a wildcard on a different bound. An explicit exact type remains the
 * projection in a contradictory row with no possible instance. Other fields of the error type, a
 * mistake reported (`[_]: Undeclared`, or a bound needing itself, §8.2), establish every name: a
 * field or the keys read through them are the error type, whatever else bounds it, which says
 * nothing more.
 */
import type { CheckerContext } from '../../../contexts/context.ts';
import type {
  EntryRule,
  StructConstraintModel,
} from '../../type/fields/struct-constraint-model.ts';
import type { Type } from '../../type/index.ts';
import { errorType } from '../../type/primitives.ts';
import { commonRules } from './common-entry-rules.ts';
import { keyMembers, keyName } from './struct-keys.ts';

export class FieldBounds {
  readonly #models: readonly StructConstraintModel[];

  constructor(models: readonly StructConstraintModel[]) {
    this.#models = models;
  }

  get names(): readonly string[] {
    return [...new Set(this.#models.flatMap((model) => model.named.map((entry) => entry.name)))];
  }

  get others(): readonly EntryRule[] {
    return this.#models.flatMap((model) => model.others ?? []);
  }

  /** Whether other fields are of the error type (the banner): every read through them is one. */
  get mistaken(): boolean {
    return this.others.some((rule) => rule.kind === 'type' && rule.type.kind === 'error');
  }

  /** A symbolic field must satisfy the rules common to every key it can denote. */
  rulesAt(checker: CheckerContext, key: Type): readonly EntryRule[] {
    const name = keyName(key);
    if (name !== undefined) {
      return this.field(name)?.applicable ?? [];
    }
    if (key.kind === 'keys') {
      return this.others;
    }
    const members = keyMembers(checker, key);
    const [only] = members;
    if (members.length === 1 && only !== undefined) {
      return only === key ? [] : this.rulesAt(checker, only);
    }
    return commonRules(
      checker,
      members.map((member) => this.rulesAt(checker, member)),
    );
  }

  /** The exact type of an established field, if any, and every constraint applying to it. */
  field(name: string) {
    const named: EntryRule[] = [];
    const applicable: EntryRule[] = [];
    for (const model of this.#models) {
      const entry = model.named.find((each) => each.name === name);
      if (entry !== undefined) {
        named.push(entry.rule);
        applicable.push(entry.rule);
      } else if (model.others !== undefined) {
        applicable.push(model.others);
      }
    }
    if (named.length === 0 && !this.mistaken) {
      return;
    }
    const exact = this.mistaken ? errorType : (exactType(named) ?? exactType(applicable));
    return { exactType: exact, applicable };
  }
}

function exactType(rules: readonly EntryRule[]): Type | undefined {
  return rules.find((rule) => rule.kind === 'type')?.type;
}
