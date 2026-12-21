/**
 * A served form, as a frontend holds it: the browser's driver (`serve`, forms/form.ista) started
 * once as a live run, its two host externs bridged to a subscribable state.
 *
 * - It runs on the page's main thread, in the page's realm (spec §3): `show` hands the tree
 *   straight to React, with no message channel between. With each tree comes the form's whole
 *   value as JSON, what a submit would give, so a host keeps it as a draft.
 * - `nextEvent` awaits the next event the frontend sends. Events sent before the run awaits one
 *   queue in order, so a burst of input is never dropped.
 * - A serving form is `waiting` while the run awaits an event with none queued: every event sent
 *   has been applied and shown. It is the one signal that an edit is done, since an edit may show
 *   several trees or none.
 * - The run ends at a valid submit, with the form's whole value, or by panicking: either way the
 *   state says so and the queue stops being read.
 * - The two extern keys are spelled here alone (`formExternKeys`), for a demo's host too. They name
 *   the library's modules by their path in the consumer's package, which only the consumer knows.
 * - Sources are written as every host writes externs, an `ista run --host` module's among them, so
 *   one set of mocks serves a demo's host and the app alike.
 */

import { failureMessage } from 'istalang/failure-messages';
import type { LiveEnded, LiveProgram, LiveStart } from 'istalang/live';
import type { FormEvent, FormNode } from './tree.ts';

/** What a served form shows: the tree, until its run ends. */
export type FormState =
  | { readonly kind: 'starting' }
  | {
      readonly kind: 'serving';
      readonly tree: FormNode;
      /** The whole value the tree shows, as JSON: a draft, unvalidated. */
      readonly value: unknown;
      readonly waiting: boolean;
    }
  | { readonly kind: 'submitted'; readonly value: unknown }
  | { readonly kind: 'failed'; readonly message: string };

export interface FormStart {
  /** The key of the form's browser function, as `program.starts` lists it. */
  readonly function: string;
  /** Its params and the user, as JSON. */
  readonly arguments: readonly unknown[];
  /** The sources the form imports, by extern key. */
  readonly sources: Sources;
  /** The library's module path in the consumer's package: `/pkg/form-builder`. */
  readonly library: string;
}

export interface FormSession {
  readonly state: () => FormState;
  /** Calls `listener` on every change of `state`; returns its unsubscribe. */
  readonly subscribe: (listener: () => void) => () => void;
  readonly send: (event: FormEvent) => void;
}

/**
 * Sources by extern key, as every host writes externs (§17.3): each takes its extern's arguments
 * spread, as JSON, and gives its result.
 */
export type Sources = NonNullable<LiveStart['externs']>;

/** The keys of a served form's two host externs, for the library at `library`. */
export function formExternKeys(library: string) {
  return {
    nextEvent: `${library}/forms/form.nextEvent()`,
    show: `${library}/forms/form.show(${library}/forms/tree.Node, /std/json.Json)`,
  } as const;
}

/** Starts the form `start` names on `program`, and serves it. */
export function serveForm(program: LiveProgram, start: FormStart): FormSession {
  let state: FormState = { kind: 'starting' };
  const listeners = new Set<() => void>();
  const update = (next: FormState) => {
    state = next;
    for (const listener of listeners) {
      listener();
    }
  };
  const events = eventQueue((waiting) => {
    if (state.kind === 'serving') {
      update({ ...state, waiting });
    }
  });
  const keys = formExternKeys(start.library);
  const externs: Sources = {
    ...start.sources,
    [keys.nextEvent]: events.next,
    [keys.show]: (tree: FormNode, value: unknown) => {
      update({ kind: 'serving', tree, value, waiting: false });
      return null;
    },
  };
  program
    .start({ function: start.function, arguments: start.arguments, externs })
    .then(ended, (error: unknown) => ({ kind: 'failed', message: String(error) }) as const)
    .then(update);
  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    send: events.send,
  };
}

/** What a run's end shows. */
function ended(end: LiveEnded): FormState {
  if (end.kind === 'finished') {
    return { kind: 'submitted', value: end.encoded?.outcome };
  }
  return end.kind === 'failed'
    ? { kind: 'failed', message: failureMessage(end.failure) }
    : { kind: 'failed', message: 'The form stopped before it was submitted' };
}

/**
 * Events in the order sent, each taken by one `next`; `waitingChanged` hears when a `next` starts
 * and stops waiting for one.
 */
function eventQueue(waitingChanged: (waiting: boolean) => void) {
  const sent: FormEvent[] = [];
  let waiting: ((event: FormEvent) => void) | undefined;
  return {
    send: (event: FormEvent) => {
      if (waiting === undefined) {
        sent.push(event);
      } else {
        const take = waiting;
        waiting = undefined;
        waitingChanged(false);
        take(event);
      }
    },
    next: (): Promise<FormEvent> => {
      const first = sent.shift();
      if (first !== undefined) {
        return Promise.resolve(first);
      }
      return new Promise((resolve) => {
        waiting = resolve;
        waitingChanged(true);
      });
    },
  };
}
