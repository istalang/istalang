/** The agent's host: a pretended model and search, and a real person at the terminal. */

import { once } from 'node:events';
import process from 'node:process';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';

export default {
  // Replace this with a call to your model's API.
  '/pkg/research.callModel(String, /pkg/research.Draft)': async (prompt, draft) => {
    console.error(`[model] ${prompt}`);
    await delay(1000);
    return { text: `${draft.text}(${prompt}) `, revision: draft.revision + 1n };
  },

  '/pkg/research.searchFilings(String)': async (question) => {
    console.error(`[search] ${question}`);
    await delay(3000);
    return `Found on "${question}"`;
  },

  '/pkg/research.askAnalyst(/pkg/research.Draft)': async (draft) => {
    const terminal = createInterface({ input: process.stdin, terminal: false });
    console.error(`\nDraft ${draft.revision}: ${draft.text}`);
    console.error('Press Enter to approve, or type a question:');
    const [question] = await once(terminal, 'line');
    terminal.close();
    return { approved: question === '', question };
  },
};
