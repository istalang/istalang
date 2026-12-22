/** The page as the timer's host: it shows what the timer says, and tells it of clicks. */

// part: page
import timer from './builds/timer.mjs';

const externs = {
  '/pkg/timer.show(String)': (text) => {
    document.querySelector('output').textContent = text;
  },

  '/pkg/timer.pressed(String)': (button, call) => {
    const { resolve, onCancel } = call.resolver();
    const listening = new AbortController();
    document
      .querySelector(`#${button}`)
      .addEventListener('click', () => resolve(null), { once: true, signal: listening.signal });
    onCancel(() => listening.abort());
  },
};

await timer.start({ externs });
// end
