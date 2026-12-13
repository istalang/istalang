/**
 * A served form, drawn: its tree while it serves, with a submit button, then what its run ended
 * with. The session is the one source of what is shown (`useSyncExternalStore`); this component
 * keeps nothing of its own. What a valid submit gave is the consumer's to draw (`submitted`): only
 * it knows what its form's browser function returns.
 *
 * - Its motion takes the renderer's defaults (`MotionDefaults`), so it honors reduced motion
 *   whether or not its consumer wraps its page in them too.
 * - The form and what replaces it cross-fade.
 */

import { CircleAlert, LoaderCircle, Send } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useSyncExternalStore } from 'react';
import type { FormSession, FormState } from './form-session.ts';
import { MotionDefaults } from './motion-defaults.tsx';
import { NodeView } from './node-view.tsx';
import { fade } from './presence.ts';
import { primaryButton } from './styles.ts';
import { texts } from './texts.ts';

export function FormView({
  session,
  submitted,
}: {
  readonly session: FormSession;
  readonly submitted: (value: unknown) => ReactNode;
}): ReactNode {
  const state = useSyncExternalStore(session.subscribe, session.state);
  return (
    <MotionDefaults>
      <AnimatePresence initial={false} mode="wait">
        <motion.div key={state.kind} {...fade}>
          {drawn(state, session, submitted)}
        </motion.div>
      </AnimatePresence>
    </MotionDefaults>
  );
}

/** What `state` draws. */
function drawn(
  state: FormState,
  session: FormSession,
  submitted: (value: unknown) => ReactNode,
): ReactNode {
  if (state.kind === 'serving') {
    return (
      <form
        className="grid gap-6 text-fb-ink"
        aria-busy={!state.waiting}
        noValidate={true}
        onSubmit={(event) => {
          event.preventDefault();
          session.send({ _type: 'Submit' });
        }}
      >
        <NodeView node={state.tree} send={session.send} />
        <div className="flex justify-end">
          <button type="submit" className={primaryButton}>
            {texts.submit}
            <Send aria-hidden={true} className="size-4" />
          </button>
        </div>
      </form>
    );
  }
  if (state.kind === 'submitted') {
    return submitted(state.value);
  }
  return state.kind === 'starting' ? (
    <p className="flex items-center justify-center gap-2 py-16 text-sm text-fb-muted">
      <LoaderCircle aria-hidden={true} className="size-4 animate-spin motion-reduce:animate-none" />
      {texts.starting}
    </p>
  ) : (
    <p
      className="flex items-start gap-2 rounded-fb border border-fb-danger/30 bg-fb-danger/10 p-4 text-sm text-fb-danger"
      role="alert"
    >
      <CircleAlert aria-hidden={true} className="mt-0.5 size-4 shrink-0" />
      <span>
        {texts.failed} {state.message}
      </span>
    </p>
  );
}
