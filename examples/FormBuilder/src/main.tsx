/** The app's entry: renders it into the page, with the renderer's styles. */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../form-builder/renderer/renderer.css';
import { App } from './app.tsx';

const root = document.querySelector('#root');
if (root === null) {
  throw new Error('index.html has no #root');
}
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
