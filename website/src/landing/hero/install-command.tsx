/** The install command, copied by pressing it. */

import { useState } from 'preact/hooks';
import { site } from '../../site.ts';

const shownFor = 1600;

export function InstallCommand() {
  const [isCopied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(site.install);
    setCopied(true);
    setTimeout(() => setCopied(false), shownFor);
  };
  return (
    <button type="button" class="install" onClick={copy}>
      <span class="install-prompt" aria-hidden="true">
        $
      </span>
      <span>{site.install}</span>
      <span class="install-copy" aria-live="polite">
        {isCopied ? 'copied' : 'copy'}
      </span>
    </button>
  );
}
