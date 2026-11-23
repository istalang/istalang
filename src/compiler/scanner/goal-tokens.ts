/** Each token list (the file or one interpolation) owns its lookahead. A contextual slash keeps a
 * scanner checkpoint so choosing its other length discards only the lookahead that overlaps it. */
import type { Token } from '../syntax/tokens/index.ts';
import type { SlashGoals } from '../syntax/tokens/slash-goals.ts';

/** Scanning a slash again restores its original trivia, line and diagnostics first. */
export interface SlashChoice {
  readonly glued: boolean;
  readonly probe: () => Token | undefined;
  readonly read: (asRegex: boolean) => Token;
}

interface Choice {
  readonly slash: SlashChoice;
  readonly braces: number;
}

type NextToken = (
  previous: Token | undefined,
  braces: number,
) => { token: Token; slash?: SlashChoice };

export class GoalTokens implements SlashGoals {
  readonly tokens: Token[] = [];
  readonly #at = new Map<number, Choice>();
  readonly #selected: { readonly index: number; readonly choice: Choice }[] = [];
  #braces = 0;
  readonly #next: NextToken;

  constructor(next: NextToken) {
    this.#next = next;
  }

  get needsGrammar(): boolean {
    return this.#at.size > 0;
  }

  read(index: number): Token {
    while (this.tokens.length <= index) {
      const previous = this.tokens.at(-1);
      if (previous?.kind === 'end') {
        return previous;
      }
      const { token, slash } = this.#next(previous, this.#braces);
      if (slash !== undefined) {
        this.#at.set(this.tokens.length, { slash, braces: this.#braces });
      }
      if (token.kind === '{') {
        this.#braces += 1;
      } else if (token.kind === '}' && this.#braces > 0) {
        this.#braces -= 1;
      }
      this.tokens.push(token);
    }
    // The loop fills through index unless it returns the end token.
    return this.tokens[index] as Token;
  }

  hasChoice(index: number, spacing?: 'glued'): boolean {
    const choice = this.#at.get(index);
    return choice !== undefined && (spacing === undefined || choice.slash.glued);
  }

  asRegex(index: number, requireCloser: boolean): boolean {
    const choice = this.#at.get(index);
    if (choice === undefined) {
      return false;
    }
    const regex = requireCloser ? choice.slash.probe() : choice.slash.read(true);
    if (regex === undefined) {
      return false;
    }
    this.#replace(index, choice, regex);
    this.#selected.push({ index, choice });
    return true;
  }

  mark(): number {
    return this.#selected.length;
  }

  reset(mark: number): void {
    const first = this.#selected[mark];
    if (first !== undefined) {
      this.#replace(first.index, first.choice, first.choice.slash.read(false));
      this.#selected.length = mark;
    }
  }

  #replace(index: number, choice: Choice, token: Token): void {
    for (let later = index + 1; later < this.tokens.length; later += 1) {
      this.#at.delete(later);
    }
    this.tokens.length = index;
    this.tokens.push(token);
    this.#braces = choice.braces;
  }
}
