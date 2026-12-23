/** The agent's host: a pretended model and search, and a real person at the terminal. */

import process from 'node:process';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';

console.error('Read each draft. Press Enter to approve it, or type a question.');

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

  '/pkg/research.sendToAnalyst(/pkg/research.Draft)': (draft) => {
    console.error(`\nDraft ${draft.revision}: ${draft.text}`);
  },

  // Answers once a line is typed, and lets go of the terminal when the program ends first.
  '/pkg/main.nextReview()': (call) => {
    const terminal = createInterface({ input: process.stdin, terminal: false });
    const review = call.resolver();
    review.onCancel(() => terminal.close());
    terminal.once('line', (question) => {
      terminal.close();
      review.resolve({ approved: question === '', question });
    });
  },
};
