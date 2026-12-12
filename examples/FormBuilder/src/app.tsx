/**
 * The example app: a picker of the sample forms, each served by the generic renderer. The samples
 * are the `src/forms/<form>/<form>.app.ts` modules, found by glob, so a new sample form needs no
 * edit here.
 *
 * - Each sample's session starts the first time it is picked and is kept, outside React, for the
 *   page's life: switching forms keeps what each holds, and a re-render (StrictMode's double one
 *   included) never starts a second run.
 */

import { type ReactNode, useState } from 'react';
import { type FormSession, serveForm } from '../form-builder/renderer/form-session.ts';
import { FormView } from '../form-builder/renderer/form-view.tsx';
import { type Sample, startOf } from './sample.ts';

const samples = Object.values(
  import.meta.glob<Sample>('./forms/*/*.app.ts', { eager: true, import: 'sample' }),
);

const sessions = new Map<Sample, FormSession>();

/** `sample`'s session, started on first use. */
function sessionOf(sample: Sample): FormSession {
  let session = sessions.get(sample);
  if (session === undefined) {
    session = serveForm(sample.program, startOf(sample));
    sessions.set(sample, session);
  }
  return session;
}

export function App(): ReactNode {
  const [picked, setPicked] = useState(samples[0]);
  return (
    <main>
      <nav className="app-picker">
        {samples.map((sample) => (
          <button
            key={sample.title}
            type="button"
            aria-pressed={sample === picked}
            onClick={() => setPicked(sample)}
          >
            {sample.title}
          </button>
        ))}
      </nav>
      {picked === undefined ? (
        <p>No sample form is built: run `npm run build:forms`.</p>
      ) : (
        <FormView key={picked.title} session={sessionOf(picked)} />
      )}
    </main>
  );
}
