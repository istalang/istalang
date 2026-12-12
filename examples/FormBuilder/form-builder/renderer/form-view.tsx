/**
 * A served form, drawn: its tree while it serves, with a submit button, then what its run ended
 * with. The session is the one source of what is shown (`useSyncExternalStore`); this component
 * keeps nothing of its own.
 */

import { type ReactNode, useSyncExternalStore } from 'react';
import type { FormSession } from './form-session.ts';
import { NodeView } from './node-view.tsx';

export function FormView({ session }: { readonly session: FormSession }): ReactNode {
  const state = useSyncExternalStore(session.subscribe, session.state);
  switch (state.kind) {
    case 'starting':
      return <p className="fb-status">Starting…</p>;
    case 'serving':
      return (
        <form
          className="fb-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            session.send({ _type: 'Submit' });
          }}
        >
          <NodeView node={state.tree} send={session.send} />
          <button type="submit">Submit</button>
        </form>
      );
    case 'submitted':
      return (
        <section className="fb-submitted">
          <h3>Submitted</h3>
          <pre>{JSON.stringify(state.value, jsonBigInts, 2)}</pre>
        </section>
      );
    case 'failed':
      return (
        <p className="fb-status" role="alert">
          The form failed: {state.message}
        </p>
      );
  }
}

/** An Int crosses to the host as a bigint, which JSON writes as its digits. */
function jsonBigInts(_: string, value: unknown): unknown {
  return typeof value === 'bigint' ? Number(value) : value;
}
