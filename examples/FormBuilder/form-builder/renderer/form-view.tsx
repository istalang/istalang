/**
 * A served form, drawn: its tree while it serves, with a submit button, then what its run ended
 * with. The session is the one source of what is shown (`useSyncExternalStore`); this component
 * keeps nothing of its own. What a valid submit gave is the consumer's to draw (`submitted`): only
 * it knows what its form's browser function returns.
 */

import { type ReactNode, useSyncExternalStore } from 'react';
import type { FormSession } from './form-session.ts';
import { NodeView } from './node-view.tsx';
import { texts } from './texts.ts';

export function FormView({
  session,
  submitted,
}: {
  readonly session: FormSession;
  readonly submitted: (value: unknown) => ReactNode;
}): ReactNode {
  const state = useSyncExternalStore(session.subscribe, session.state);
  if (state.kind === 'serving') {
    return (
      <form
        className="fb-form"
        aria-busy={!state.waiting}
        noValidate={true}
        onSubmit={(event) => {
          event.preventDefault();
          session.send({ _type: 'Submit' });
        }}
      >
        <NodeView node={state.tree} send={session.send} />
        <button type="submit">{texts.submit}</button>
      </form>
    );
  }
  if (state.kind === 'submitted') {
    return submitted(state.value);
  }
  return state.kind === 'starting' ? (
    <p className="fb-status">{texts.starting}</p>
  ) : (
    <p className="fb-status" role="alert">
      {texts.failed} {state.message}
    </p>
  );
}
