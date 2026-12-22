/**
 * The models the benchmark asks, behind one interface: a conversation in, a reply out. A client keeps
 * nothing between two calls, so what a model knows of a task is exactly what the conversation holds.
 */

/** One turn of a conversation. */
export interface Message {
  readonly role: 'user' | 'assistant';
  readonly text: string;
}

export interface Conversation {
  readonly system: string;
  /** The turns so far, the last the user's. */
  readonly messages: readonly Message[];
}

export interface Reply {
  readonly text: string;
  /** Whether it was cut off at the most a reply may hold. */
  readonly cutOff: boolean;
  readonly inputTokens: number;
  /** Those of its reasoning included, where the model reasons. */
  readonly outputTokens: number;
  /** What it cost, in dollars; undefined for one paid by subscription. */
  readonly cost: number | undefined;
}

export interface Model {
  /** The model's exact id, which a report records. */
  readonly id: string;
  readonly reply: (conversation: Conversation) => Promise<Reply>;
}
