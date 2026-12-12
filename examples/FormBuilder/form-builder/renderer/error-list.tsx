/** The errors a node shows: the tree already holds only those due (touched or submitted). */

import type { ReactNode } from 'react';

export function ErrorList({ errors }: { readonly errors: readonly string[] }): ReactNode {
  return errors.length === 0 ? null : (
    <ul className="fb-errors" role="alert">
      {errors.map((error) => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}
